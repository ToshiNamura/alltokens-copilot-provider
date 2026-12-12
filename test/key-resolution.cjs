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
const assert = require('assert');
const fs = require('fs');
const os = require('os');

const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alltokens-key-'));
process.on('exit', () => {
	try {
		fs.rmSync(storeDir, { recursive: true, force: true });
	} catch { }
});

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

const warnings = [];

const vscodeStub = {
	env: { language: 'en' },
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
		createOutputChannel: () => ({ info: line => console.log('[log]', line), warn: line => { warnings.push(line); console.log('[warn]', line); }, error: () => { }, debug: () => { }, appendLine: line => console.log('[log]', line), show() { }, dispose() { } }),
		showInputBox: async () => undefined,
		showInformationMessage: () => undefined,
		showErrorMessage: () => undefined,
	},
	workspace: {
		getConfiguration: () => ({
			get: (key, fallback) => (key in settings ? settings[key] : fallback),
			update: async (key, value) => { settings[key] = value; },
		}),
		onDidChangeConfiguration: () => new Disposable(),
	},
	ConfigurationTarget: { Global: 1 },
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
		globalState: { get: () => undefined, update: async () => { } },
		globalStorageUri: { fsPath: storeDir },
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

	// A key changed with `setx` is invisible to a running VS Code: the host keeps
	// its own snapshot. The mismatch must be reported, and the host value still wins.
	const { AuthManager } = require(path.join(__dirname, '..', 'out', 'auth.js'));
	process.env.ALLTOKENS_API_KEY = 'env-key-different';
	const manager = new AuthManager({ get: async () => undefined, store: async () => { }, delete: async () => { } });
	const resolved = await manager.getApiKey(true);
	assert.strictEqual(resolved, 'env-key-different', 'the extension host environment stays authoritative');
	const stale = warnings.filter(line => line.includes('ALLTOKENS_API_KEY'));
	assert.ok(stale.length >= 1, 'the mismatch with HKCU\\Environment is reported once');
	assert.ok(stale[0].includes('sha256'), 'the warning names both keys by fingerprint, never by value');
	assert.ok(!stale[0].includes('env-key-different') && !stale[0].includes('registry-test-key'),
		'the warning must not leak the keys');
	delete process.env.ALLTOKENS_API_KEY;

	console.log('OK: stale environment key is reported');
})().catch(error => {
	console.error('FAILED:', error && error.message);
	process.exitCode = 1;
});
