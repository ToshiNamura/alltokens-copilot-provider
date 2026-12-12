'use strict';

/**
 * Exercises the Add Model / Remove Model commands with a stubbed catalog and
 * stubbed quick pick. No network, no real key.
 *
 * Run: node test/commands.cjs
 */

const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alltokens-commands-'));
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

const settings = {};
const commands = new Map();
const messages = [];
const opened = [];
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
	Uri: { file: fsPath => ({ fsPath, scheme: 'file' }) },
	window: {
		createOutputChannel: () => ({ info: () => { }, warn: () => { }, error: () => { }, debug: () => { }, appendLine: () => { }, show() { }, dispose() { } }),
		showInputBox: async () => undefined,
		showQuickPick: async items => quickPickResponse(items),
		showInformationMessage: message => { messages.push(message); },
		showWarningMessage: message => { messages.push(message); },
		showErrorMessage: message => { messages.push(message); },
		showTextDocument: async (document, options) => { opened.push({ path: document.uri.fsPath, options }); },
	},
	workspace: {
		getConfiguration: () => ({
			get: (key, fallback) => (key in settings ? settings[key] : fallback),
			update: async (key, value) => { settings[key] = value; },
		}),
		openTextDocument: async uri => ({ uri, getText: () => fs.readFileSync(uri.fsPath, 'utf8') }),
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
		globalStorageUri: { fsPath: storeDir },
	});

	const store = require(path.join(__dirname, '..', 'out', 'modelStore.js'));
	// Start from an empty list so the assertions cover the commands, not the defaults.
	store.writeModels([]);

	// Add the first catalog entry.
	assert.ok(commands.has('alltokens.setRoutingObjective'), 'setRoutingObjective command registered');
	assert.ok(commands.has('alltokens.openModelsFile'), 'openModelsFile command registered');
	const pickById = id => items => items.find(item => item.label === id);	quickPickResponse = pickById('qwen/qwen4-max');
	await commands.get('alltokens.addModel')();
	assert.strictEqual(store.readModels().length, 1);
	assert.strictEqual(store.readModels()[0].id, 'qwen/qwen4-max');
	assert.strictEqual(store.readModels()[0].contextWindow, 1000000);
	assert.ok(!('maxOutputTokens' in store.readModels()[0]), 'no output limit is stored when the catalog omits one');

	// Adding the same model again does not duplicate it.
	await commands.get('alltokens.addModel')();
	assert.strictEqual(store.readModels().length, 1);

	// Add the second entry.
	quickPickResponse = pickById('meta/muse-ember-1.1:free');
	await commands.get('alltokens.addModel')();
	assert.strictEqual(store.readModels().length, 2);
	assert.strictEqual(store.readModels()[1].id, 'meta/muse-ember-1.1:free');
	assert.strictEqual(store.readModels()[1].maxOutputTokens, 64000);

	// Remove one model.
	quickPickResponse = items => [items[0]];
	await commands.get('alltokens.removeModel')();
	assert.strictEqual(store.readModels().length, 1);
	assert.strictEqual(store.readModels()[0].id, 'meta/muse-ember-1.1:free');

	// Cancelling the picker changes nothing.
	quickPickResponse = () => undefined;
	await commands.get('alltokens.removeModel')();
	assert.strictEqual(store.readModels().length, 1);

	// Removing the last model returns to "no models".
	quickPickResponse = items => [items[0]];
	await commands.get('alltokens.removeModel')();
	assert.strictEqual(store.readModels().length, 0);

	// The objective command writes the routing metadata and can clear it again.
	quickPickResponse = items => items.find(item => item.label === 'Medium');
	await commands.get('alltokens.setRoutingObjective')();
	assert.strictEqual(settings.metadata.objective, 'fastest');
	assert.deepStrictEqual(Object.keys(settings.metadata), ['objective'], 'other metadata keys are not invented');

	quickPickResponse = items => items.find(item => item.label === 'As configured');
	await commands.get('alltokens.setRoutingObjective')();
	assert.ok(!('objective' in settings.metadata), '"as configured" clears the objective');

	// The model file opens in the editor, and is created when it was removed by hand.
	const modelFile = path.join(storeDir, 'models.json');
	fs.rmSync(modelFile, { force: true });
	await commands.get('alltokens.openModelsFile')();
	assert.ok(fs.existsSync(modelFile), 'a missing model file is written before it is opened');
	assert.strictEqual(opened.length, 1, 'the file is shown in an editor');
	assert.strictEqual(opened[0].path, modelFile);
	assert.strictEqual(opened[0].options.preview, false, 'the tab stays open, it is not a preview');
	assert.strictEqual(JSON.parse(fs.readFileSync(modelFile, 'utf8')).version, 1);

	// Without a storage folder the command reports it instead of failing silently.
	store.configureModelStore(undefined);
	await commands.get('alltokens.openModelsFile')();
	assert.ok(messages.pop().includes('storage folder'), 'the missing folder is reported');
	assert.strictEqual(opened.length, 1, 'nothing is opened without a path');

	console.log('commands.cjs: OK');
	console.log('messages:', messages);
})().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
