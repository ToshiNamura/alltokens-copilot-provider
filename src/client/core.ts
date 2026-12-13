import vscode from 'vscode';
import { errorMessage } from '../json';
import { t } from '../i18n';
import { logger } from '../logger';
import type { ApiStreamChunk, ApiUsage, ChatCompletionRequest, StreamCallbacks } from '../types';
import { createHttpError, isAbortError, readErrorBody } from './error';
import { buildRequestHeaders } from './headers';

export interface AllTokensClientOptions {
	readonly baseUrl: string;
	readonly apiKey: string;
	readonly headers?: Readonly<Record<string, string>>;
	/** Inactivity budget: the request is aborted only when no data arrives for this long. */
	readonly timeoutMs: number;
}

interface PendingToolCall {
	id: string;
	name: string;
	arguments: string;
}

interface StreamChunkWithError extends ApiStreamChunk {
	readonly error?: unknown;
	/** Actual model chosen by the AllTokens router, present in every chunk. */
	readonly model?: string;
	readonly provider?: string;
}

/**
 * Lightweight SSE-streaming client for the OpenAI-compatible AllTokens API.
 * No dependencies beyond Node's built-in fetch.
 */
export class AllTokensClient {
	constructor(private readonly options: AllTokensClientOptions) { }

	async streamChatCompletion(
		request: ChatCompletionRequest,
		callbacks: StreamCallbacks,
		token: vscode.CancellationToken,
	): Promise<void> {
		const controller = new AbortController();
		const cancelListener = token.onCancellationRequested(() => controller.abort());
		const idleTimeoutMs = this.options.timeoutMs;
		const url = `${this.options.baseUrl}/chat/completions`;
		const pendingToolCalls = new Map<number, PendingToolCall>();
		let sawUsage = false;
		let finishReason: string | undefined;
		let lastUsage: ApiUsage | undefined;
		let routedModel: string | undefined;
		let routedProvider: string | undefined;

		// A model without an output limit can stream for minutes. The configured
		// timeout is therefore an inactivity budget re-armed by every chunk: a slow but
		// live answer is never cut, while a stalled connection still fails fast.
		let idleTimer: ReturnType<typeof setTimeout> | undefined;
		let timedOut = false;
		const armIdleTimer = (): void => {
			if (idleTimer) {
				clearTimeout(idleTimer);
			}
			idleTimer = setTimeout(() => {
				timedOut = true;
				controller.abort();
			}, idleTimeoutMs);
		};
		armIdleTimer();

		logger.info(
			`POST ${url} model=${request.model} messages=${request.messages.length} tools=${request.tools?.length ?? 0} max_tokens=${request.maxTokens ?? 'auto'}${request.reasoningEffort ? ` reasoning_effort=${request.reasoningEffort}` : ''}${objectivePart(request.metadata)}`,
		);

		const handleChunk = (chunk: unknown): void => {
			if (!chunk || typeof chunk !== 'object') {
				return;
			}
			const payload = chunk as StreamChunkWithError;
			// OpenAI-compatible providers report mid-stream failures in a data frame;
			// ignoring it would end the answer silently.
			if (payload.error) {
				throw new Error(`AllTokens stream error: ${describeStreamError(payload.error)}`);
			}
			if (typeof payload.model === 'string' && payload.model) {
				routedModel = payload.model;
			}
			if (typeof payload.provider === 'string' && payload.provider) {
				routedProvider = payload.provider;
			}
			if (payload.usage) {
				sawUsage = true;
				lastUsage = payload.usage;
				callbacks.onUsage?.(payload.usage);
			}

			const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined;
			if (!choice) {
				return;
			}
			if (choice.finish_reason) {
				finishReason = choice.finish_reason;
			}

			const delta = choice.delta ?? {};
			const reasoning = typeof delta.reasoning_content === 'string'
				? delta.reasoning_content
				: (typeof delta.reasoning === 'string' ? delta.reasoning : undefined);
			if (reasoning) {
				callbacks.onThinking(reasoning);
			}
			if (typeof delta.content === 'string' && delta.content.length > 0) {
				callbacks.onContent(delta.content);
			}
			if (Array.isArray(delta.tool_calls)) {
				for (const call of delta.tool_calls) {
					const index = typeof call.index === 'number' ? call.index : 0;
					const existing = pendingToolCalls.get(index) ?? { id: '', name: '', arguments: '' };
					if (call.id) {
						existing.id = call.id;
					}
					if (call.function && call.function.name) {
						existing.name = call.function.name;
					}
					if (call.function && typeof call.function.arguments === 'string') {
						existing.arguments += call.function.arguments;
					}
					pendingToolCalls.set(index, existing);
				}
			}
		};

		const flushToolCalls = (): void => {
			for (const entry of pendingToolCalls.values()) {
				callbacks.onToolCall({ id: entry.id, name: entry.name, arguments: entry.arguments });
			}
			pendingToolCalls.clear();
		};

		try {
			let response: Response;
			try {
				response = await fetch(url, {
					method: 'POST',
					headers: buildRequestHeaders(this.options.apiKey, this.options.headers, {
						'Content-Type': 'application/json',
					}),
					body: JSON.stringify(buildBody(request)),
					signal: controller.signal,
				});
			} catch (error) {
				if (token.isCancellationRequested) {
					throw new vscode.CancellationError();
				}
				if (timedOut) {
					throw createTimeoutError(idleTimeoutMs);
				}
				throw new Error(`AllTokens request failed: ${errorMessage(error)}`);
			}

			if (!response.ok) {
				const details = await readErrorBody(response);
				logger.error(`HTTP ${response.status}: ${details}`);
				throw createHttpError(response.status, response.statusText, details);
			}

			const contentType = response.headers.get('content-type') ?? '';
			if (contentType.includes('application/json')) {
				handleChunk(await response.json());
				flushToolCalls();
				logCompletion(request, finishReason, lastUsage, { model: routedModel, provider: routedProvider });
				reportLengthLimit(finishReason, request.maxTokens);
				return;
			}

			await consumeSse(response, handleChunk, armIdleTimer);
			flushToolCalls();
			if (!sawUsage) {
				logger.info('No usage chunk received; token usage left to VS Code estimation');
			}
			logCompletion(request, finishReason, lastUsage, { model: routedModel, provider: routedProvider });
			reportLengthLimit(finishReason, request.maxTokens);
		} catch (error) {
			if (token.isCancellationRequested) {
				// VS Code aborts the turn (reload, stop button, Copilot token failure).
				logger.info(`Request cancelled by the host model=${request.model}`);
				throw new vscode.CancellationError();
			}
			if (timedOut) {
				throw createTimeoutError(idleTimeoutMs);
			}
			logger.error(`AllTokens request failed: ${errorMessage(error)}`);
			throw error;
		} finally {
			if (idleTimer) {
				clearTimeout(idleTimer);
			}
			cancelListener.dispose();
		}
	}
}

