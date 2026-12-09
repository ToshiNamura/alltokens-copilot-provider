import vscode from 'vscode';
import { LANGUAGE_MODEL_CHAT_SYSTEM_ROLE, SUBAGENT_TOOL_NAMES } from '../consts';
import { safeStringify } from '../json';
import type { ApiMessage, ApiTool, ApiToolCall, UserContentPart } from '../types';

/** `hide` keeps subagent launchers away from the model; `allow` forwards them. */
export type SubagentToolMode = 'hide' | 'allow';

type ChatRole = vscode.LanguageModelChatMessageRole | number;

interface TextPartLike {
	readonly value: string;
}

interface ToolCallPartLike {
	readonly callId: string;
	readonly name: string;
	readonly input: unknown;
}

interface ToolResultPartLike {
	readonly callId: string;
	readonly content: readonly unknown[];
}

interface ImagePartLike {
	readonly mimeType: string;
	readonly data: unknown;
}

function isTextPart(part: unknown): part is TextPartLike {
	if (part instanceof vscode.LanguageModelTextPart) {
		return true;
	}
	return Boolean(part) && typeof (part as { value?: unknown }).value === 'string';
}

function isToolCallPart(part: unknown): part is ToolCallPartLike {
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

function isToolResultPart(part: unknown): part is ToolResultPartLike {
	if (part instanceof vscode.LanguageModelToolResultPart) {
		return true;
	}
	if (!part || typeof part !== 'object') {
		return false;
	}
	const candidate = part as { callId?: unknown; content?: unknown };
	return typeof candidate.callId === 'string' && Array.isArray(candidate.content);
}

function isImagePart(part: unknown): part is ImagePartLike {
	if (!part || typeof part !== 'object') {
		return false;
	}
	const candidate = part as { mimeType?: unknown; data?: unknown };
	if (typeof candidate.mimeType !== 'string' || !candidate.mimeType.startsWith('image/')) {
		return false;
	}
	return candidate.data !== undefined;
}

function toBase64(data: unknown): string {
	if (typeof data === 'string') {
		return data;
	}
	return Buffer.from(data as Uint8Array).toString('base64');
}

function roleName(role: ChatRole): 'assistant' | 'user' | 'system' {
	const roles = vscode.LanguageModelChatMessageRole as { Assistant?: number; User?: number } | undefined;
	if (roles) {
		if (role === roles.Assistant || role === 2) {
			return 'assistant';
		}
		if (role === roles.User || role === 1) {
			return 'user';
		}
	}
	if (role === LANGUAGE_MODEL_CHAT_SYSTEM_ROLE) {
		return 'system';
	}
	return 'user';
}

function toolResultText(part: ToolResultPartLike): string {
	const chunks: string[] = [];
	for (const item of part.content) {
		if (isTextPart(item)) {
			chunks.push(item.value);
		} else if (item && typeof (item as { value?: unknown }).value === 'string') {
			chunks.push((item as { value: string }).value);
		} else if (item && (item as { data?: unknown }).data !== undefined) {
			chunks.push('[binary tool result omitted]');
		}
	}
	return chunks.join('');
}

/** Converts VS Code chat messages to OpenAI-compatible messages. */
export function convertMessages(
	messages: readonly vscode.LanguageModelChatRequestMessage[],
): ApiMessage[] {
	const result: ApiMessage[] = [];
	for (const message of messages) {
		const role = roleName(message.role);
		const texts: string[] = [];
		const images: UserContentPart[] = [];
		const toolCalls: ApiToolCall[] = [];
		const toolResults: ToolResultPartLike[] = [];

		for (const part of message.content) {
			if (isToolCallPart(part)) {
				toolCalls.push({
					id: part.callId,
					type: 'function',
					function: { name: part.name, arguments: safeStringify(part.input) },
				});
			} else if (isToolResultPart(part)) {
				toolResults.push(part);
			} else if (isImagePart(part)) {
				images.push({
					type: 'image_url',
					image_url: { url: `data:${part.mimeType};base64,${toBase64(part.data)}` },
				});
			} else if (isTextPart(part)) {
				texts.push(part.value);
			}
		}

		const textValue = texts.join('');

		if (role === 'assistant') {
			if (textValue || toolCalls.length > 0) {
				result.push({
					role: 'assistant',
					content: textValue,
					...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
				});
			}
		} else if (role === 'system') {
			if (textValue) {
				result.push({ role: 'system', content: textValue });
			}
		} else if (images.length > 0) {
			const content: UserContentPart[] = [];
			if (textValue) {
				content.push({ type: 'text', text: textValue });
			}
			content.push(...images);
			result.push({ role: 'user', content });
		} else if (textValue) {
			result.push({ role: 'user', content: textValue });
		}

		for (const part of toolResults) {
			result.push({ role: 'tool', tool_call_id: part.callId, content: toolResultText(part) });
		}
	}
	return result;
}

export function convertTools(
	tools: readonly vscode.LanguageModelChatTool[] | undefined,
	subagentTools: SubagentToolMode = 'allow',
): ApiTool[] | undefined {
	if (!Array.isArray(tools) || tools.length === 0) {
		return undefined;
	}
	// Subagent launchers need a model hosted by GitHub: with a BYOK model they always
	// fail with "400 The requested model is not supported" and the agent loops on them.
	const forwarded = subagentTools === 'allow'
		? tools
		: tools.filter(tool => !SUBAGENT_TOOL_NAMES.includes(tool.name.toLowerCase()));
	if (forwarded.length === 0) {
		return undefined;
	}
	return forwarded.map(tool => ({
		type: 'function' as const,
		function: {
			name: tool.name,
			description: tool.description || '',
			parameters: tool.inputSchema || { type: 'object', properties: {} },
		},
	}));
}

/** Subagent launchers that are present in the offered tool list, for logging. */
export function findSubagentTools(
	tools: readonly vscode.LanguageModelChatTool[] | undefined,
): string[] {
	if (!Array.isArray(tools)) {
		return [];
	}
	return tools
		.filter(tool => SUBAGENT_TOOL_NAMES.includes(tool.name.toLowerCase()))
		.map(tool => tool.name);
}
