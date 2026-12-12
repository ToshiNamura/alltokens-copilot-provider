import vscode from 'vscode';
import { DEFAULT_CHARS_PER_TOKEN, IMAGE_PART_TOKENS, MAX_CHARS_PER_TOKEN, MIN_CHARS_PER_TOKEN } from '../consts';
import type { ApiMessage } from '../types';

/** Text of one content part plus tokens that do not scale with text length. */
interface PartEstimate {
	textChars: number;
	fixedTokens: number;
}

function isTextPart(part: unknown): part is { readonly value: string } {
	if (part instanceof vscode.LanguageModelTextPart) {
		return true;
	}
	return Boolean(part) && typeof (part as { value?: unknown }).value === 'string';
}

function isToolCallPart(part: unknown): part is { callId: string; name: string; input: unknown } {
	if (part instanceof vscode.LanguageModelToolCallPart) {
		return true;
	}
	if (!part || typeof part !== 'object') {
		return false;
	}
	const candidate = part as { callId?: unknown; name?: unknown; input?: unknown };
	return typeof candidate.callId === 'string'
		&& typeof candidate.name === 'string'
		&& candidate.input !== undefined;
}

function isToolResultPart(part: unknown): part is { callId: string; content: readonly unknown[] } {
	if (part instanceof vscode.LanguageModelToolResultPart) {
		return true;
	}
	if (!part || typeof part !== 'object') {
		return false;
	}
	const candidate = part as { callId?: unknown; content?: unknown };
	return typeof candidate.callId === 'string' && Array.isArray(candidate.content);
}

function isDataPart(part: unknown): part is { mimeType: string; data: unknown } {
	if (!part || typeof part !== 'object') {
		return false;
	}
	const candidate = part as { mimeType?: unknown };
	return typeof candidate.mimeType === 'string';
}

/**
 * Token estimate for one content part.
 *
 * Tool calls, tool results and images used to count as zero, which made the host
 * believe the conversation was far smaller than it is: it kept filling the window and
 * only stopped when the API refused the request. An image gets a fixed weight, because
 * its size on the wire says nothing about the number of visual tokens.
 */
function estimatePart(part: unknown): PartEstimate {
	if (isTextPart(part)) {
		return { textChars: part.value.length, fixedTokens: 0 };
	}
	if (isToolCallPart(part)) {
		let chars = part.callId.length + part.name.length;
		try {
			chars += JSON.stringify(part.input).length;
		} catch {
			chars += 2;
		}
		return { textChars: chars, fixedTokens: 0 };
	}
	if (isToolResultPart(part)) {
		let chars = part.callId.length;
		let fixedTokens = 0;
		for (const item of part.content) {
			const nested = estimatePart(item);
			chars += nested.textChars;
			fixedTokens += nested.fixedTokens;
		}
		return { textChars: chars, fixedTokens };
	}
	if (isDataPart(part)) {
		if (part.mimeType.startsWith('image/')) {
			return { textChars: 0, fixedTokens: IMAGE_PART_TOKENS };
		}
		// Documents: the byte length is a rough proxy, so it is capped instead of
		// letting one large attachment dominate the budget.
		const bytes = part.data instanceof Uint8Array ? part.data.byteLength : 0;
		return { textChars: Math.min(bytes, IMAGE_PART_TOKENS * 25), fixedTokens: 0 };
	}
	if (part && typeof part === 'object') {
		try {
			return { textChars: JSON.stringify(part).length, fixedTokens: 0 };
		} catch {
			return { textChars: 0, fixedTokens: 0 };
		}
	}
	return { textChars: 0, fixedTokens: 0 };
}

/** Plain text of a token-count request, whether it is a string or a chat message. */
export function extractText(text: string | vscode.LanguageModelChatRequestMessage): string {
	if (typeof text === 'string') {
		return text;
	}
	return text.content
		.map(part => (isTextPart(part) ? part.value : ''))
		.join('');
}

export function estimateTokens(text: string, charsPerToken: number = DEFAULT_CHARS_PER_TOKEN): number {
	const ratio = charsPerToken > 0 ? charsPerToken : DEFAULT_CHARS_PER_TOKEN;
	return Math.max(1, Math.ceil(text.length / ratio));
}

/**
 * Tokens of a request message, counting every part type.
 *
 * The host calls this to size the context indicator and to decide when to compact,
 * so a part that counts as zero silently inflates the prompt that gets sent.
 */
export function estimateMessageTokens(
	text: string | vscode.LanguageModelChatRequestMessage,
	charsPerToken: number = DEFAULT_CHARS_PER_TOKEN,
): number {
	if (typeof text === 'string') {
		return estimateTokens(text, charsPerToken);
	}
	if (!text || !Array.isArray(text.content)) {
		return 1;
	}
	const ratio = charsPerToken > 0 ? charsPerToken : DEFAULT_CHARS_PER_TOKEN;
	let chars = 0;
	let fixed = 0;
	for (const part of text.content) {
		const estimate = estimatePart(part);
		chars += estimate.textChars;
		fixed += estimate.fixedTokens;
	}
	return Math.max(1, Math.ceil(chars / ratio) + fixed);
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
