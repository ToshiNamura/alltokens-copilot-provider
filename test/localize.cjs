'use strict';

/**
 * Checks localization: package.nls coverage for every %placeholder% and the
 * runtime message language (ru vs en fallback).
 *
 * Run: node test/localize.cjs
 */

const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alltokens-localize-'));
process.on('exit', () => {
	try {
		fs.rmSync(storeDir, { recursive: true, force: true });
	} catch { }
});

// ---------------------------------------------------------------- nls coverage
const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const placeholders = new Set([...JSON.stringify(pkg).matchAll(/%([A-Za-z0-9_.-]+)%/g)].map(m => m[1]));
const en = JSON.parse(fs.readFileSync(path.join(root, 'package.nls.json'), 'utf8'));
const ru = JSON.parse(fs.readFileSync(path.join(root, 'package.nls.ru.json'), 'utf8'));

assert.ok(placeholders.size > 0, 'package.json must use nls placeholders');
for (const key of placeholders) {
	assert.ok(key in en, `package.nls.json is missing "${key}"`);
	assert.ok(key in ru, `package.nls.ru.json is missing "${key}"`);
}
for (const key of Object.keys(en)) {
	assert.ok(placeholders.has(key), `package.nls.json has unused key "${key}"`);
}
for (const key of Object.keys(ru)) {
	assert.ok(placeholders.has(key), `package.nls.ru.json has unused key "${key}"`);
}
const translated = Object.keys(ru).filter(key => ru[key] !== en[key]);
assert.ok(translated.length >= 20, `expected RU translations, got ${translated.length}`);

// ---------------------------------------------------------------- runtime stubs
class TextPart { constructor(value) { this.value = value; } }
class PassThrough { }
class ThemeIcon { constructor(id) { this.id = id; } }
class Disposable { dispose() { } }
class EventEmitter { constructor() { this.event = () => new Disposable(); } fire() { } dispose() { } }

const settings = { models: [] };
const commands = new Map();
const messages = [];

const vscodeStub = {
	env: { language: 'ru' },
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
	ConfigurationTarget: { Global: 1 },
	window: {
		createOutputChannel: () => ({ info: () => { }, warn: () => { }, error: () => { }, debug: () => { }, appendLine: () => { }, show() { }, dispose() { } }),
		showInputBox: async () => 'test-key',
		showQuickPick: async items => items.find(item => item.label && item.label.includes('qwen')) || items[0],
		showInformationMessage: message => { messages.push(message); },
		showWarningMessage: message => { messages.push(message); },
		showErrorMessage: message => { messages.push(message); },
	},
	workspace: {
		getConfiguration: () => ({
			get: (key, fallback) => (key in settings ? settings[key] : fallback),
			update: async (key, value) => { settings[key] = value; },
		}),
		onDidChangeConfiguration: () => new Disposable(),
	},
	commands: {
		registerCommand: (id, handler) => { commands.set(id, handler); return new Disposable(); },
		executeCommand: async () => undefined,
	},
	lm: { registerLanguageModelChatProvider: () => new Disposable() },
	extensions: { getExtension: () => undefined },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
	if (request === 'vscode') {
		return vscodeStub;
	}
	return originalLoad.call(this, request, parent, isMain);
};

process.env.ALLTOKENS_API_KEY = 'test-key';
global.fetch = async () => ({
	ok: true,
	status: 200,
	text: async () => JSON.stringify({
		data: [{
			id: 'qwen/qwen4-max',
			name: 'Qwen4 Max',
			context_length: 1000000,
			top_provider: { max_completion_tokens: null },
			supported_parameters: ['tools'],
			architecture: { input_modalities: ['text'] },
		}],
	}),
});

const extension = require(path.join(root, 'out', 'extension.js'));

(async () => {
	extension.activate({
		subscriptions: [],
		secrets: { get: async () => undefined, store: async () => { }, delete: async () => { } },
		globalStorageUri: { fsPath: storeDir },
	});

	await commands.get('alltokens.setApiKey')();
	assert.strictEqual(messages.pop(), 'AllTokens: API-ключ сохранён.');

	await commands.get('alltokens.addModel')();
	assert.ok(messages.pop().startsWith('AllTokens: модель qwen/qwen4-max добавлена.'));

	// Unsupported locale falls back to English.
	vscodeStub.env.language = 'fr';
	await commands.get('alltokens.testConnection')();
	assert.ok(messages.pop().startsWith('AllTokens: OK, 1 models available via'));

	console.log('localize.cjs: OK');
	console.log('placeholders:', placeholders.size, '| ru translations:', translated.length);
})().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
