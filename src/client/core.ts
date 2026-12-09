import vscode from 'vscode';
import { errorMessage } from '../json';
import { t } from '../i18n';
import { logger } from '../logger';
import type { ApiStreamChunk, ChatCompletionRequest, StreamCallbacks } from '../types';
import { createHttpError, isAbortError, readErrorBody } from './error';
import { buildRequestHeaders } from './headers';

export interface AllTokensClientOptions {
	readonly baseUrl: string;
	readonly apiKey: string;
	readonly headers?: Readonly<Record<string, string>>;
	readonly timeoutMs: number;
}

interface PendingToolCall {
	id: string;
	name: string;
	arguments: string;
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
		const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
		const url = `${this.options.baseUrl}/chat/completions`;
		const pendingToolCalls = new Map<number, PendingToolCall>();
		let sawUsage = false;
		let finishReason: string | undefined;

		logger.info(
			`POST ${url} model=${request.model} messages=${request.messages.length} tools=${request.tools?.length ?? 0} max_tokens=${request.maxTokens ?? 'auto'}`,
		);

		const handleChunk = (chunk: unknown): void => {
			if (!chunk || typeof chunk !== 'object') {
				return;
			}
			const payload = chunk as ApiStreamChunk;
			if (payload.usage) {
				sawUsage = true;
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
				reportFinish(finishReason, request.maxTokens);
				return;
			}

			await consumeSse(response, handleChunk);
			flushToolCalls();
			if (!sawUsage) {
				logger.info('No usage chunk received; token usage left to VS Code estimation');
			}
			reportFinish(finishReason, request.maxTokens);
		} catch (error) {
			if (token.isCancellationRequested && isAbortError(error)) {
				throw new vscode.CancellationError();
			}
			throw error;
		} finally {
			clearTimeout(timer);
			cancelListener.dispose();
		}
	}
}

/** Explains a truncated answer instead of leaving the user guessing. */
function reportFinish(finishReason: string | undefined, maxTokens: number | undefined): void {
	if (finishReason !== 'length') {
		return;
	}
	const limit = maxTokens ? `max_tokens=${maxTokens}` : 'no explicit max_tokens';
	logger.warn(`Response stopped at the output limit (${limit}): ${t('errorOutputLimit')}`);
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
	return body;
}

async function consumeSse(
	response: Response,
	handleChunk: (chunk: unknown) => void,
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
				logger.warn(`Skipped malformed SSE chunk: ${errorMessage(error)}`);
			}
		}
	}
}