/** ` objective=...` suffix for the request log, empty when routing metadata has none. */
function objectivePart(metadata: Record<string, unknown> | undefined): string {
	const objective = metadata && metadata.objective;
	return typeof objective === 'string' && objective ? ` objective=${objective}` : '';
}

function createTimeoutError(idleTimeoutMs: number): Error {
	const seconds = Math.max(1, Math.round(idleTimeoutMs / 1000));
	const message = `AllTokens: no data received for ${seconds}s, request aborted. ${t('errorTimeout')}`;
	logger.error(message);
	return new Error(message);
}

/** Records how the answer ended so a stopped session can be diagnosed from the log. */
function logCompletion(
	request: ChatCompletionRequest,
	finishReason: string | undefined,
	usage: ApiUsage | undefined,
	routed?: { readonly model?: string; readonly provider?: string },
): void {
	const tokens = usage && typeof usage.completion_tokens === 'number'
		? `completion_tokens=${usage.completion_tokens}`
		: 'completion_tokens=unknown';
	const promptPart = usage && typeof usage.prompt_tokens === 'number'
		? ` prompt_tokens=${usage.prompt_tokens}`
		: '';
	// Cached prompt tokens are billed at a lower rate, so a hit rate in the log shows
	// whether the stable prefix is actually being reused between turns.
	const cached = usage?.prompt_tokens_details?.cached_tokens;
	const cachePart = typeof cached === 'number' && cached > 0 && usage && usage.prompt_tokens
		? ` cached=${cached} (${Math.round((cached / usage.prompt_tokens) * 100)}%)`
		: '';
	const routedPart = routed && routed.model
		? ` routed=${routed.model}${routed.provider ? ` via ${routed.provider}` : ''}`
		: '';
	logger.info(
		`stream finished model=${request.model}${routedPart} finish=${finishReason ?? 'unknown'} ${tokens}${promptPart}${cachePart}`,
	);
}

