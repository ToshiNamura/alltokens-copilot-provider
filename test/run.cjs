'use strict';

/**
 * Headless test for the AllTokens provider: stubs the `vscode` module, activates
 * the extension against the real AllTokens API and prints the reported parts.
 *
 * Run:  node test/run.cjs
 * Requires ALLTOKENS_API_KEY in the current process or in HKCU\Environment.
 */

const Module = require('module');
const path = require('path');

const reported = [];
const registered = {};

class TextPart { constructor(value) { this.value = value; } }
class ToolCallPart { constructor(callId, name, input) { this.callId = callId; this.name = name; this.input = input; } }
class ToolResultPart { constructor(callId, content) { this.callId = callId; this.content = content; } }
class DataPart { constructor(data, mimeType) { this.data = data; this.mimeType = mimeType; } }
class ThinkingPart { constructor(value, id) { this.value = value; this.id = id; } }
class ThemeIcon { constructor(id) { this.id = id; } }
class CancellationError extends Error {}
class Disposable { constructor(fn) { this._fn = fn; } dispose() { if (this._fn) { this._fn(); } } }

class EventEmitter {
	constructor() { this._listeners = new Set(); this.event = (listener) => { this._listeners.add(listener); return new Disposable(() => this._listeners.delete(listener)); }; }
	fire(value) { for (const listener of this._listeners) { listener(value); } }
	dispose() { this._listeners.clear(); }
}

const settings = {
	baseUrl: 'https://api.alltokens.ru/api/v1',
	requestTimeoutMs: 180000,
	models: [
		{ id: 'meta/muse-ember-1.1:free', name: 'Muse Ember (free)', contextWindow: 1048576, maxOutputTokens: 32000, toolCalling: true, vision: true },
		{ id: 'qwen/qwen4-max', name: 'Qwen4 Max', contextWindow: 1000000, maxOutputTokens: 32000, toolCalling: true, vision: true },
	],
};

const vscodeStub = {
	LanguageModelTextPart: TextPart,
	LanguageModelToolCallPart: ToolCallPart,
	LanguageModelToolResultPart: ToolResultPart,
	LanguageModelDataPart: DataPart,
	LanguageModelThinkingPart: ThinkingPart,
	LanguageModelChatMessageRole: { User: 1, Assistant: 2, System: 3 },
	ThemeIcon,
	MarkdownString: class { constructor(value) { this.value = value; } },
	CancellationError,
	EventEmitter,
	Disposable,
	window: {
		createOutputChannel: () => ({ info: line => console.log('[log]', line), warn: () => { }, error: () => { }, debug: () => { }, appendLine: line => console.log('[log]', line), show() { }, dispose() { } }),
		showInputBox: async () => undefined,
		showInformationMessage: () => undefined,
		showErrorMessage: message => console.error('[error]', message),
	},
	workspace: {
		getConfiguration: () => ({ get: (key, fallback) => (key in settings ? settings[key] : fallback) }),
		onDidChangeConfiguration: () => new Disposable(),
	},
	commands: { registerCommand: () => new Disposable() },
	lm: {
		registerLanguageModelChatProvider: (vendor, provider) => {
			registered.vendor = vendor;
			registered.provider = provider;
			return new Disposable();
		},
	},
	extensions: { getExtension: () => undefined },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
	if (request === 'vscode') {
		return vscodeStub;
	}
	return originalLoad.call(this, request, parent, isMain);
};

const extension = require(path.join(__dirname, '..', 'out', 'extension.js'));

const token = { isCancellationRequested: false, onCancellationRequested: () => new Disposable() };
const progress = { report: part => reported.push(part) };

function describe(part) {
	if (part instanceof TextPart) {
		return { kind: 'text', value: part.value };
	}
	if (part instanceof ThinkingPart) {
		return { kind: 'thinking', chars: String(part.value).length };
	}
	if (part instanceof ToolCallPart) {
		return { kind: 'toolCall', name: part.name, input: part.input, id: part.callId };
	}
	if (part instanceof DataPart) {
		try {
			return { kind: 'data', mime: part.mimeType, value: JSON.parse(Buffer.from(part.data).toString('utf8')) };
		} catch {
			return { kind: 'data', mime: part.mimeType };
		}
	}
	return { kind: 'unknown', ctor: part && part.constructor && part.constructor.name };
}

function userMessage(text) {
	return { role: 1, content: [new TextPart(text)] };
}

async function run() {
	const context = {
		subscriptions: [],
		secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} },
		globalStorageUri: { fsPath: require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'alltokens-run-')) },
	};
	extension.activate(context);
	const provider = registered.provider;
	console.log('registered vendor:', registered.vendor);
	if (!provider) {
		throw new Error('provider was not registered');
	}

	// Model-picker metadata is enriched from the catalog in the background.
	await new Promise(resolve => setTimeout(resolve, 2500));

	const infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	console.log('models:');
	for (const info of infos) {
		console.log(`  ${info.id}`);
		console.log(`    detail: ${JSON.stringify(info.detail).slice(0, 120)}`);
		console.log(`    tooltip: ${JSON.stringify(info.tooltip && info.tooltip.value ? info.tooltip.value : info.tooltip).slice(0, 160)}`);
		console.log(`    pricing: ${info.infoText && info.infoText.pricing ? 'yes' : 'no'} · tools=${info.capabilities.toolCalling} vision=${info.capabilities.imageInput}`);
	}

	// 1. Plain text streaming.
	reported.length = 0;
	const model = infos.find(info => info.id === 'meta/muse-ember-1.1:free') || infos[0];
	await provider.provideLanguageModelChatResponse(model, [userMessage('Скажи одним предложением, кто ты.')], { tools: [] }, progress, token);
	console.log('\n[text] parts:', reported.map(describe));

	// 2. Tool calling.
	reported.length = 0;
	const tools = [{
		name: 'get_time',
		description: 'Return the current time in a given city.',
		inputSchema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
	}];
	await provider.provideLanguageModelChatResponse(model, [userMessage('Который час в Токио? Используй инструмент get_time.')], { tools }, progress, token);
	const toolCall = reported.map(describe).find(part => part.kind === 'toolCall');
	console.log('\n[tool call] parts:', reported.map(describe));

	// 3. Tool result round-trip.
	if (toolCall) {
		reported.length = 0;
		const withResult = [
			userMessage('Который час в Токио? Используй инструмент get_time.'),
			{ role: 2, content: [new ToolCallPart(toolCall.id, toolCall.name, toolCall.input)] },
			{ role: 1, content: [new ToolResultPart(toolCall.id, [new TextPart('{"time":"2026-12-09T19:30:00+09:00"}')])] },
		];
		await provider.provideLanguageModelChatResponse(model, withResult, { tools }, progress, token);
		const text = reported.map(describe).filter(part => part.kind === 'text').map(part => part.value).join('');
		console.log('\n[tool result] text answer:', JSON.stringify(text.slice(0, 300)));
	}

	// 4. Paid model on an empty balance should surface HTTP 402.
	reported.length = 0;
	const paid = infos.find(info => info.id === 'qwen/qwen4-max');
	if (paid) {
		try {
			await provider.provideLanguageModelChatResponse(paid, [userMessage('ping')], { tools: [] }, progress, token);
			console.log('\n[paid] unexpected success');
		} catch (error) {
			console.log('\n[paid] error:', error.message.slice(0, 200));
		}
	}
}

run().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
