'use strict';

/**
 * Exercises the Add Model / Remove Model commands with a stubbed catalog and
 * stubbed quick pick. No network, no real key.
 *
 * Run: node test/commands.cjs
 */

const assert = require('assert');
const Module = require('module');
const path = require('path');

class TextPart { constructor(value) { this.value = value; } }
class PassThrough { }
class ThemeIcon { constructor(id) { this.id = id; } }
class Disposable { dispose() { } }
class EventEmitter { constructor() { this.event = () => new Disposable(); } fire() { } dispose() { } }

const settings = { models: [] };
const commands = new Map();
const messages = [];
let quickPickResponse;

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
	ConfigurationTarget: { Global: 1 },
	window: {
		createOutputChannel: () => ({ info: () => { }, warn: () => { }, error: () => { }, debug: () => { }, appendLine: () => { }, show() { }, dispose() { } }),
		showInputBox: async () => undefined,
		showQuickPick: async items => quickPickResponse(items),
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

global.fetch = async url => {
	assert.ok(String(url).endsWith('/models'), `unexpected catalog URL ${url}`);
	return {
		ok: true,
		status: 200,
		text: async () => JSON.stringify({
			data: [
				{
					id: 'qwen/qwen4-max',
					name: 'Qwen4 Max',
					context_length: 1000000,
					top_provider: { max_completion_tokens: null },
					supported_parameters: ['tools'],
					architecture: { input_modalities: ['text', 'image'] },
				},
				{
					id: 'meta/muse-ember-1.1:free',
					name: 'Muse Ember',
					context_length: 1048576,
					top_provider: { max_completion_tokens: 64000 },
					supported_parameters: ['tools'],
					architecture: { input_modalities: ['text', 'image'] },
				},
			],
		}),
	};
};

const extension = require(path.join(__dirname, '..', 'out', 'extension.js'));

(async () => {
	extension.activate({
		subscriptions: [],
		secrets: { get: async () => undefined, store: async () => { }, delete: async () => { } },
	});

	// Add the first catalog entry.
	assert.ok(commands.has('alltokens.setRoutingObjective'), 'setRoutingObjective command registered');
	const pickById = id => items => items.find(item => item.label === id);	quickPickResponse = pickById('qwen/qwen4-max');
	await commands.get('alltokens.addModel')();
	assert.strictEqual(settings.models.length, 1);
	assert.strictEqual(settings.models[0].id, 'qwen/qwen4-max');
	assert.strictEqual(settings.models[0].contextWindow, 1000000);
	assert.ok(!('maxOutputTokens' in settings.models[0]), 'no output limit is stored when the catalog omits one');

	// Adding the same model again does not duplicate it.
	await commands.get('alltokens.addModel')();
	assert.strictEqual(settings.models.length, 1);

	// Add the second entry.
	quickPickResponse = pickById('meta/muse-ember-1.1:free');
	await commands.get('alltokens.addModel')();
	assert.strictEqual(settings.models.length, 2);
	assert.strictEqual(settings.models[1].id, 'meta/muse-ember-1.1:free');
	assert.strictEqual(settings.models[1].maxOutputTokens, 64000);

	// Remove one model.
	quickPickResponse = items => [items[0]];
	await commands.get('alltokens.removeModel')();
	assert.strictEqual(settings.models.length, 1);
	assert.strictEqual(settings.models[0].id, 'meta/muse-ember-1.1:free');

	// Cancelling the picker changes nothing.
	quickPickResponse = () => undefined;
	await commands.get('alltokens.removeModel')();
	assert.strictEqual(settings.models.length, 1);

	// Removing the last model returns to "no models".
	quickPickResponse = items => [items[0]];
	await commands.get('alltokens.removeModel')();
	assert.strictEqual(settings.models.length, 0);

	// The objective command writes the routing metadata and can clear it again.
	quickPickResponse = items => items.find(item => item.label === 'Medium');
	await commands.get('alltokens.setRoutingObjective')();
	assert.strictEqual(settings.metadata.objective, 'fastest');
	assert.deepStrictEqual(Object.keys(settings.metadata), ['objective'], 'other metadata keys are not invented');

	quickPickResponse = items => items.find(item => item.label === 'As configured');
	await commands.get('alltokens.setRoutingObjective')();
	assert.ok(!('objective' in settings.metadata), '"as configured" clears the objective');

	console.log('commands.cjs: OK');
	console.log('messages:', messages);
})().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