/** Explains a truncated answer instead of leaving the user guessing. */
function reportLengthLimit(finishReason: string | undefined, maxTokens: number | undefined): void {
	if (finishReason !== 'length') {
		return;
	}
	const limit = maxTokens ? `max_tokens=${maxTokens}` : 'no explicit max_tokens';
	logger.warn(`Response stopped at the output limit (${limit}): ${t('errorOutputLimit')}`);
}

function describeStreamError(error: unknown): string {
	if (typeof error === 'string') {
		return error;
	}
	if (error && typeof error === 'object') {
		const candidate = error as { message?: unknown };
		if (typeof candidate.message === 'string' && candidate.message.trim()) {
			return candidate.message.trim();
		}
		try {
			return JSON.stringify(error);
		} catch {
			return String(error);
		}
	}
	return String(error);
}

function buildBody(request: ChatCompletionRequest): Record<string, unknown> {
	const body: Record<string, unknown> = {
		model: request.model,
		messages: request.messages,
		stream: true,
		stream_options: { include_usage: true },
	};
	// No explicit limit is invented: without max_tokens the API applies the model's own ceiling.
	if (typeof request.maxTokens === 'number' && request.maxTokens > 0) {
		body.max_tokens = request.maxTokens;
	}
	if (request.tools && request.tools.length > 0) {
		body.tools = request.tools;
		body.tool_choice = 'auto';
	}
	if (typeof request.temperature === 'number') {
		body.temperature = request.temperature;
	}
	if (typeof request.topP === 'number') {
		body.top_p = request.topP;
	}
	// Only sent for a model whose catalog entry advertises the parameter.
	if (request.reasoningEffort) {
		body.reasoning_effort = request.reasoningEffort;
	}
	// AllTokens routing controls: objective, model filters and provider policy.
	if (request.metadata && Object.keys(request.metadata).length > 0) {
		body.metadata = request.metadata;
	}
	return body;
}

async function consumeSse(
	response: Response,
	handleChunk: (chunk: unknown) => void,
	onActivity: () => void,
): Promise<void> {
	if (!response.body) {
		return;
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	for (;;) {
		const { done, value } = await reader.read();
		if (done) {
			break;
		}
		onActivity();
		buffer += decoder.decode(value, { stream: true });
		let newlineIndex: number;
		while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
			const line = buffer.slice(0, newlineIndex).trim();
			buffer = buffer.slice(newlineIndex + 1);
			if (!line || line.startsWith(':') || line.startsWith('event:')) {
				continue;
			}
			if (!line.startsWith('data:')) {
				continue;
			}
			const payloadText = line.slice(5).trim();
			if (!payloadText || payloadText === '[DONE]') {
				continue;
			}
			try {
				handleChunk(JSON.parse(payloadText));
			} catch (error) {
				if (error instanceof Error && error.message.startsWith('AllTokens stream error:')) {
					throw error;
				}
				logger.warn(`Skipped malformed SSE chunk: ${errorMessage(error)}`);
			}
		}
	}
}
