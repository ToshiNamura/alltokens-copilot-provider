import vscode from 'vscode';
import { DEFAULT_CHARS_PER_TOKEN, MAX_CHARS_PER_TOKEN, MIN_CHARS_PER_TOKEN } from '../consts';
import type { ApiMessage } from '../types';

/** Plain text of a token-count request, whether it is a string or a chat message. */
export function extractText(text: string | vscode.LanguageModelChatRequestMessage): string {
	if (typeof text === 'string') {
		return text;
	}
	return text.content
		.map(part => (
			part && typeof (part as { value?: unknown }).value === 'string'
				? (part as { value: string }).value
				: ''
		))
		.join('');
}

export function estimateTokens(text: string, charsPerToken: number = DEFAULT_CHARS_PER_TOKEN): number {
	const ratio = charsPerToken > 0 ? charsPerToken : DEFAULT_CHARS_PER_TOKEN;
	return Math.max(1, Math.ceil(text.length / ratio));
}

/** Characters sent in a request, used to calibrate the chars-per-token ratio. */
export function countRequestChars(messages: readonly ApiMessage[]): number {
	let total = 0;
	for (const message of messages) {
		if (typeof message.content === 'string') {
			total += message.content.length;
		} else {
			for (const part of message.content) {
				if (part.type === 'text') {
					total += part.text.length;
				}
			}
		}
		if (message.role === 'assistant' && message.tool_calls) {
			for (const call of message.tool_calls) {
				total += call.function.name.length + call.function.arguments.length;
			}
		}
	}
	return total;
}

/**
 * Moves the chars-per-token estimate towards the ratio the API reported.
 * A few outlier requests cannot swing the estimate far because of the 0.3 weight.
 */
export function updateCharsPerToken(
	current: number,
	requestChars: number,
	promptTokens: number | undefined,
): number {
	if (!(requestChars > 0) || !(promptTokens && promptTokens > 0)) {
		return current;
	}
	const observed = requestChars / promptTokens;
	const next = current * 0.7 + observed * 0.3;
	return Math.min(MAX_CHARS_PER_TOKEN, Math.max(MIN_CHARS_PER_TOKEN, next));
}
