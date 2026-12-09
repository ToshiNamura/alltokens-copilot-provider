'use strict';

/**
 * Verifies API key resolution order without touching the real registry:
 *   1. process.env is empty;
 *   2. child_process.execFileSync('reg', ...) is stubbed to mimic `reg query`
 *      output, so the HKCU\Environment branch must win;
 *   3. SecretStorage and settings are empty.
 *
 * Run: node test/key-resolution.cjs
 */

const Module = require('module');
const path = require('path');

class TextPart { constructor(value) { this.value = value; } }
class PassThrough { }
class ThemeIcon { constructor(id) { this.id = id; } }
class Disposable { dispose() { } }
class EventEmitter { constructor() { this.event = () => new Disposable(); } fire() { } dispose() { } }

const settings = {
	baseUrl: 'https://api.alltokens.ru/api/v1',
	models: [
		{ id: 'meta/muse-ember-1.1:free', name: 'Muse Ember (free)', contextWindow: 1048576, maxOutputTokens: 32000, toolCalling: true, vision: true },
	],
};

const vscodeStub = {
	LanguageModelTextPart: TextPart,
	LanguageModelToolCallPart: PassThrough,
	LanguageModelToolResultPart: PassThrough,
	LanguageModelDataPart: PassThrough,
	LanguageModelThinkingPart: PassThrough,
	LanguageModelChatMessageRole: { User: 1, Assistant: 2, System: 3 },
	ThemeIcon,
	MarkdownString: class { constructor(value) { this.value = value; } },
	CancellationError: class extends Error { },
	EventEmitter,
	Disposable,
	window: {
		createOutputChannel: () => ({ info: line => console.log('[log]', line), warn: () => { }, error: () => { }, debug: () => { }, appendLine: line => console.log('[log]', line), show() { }, dispose() { } }),
		showInputBox: async () => undefined,
		showInformationMessage: () => undefined,
		showErrorMessage: () => undefined,
	},
	workspace: {
		getConfiguration: () => ({ get: (key, fallback) => (key in settings ? settings[key] : fallback) }),
		onDidChangeConfiguration: () => new Disposable(),
	},
	commands: { registerCommand: () => new Disposable() },
	lm: { registerLanguageModelChatProvider: () => new Disposable() },
	extensions: { getExtension: () => undefined },
};

const REG_OUTPUT = [
	'',
	'HKEY_CURRENT_USER\\Environment',
	'    ALLTOKENS_API_KEY    REG_SZ    registry-test-key',
	'',
].join('\r\n');

const childProcessStub = {
	execFileSync: (file, args) => {
		console.log('[reg stub]', file, args.join(' '));
		return REG_OUTPUT;
	},
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
	if (request === 'vscode') {
		return vscodeStub;
	}
	if (request === 'child_process' || request === 'node:child_process') {
		return childProcessStub;
	}
	return originalLoad.call(this, request, parent, isMain);
};

delete process.env.ALLTOKENS_API_KEY;

global.fetch = async () => ({ ok: false, status: 401, text: async () => '{}' });

const extension = require(path.join(__dirname, '..', 'out', 'extension.js'));
const token = { isCancellationRequested: false, onCancellationRequested: () => new Disposable() };

(async () => {
	let provider;
	vscodeStub.lm.registerLanguageModelChatProvider = (vendor, instance) => {
		provider = instance;
		return new Disposable();
	};
	extension.activate({
		subscriptions: [],
		secrets: { get: async () => undefined, store: async () => { }, delete: async () => { } },
	});

	const infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	const first = infos[0];
	console.log('detail:', JSON.stringify(first.detail));
	console.log('statusIcon:', first.statusIcon ? first.statusIcon.id : 'none');

	if (first.detail === 'API key required') {
		throw new Error('registry key was not picked up');
	}
	if (!first.statusIcon) {
		console.log('OK: key resolved from the registry branch');
	}
})().catch(error => {
	console.error('FAILED:', error && error.message);
	process.exitCode = 1;
});
