// Local declarations for language model response parts that are not part of the
// stable @types/vscode surface yet. Copilot Chat consumes both shapes:
//   - LanguageModelThinkingPart renders collapsible reasoning blocks;
//   - LanguageModelDataPart carries token usage under the 'usage' mime type.
// Remove this file once both APIs graduate to @types/vscode.

declare module 'vscode' {
	export class LanguageModelThinkingPart {
		value: string | string[];
		id?: string;
		metadata?: { readonly [key: string]: any };

		constructor(value: string | string[], id?: string, metadata?: { readonly [key: string]: any });
	}

	export class LanguageModelDataPart {
		mimeType: string;
		data: Uint8Array;

		constructor(data: Uint8Array, mimeType: string);
	}
}
