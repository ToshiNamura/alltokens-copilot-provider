import vscode from 'vscode';
import type { AllTokensClient } from '../client/core';
import { USAGE_MIME } from '../consts';
import type { ApiUsage, ChatCompletionRequest, StreamToolCall } from '../types';

export interface StreamResponseOptions {
	readonly client: AllTokensClient;
	readonly request: ChatCompletionRequest;
	readonly progress: vscode.Progress<vscode.LanguageModelResponsePart>;
	readonly token: vscode.CancellationToken;
	readonly onUsage?: (usage: ApiUsage) => void;
}

/** Streams a chat completion and reports VS Code response parts. */
export async function streamChatResponse(options: StreamResponseOptions): Promise<void> {
	let thinkingRunId: string | undefined;

	await options.client.streamChatCompletion(
		options.request,
		{
			onContent: text => {
				thinkingRunId = undefined;
				options.progress.report(new vscode.LanguageModelTextPart(text));
			},
			onThinking: text => {
				thinkingRunId ??= `alltokens-${Date.now()}-${Math.random().toString(16).slice(2)}`;
				reportThinking(options.progress, text, thinkingRunId);
			},
			onToolCall: toolCall => {
				thinkingRunId = undefined;
				reportToolCall(options.progress, toolCall);
			},
			onUsage: usage => {
				options.onUsage?.(usage);
				reportUsage(options.progress, usage);
			},
		},
		options.token,
	);
}

function reportThinking(
	progress: vscode.Progress<vscode.LanguageModelResponsePart>,
	text: string,
	runId: string,
): void {
	const ThinkingPart = vscode.LanguageModelThinkingPart;
	if (typeof ThinkingPart !== 'function') {
		return;
	}
	try {
		progress.report(new ThinkingPart(text, runId) as unknown as vscode.LanguageModelResponsePart);
	} catch {
		/* thinking parts are unavailable in older hosts: ignore */
	}
}

function reportToolCall(
	progress: vscode.Progress<vscode.LanguageModelResponsePart>,
	toolCall: StreamToolCall,
): void {
	let input: object = {};
	try {
		input = toolCall.arguments ? JSON.parse(toolCall.arguments) : {};
	} catch {
		input = {};
	}
	progress.report(new vscode.LanguageModelToolCallPart(toolCall.id, toolCall.name, input));
}

function reportUsage(
	progress: vscode.Progress<vscode.LanguageModelResponsePart>,
	usage: ApiUsage,
): void {
	const DataPart = vscode.LanguageModelDataPart;
	if (typeof DataPart !== 'function') {
		return;
	}
	try {
		const payload = {
			prompt_tokens: usage.prompt_tokens ?? 0,
			completion_tokens: usage.completion_tokens ?? 0,
			total_tokens: usage.total_tokens ?? (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0),
			prompt_tokens_details: {
				cached_tokens: (usage.prompt_tokens_details && usage.prompt_tokens_details.cached_tokens) || 0,
			},
		};
		progress.report(
			new DataPart(
				new TextEncoder().encode(JSON.stringify(payload)),
				USAGE_MIME,
			) as unknown as vscode.LanguageModelResponsePart,
		);
	} catch {
		/* usage reporting is best effort */
	}
}
