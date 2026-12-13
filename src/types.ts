/**
 * Shared types for the AllTokens provider.
 *
 * `StoredModel` describes an untrusted entry of the `alltokens.models` setting:
 * every field is validated by `normalizeModel` before use.
 */

export interface StoredModel {
	id?: unknown;
	name?: unknown;
	maxInputTokens?: unknown;
	maxOutputTokens?: unknown;
	contextWindow?: unknown;
	toolCalling?: unknown;
	vision?: unknown;
	/** Whether the model accepts `reasoning_effort`; set from the catalog. */
	reasoningEffort?: unknown;
	inputPrice?: unknown;
	outputPrice?: unknown;
	/** Routing metadata for this model; merged over the global `alltokens.metadata`. */
	metadata?: unknown;
}

/** A configured model after validation. */
export interface ConfiguredModel {
	readonly id: string;
	readonly name: string;
	readonly maxInputTokens: number;
	/** Output budget published to the picker; never sent as `max_tokens` on its own. */
	readonly maxOutputTokens: number;
	/** Explicit output limit sent as `max_tokens`; undefined lets the API decide. */
	readonly requestMaxTokens?: number;
	readonly toolCalling: boolean;
	readonly vision: boolean;
	/** The catalog lists `reasoning_effort`, so the panel offers the level selector. */
	readonly reasoningEffort: boolean;
	readonly inputPrice?: number;
	readonly outputPrice?: number;
	/** AllTokens routing metadata sent with this model's requests. */
	readonly metadata?: Record<string, unknown>;
}

export interface CatalogPricing {
	readonly prompt: number;
	readonly completion: number;
}

/** A model from `GET {baseUrl}/models` after mapping. */
export interface CatalogEntry {
	readonly id: string;
	readonly name: string;
	readonly contextWindow: number;
	/** Only set when the catalog actually reports a completion limit. */
	readonly maxOutputTokens?: number;
	readonly toolCalling: boolean;
	readonly vision: boolean;
	/** The catalog lists `reasoning_effort`, so the panel offers the level selector. */
	readonly reasoningEffort: boolean;
	readonly modalities: readonly string[];
	readonly pricing?: CatalogPricing;
}

// ---- OpenAI-compatible request/response payloads ----

export interface TextContentPart {
	readonly type: 'text';
	readonly text: string;
}

export interface ImageUrlContentPart {
	readonly type: 'image_url';
	readonly image_url: { readonly url: string };
}

export type UserContentPart = TextContentPart | ImageUrlContentPart;

export interface ApiToolCall {
	readonly id: string;
	readonly type: 'function';
	readonly function: { readonly name: string; readonly arguments: string };
}

export interface SystemMessage {
	readonly role: 'system';
	readonly content: string;
}

export interface UserMessage {
	readonly role: 'user';
	readonly content: string | UserContentPart[];
}

export interface AssistantMessage {
	readonly role: 'assistant';
	readonly content: string;
	readonly tool_calls?: ApiToolCall[];
}

export interface ToolMessage {
	readonly role: 'tool';
	readonly tool_call_id: string;
	readonly content: string;
}

export type ApiMessage = SystemMessage | UserMessage | AssistantMessage | ToolMessage;

export interface ApiTool {
	readonly type: 'function';
	readonly function: {
		readonly name: string;
		readonly description: string;
		readonly parameters: object;
	};
}

export interface ApiToolCallDelta {
	readonly index?: number;
	readonly id?: string;
	readonly function?: { readonly name?: string; readonly arguments?: string };
}

export interface ApiStreamDelta {
	readonly content?: string;
	readonly reasoning_content?: string;
	readonly reasoning?: string;
	readonly tool_calls?: readonly ApiToolCallDelta[];
}

export interface ApiStreamChoice {
	readonly delta?: ApiStreamDelta;
	readonly finish_reason?: string | null;
}

export interface ApiUsage {
	readonly prompt_tokens?: number;
	readonly completion_tokens?: number;
	readonly total_tokens?: number;
	readonly prompt_tokens_details?: { readonly cached_tokens?: number };
}

export interface ApiStreamChunk {
	readonly choices?: readonly ApiStreamChoice[];
	readonly usage?: ApiUsage;
}

/** An accumulated tool call as reported by the streaming client. */
export interface StreamToolCall {
	readonly id: string;
	readonly name: string;
	readonly arguments: string;
}

export interface StreamCallbacks {
	readonly onContent: (text: string) => void;
	readonly onThinking: (text: string) => void;
	readonly onToolCall: (toolCall: StreamToolCall) => void;
	readonly onUsage?: (usage: ApiUsage) => void;
}

export interface ChatCompletionRequest {
	readonly model: string;
	readonly messages: readonly ApiMessage[];
	/** Omitted when neither the model entry nor the setting defines a limit. */
	readonly maxTokens?: number;
	readonly tools?: readonly ApiTool[];
	readonly temperature?: number;
	readonly topP?: number;
	/** Sent as `reasoning_effort` for a model that advertises it. */
	readonly reasoningEffort?: string;
	/** AllTokens routing metadata (`objective`, model filters, provider policy). */
	readonly metadata?: Record<string, unknown>;
}
