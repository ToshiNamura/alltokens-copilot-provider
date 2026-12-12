import vscode from 'vscode';

/**
 * Requests Copilot Chat issues on its own behalf, not on behalf of the user.
 *
 * Chat titles, commit messages, branch names, rename suggestions, the todo tracker,
 * progress messages, prompt categorisation and settings resolution are small
 * formatting jobs. They need no reasoning and no strong model, so routing them to the
 * cheapest model keeps the user's budget for the actual conversation.
 */
export type RequestKind =
	| 'main-agent'
	| 'terminal-steering'
	| 'todo-tracker'
	| 'settings-resolver'
	| 'prompt-categorizer'
	| 'chat-title'
	| 'inline-progress-message'
	| 'git-branch-name'
	| 'git-commit-message'
	| 'rename-suggestions'
	| 'background'
	| 'unknown';

/** System-prompt openings the Copilot extension uses for its own helper requests. */
const PROMPT_PREFIXES: readonly { readonly kind: RequestKind; readonly prefixes: readonly string[] }[] = [
	{ kind: 'todo-tracker', prefixes: ['You are a background task tracker'] },
	{ kind: 'prompt-categorizer', prefixes: ['You are an expert classifier for AI coding assistant prompts'] },
	{
		kind: 'settings-resolver',
		prefixes: ['You are a Visual Studio Code assistant. Your job is to assist users in using Visual Studio Code by returning settings'],
	},
	{
		kind: 'chat-title',
		prefixes: [
			'You are an expert in crafting ultra-compact titles',
			'You are an expert in crafting pithy titles',
		],
	},
	{
		kind: 'inline-progress-message',
		prefixes: ['You are an expert in writing short, catchy, and encouraging progress messages'],
	},
	{ kind: 'git-branch-name', prefixes: ['You are an expert in crafting pithy branch names'] },
	{
		kind: 'git-commit-message',
		prefixes: [
			'You are an AI programming assistant, helping a software developer to come with the best git commit message',
		],
	},
	{ kind: 'rename-suggestions', prefixes: ['You are a distinguished software engineer'] },
];

const MAIN_AGENT_PREFIX = 'You are an expert AI programming assistant';

const TERMINAL_NOTIFICATION_PATTERN = /^\[Terminal\s+\S+\s+notification:/;

const UTILITY_KINDS: ReadonlySet<RequestKind> = new Set<RequestKind>([
	'todo-tracker',
	'settings-resolver',
	'prompt-categorizer',
	'chat-title',
	'inline-progress-message',
	'git-branch-name',
	'git-commit-message',
	'rename-suggestions',
]);

/** Small helper requests that do not need the strong, expensive model. */
export function isUtilityRequest(kind: RequestKind): boolean {
	return UTILITY_KINDS.has(kind);
}

function isTextPart(part: unknown): part is { readonly value: string } {
	if (part instanceof vscode.LanguageModelTextPart) {
		return true;
	}
	return Boolean(part) && typeof (part as { value?: unknown }).value === 'string';
}

function messageText(message: vscode.LanguageModelChatRequestMessage | undefined): string {
	if (!message || !Array.isArray(message.content)) {
		return '';
	}
	let text = '';
	for (const part of message.content) {
		if (isTextPart(part)) {
			text += part.value;
		}
	}
	return text;
}

/** System text first, so a `task`/`manage_todo_list` tool cannot be mistaken for the main agent. */
function firstText(messages: readonly vscode.LanguageModelChatRequestMessage[]): string {
	return messageText(messages[0]);
}

function latestUserText(messages: readonly vscode.LanguageModelChatRequestMessage[]): string {
	for (let index = messages.length - 1; index >= 0; index -= 1) {
		const message = messages[index];
		if (message.role === vscode.LanguageModelChatMessageRole.User) {
			return messageText(message);
		}
	}
	return '';
}

function isOnlyTool(tools: readonly vscode.LanguageModelChatTool[], name: string): boolean {
	return tools.length === 1 && tools[0].name === name;
}

export function classifyRequest(input: {
	readonly messages: readonly vscode.LanguageModelChatRequestMessage[];
	readonly tools?: readonly vscode.LanguageModelChatTool[];
}): RequestKind {
	const system = firstText(input.messages).trimStart();
	const tools = input.tools ?? [];

	if (TERMINAL_NOTIFICATION_PATTERN.test(latestUserText(input.messages).trimStart())) {
		return 'terminal-steering';
	}
	if (isOnlyTool(tools, 'manage_todo_list')) {
		return 'todo-tracker';
	}
	if (isOnlyTool(tools, 'categorize_prompt')) {
		return 'prompt-categorizer';
	}
	for (const entry of PROMPT_PREFIXES) {
		if (entry.prefixes.some(prefix => system.startsWith(prefix))) {
			return entry.kind;
		}
	}
	if (system.startsWith(MAIN_AGENT_PREFIX) || system.includes('<skills>') || system.includes('<agents>')) {
		return 'main-agent';
	}
	if (tools.length > 0 || system.length > 0) {
		return 'background';
	}
	return 'unknown';
}
