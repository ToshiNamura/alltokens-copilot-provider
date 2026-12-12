'use strict';

/**
 * Covers the extension-owned model file: creation, atomic writes, the import of the
 * legacy `alltokens.models` setting, an explicit empty list and recovery from a
 * corrupt file. Uses a throwaway folder, never the real VS Code storage.
 *
 * Run: node test/model-store.cjs
 */

const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

class Disposable { dispose() { } }

const settings = {};
const logs = [];

const vscodeStub = {
	env: { language: 'en' },
	Disposable,
	ConfigurationTarget: { Global: 1 },
	window: {
		createOutputChannel: () => ({
			info: () => { },
			warn: line => logs.push(`warn ${line}`),
			error: line => logs.push(`error ${line}`),
			debug: () => { },
			appendLine: () => { },
			show() { },
			dispose() { },
		}),
	},
	workspace: {
		getConfiguration: () => ({
			get: (key, fallback) => (key in settings ? settings[key] : fallback),
			update: async (key, value) => { settings[key] = value; },
		}),
	},
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
	if (request === 'vscode') {
		return vscodeStub;
	}
	return originalLoad.call(this, request, parent, isMain);
};

const store = require(path.join(__dirname, '..', 'out', 'modelStore.js'));
const config = require(path.join(__dirname, '..', 'out', 'config.js'));
const { migrateModelsToStore } = require(path.join(__dirname, '..', 'out', 'migrations.js'));

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'alltokens-store-'));
process.on('exit', () => {
	try {
		fs.rmSync(folder, { recursive: true, force: true });
	} catch { }
});

const file = path.join(folder, 'models.json');
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));

(async () => {
	// ---- legacy fallback: no storage folder is available ----
	store.configureModelStore(undefined);
	assert.strictEqual(store.getModelStorePath(), undefined, 'no storage folder means no file');
	assert.strictEqual(store.hasModelStore(), false);
	delete settings.models;
	assert.deepStrictEqual(
		config.getConfiguredModels().map(model => model.id),
		['alltokens/auto', 'alltokens/auto-code', 'alltokens/pareto-code', 'alltokens/free'],
		'without a file an unwritten setting still yields the routing models',
	);
	assert.strictEqual(await migrateModelsToStore(), false, 'nothing can be created without a folder');

	// ---- fresh install: the file is created with the routing models ----
	store.configureModelStore({ globalStorageUri: { fsPath: folder } });
	assert.strictEqual(store.getModelStorePath(), file);
	assert.strictEqual(store.hasModelStore(), false, 'the folder alone is not a store');
	assert.strictEqual(await migrateModelsToStore(), true, 'a fresh install writes the defaults');
	assert.ok(fs.existsSync(file), 'models.json is created');
	assert.strictEqual(read().version, 1, 'the document carries a schema version');
	assert.deepStrictEqual(read().models.map(model => model.id),
		['alltokens/auto', 'alltokens/auto-code', 'alltokens/pareto-code', 'alltokens/free']);
	assert.strictEqual(await migrateModelsToStore(), false, 'the migration runs once');
	assert.ok(!fs.existsSync(`${file}.tmp`), 'no temporary file is left behind');

	// ---- an explicit empty list is imported, not replaced by the defaults ----
	fs.rmSync(file);
	settings.models = [];
	assert.strictEqual(await migrateModelsToStore(), true);
	assert.deepStrictEqual(read().models, [], 'an explicit empty list stays empty');
	assert.strictEqual(settings.models, undefined, 'the legacy setting is cleared after the import');
	assert.deepStrictEqual(config.getConfiguredModels(), [], 'no models is a valid state');
	delete settings.models;

	// ---- a pre-store installation keeps its models ----
	fs.rmSync(file);
	settings.models = [
		{ id: 'anthropic/claude-sonnet-5', name: 'Claude Sonnet 5', contextWindow: 1000000 },
		{ id: 'qwen/qwen4-max', name: 'Qwen4 Max', contextWindow: 1000000, maxOutputTokens: 64000 },
	];
	assert.strictEqual(await migrateModelsToStore(), true);
	assert.deepStrictEqual(read().models.map(model => model.id),
		['anthropic/claude-sonnet-5', 'qwen/qwen4-max'], 'every configured model is imported');
	assert.strictEqual(settings.models, undefined, 'the setting is removed so the file is authoritative');
	assert.deepStrictEqual(config.getConfiguredModels().map(model => model.id),
		['anthropic/claude-sonnet-5', 'qwen/qwen4-max'],
		'the getter reads the file');

	// A later edit of the setting does not override the file.
	settings.models = [{ id: 'z-ai/glm-5.3-flash', name: 'GLM', contextWindow: 200000 }];
	assert.deepStrictEqual(config.getConfiguredModels().map(model => model.id),
		['anthropic/claude-sonnet-5', 'qwen/qwen4-max'], 'the file wins over the legacy setting');
	delete settings.models;

	// ---- writes are atomic and read back ----
	store.writeModels([{ id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', contextWindow: 1000000 }]);
	assert.deepStrictEqual(store.readModels().map(model => model.id), ['openai/gpt-6-luna']);
	assert.ok(!fs.existsSync(`${file}.tmp`), 'the temporary file is renamed, not left behind');
	assert.ok(fs.readFileSync(file, 'utf8').endsWith('\n'), 'the file ends with a newline');

	// ---- the catalog description is never persisted ----
	store.writeModels([{
		id: 'openai/gpt-6-luna',
		name: 'GPT-6 Luna',
		contextWindow: 1000000,
		description: 'Catalog paragraph that only bloats the file',
	}]);
	assert.ok(!fs.readFileSync(file, 'utf8').includes('description'), 'a description passed in is dropped on write');
	assert.ok(!('description' in store.readModels()[0]), 'and it is not returned on read');
	assert.strictEqual(store.modelsHaveDescriptions(), false);

	// A file written by an earlier version is cleaned up, and the cleanup is reported once.
	fs.writeFileSync(file, `${JSON.stringify({
		version: 1,
		models: [{ id: 'qwen/qwen4-max', name: 'Qwen4 Max', description: 'old paragraph' }],
	}, null, 2)}\n`, 'utf8');
	assert.strictEqual(store.modelsHaveDescriptions(), true, 'the legacy field is detected');
	assert.ok(!('description' in store.readModels()[0]), 'reading already hides it from the picker');
	const { dropModelDescriptions } = require(path.join(__dirname, '..', 'out', 'migrations.js'));
	assert.strictEqual(await dropModelDescriptions(), true, 'the migration rewrites the file');
	assert.ok(!fs.readFileSync(file, 'utf8').includes('description'), 'the file no longer carries the paragraph');
	assert.strictEqual(await dropModelDescriptions(), false, 'a clean file is left alone');
	store.writeModels([{ id: 'alltokens/auto', name: 'Auto', contextWindow: 200000 }]);

	// A change made by another window is picked up (the cache follows the file).
	fs.writeFileSync(file, `${JSON.stringify({
		version: 1,
		models: [{ id: 'meta/muse-ember-1.1:free', name: 'Muse Ember' }],
	}, null, 2)}\n`, 'utf8');
	assert.deepStrictEqual(store.readModels().map(model => model.id), ['meta/muse-ember-1.1:free'],
		'a file changed outside this process is re-read');

	// ---- a corrupt file does not break the picker ----
	fs.writeFileSync(file, '{ this is not json', 'utf8');
	assert.deepStrictEqual(store.readModels(), [], 'a corrupt file yields no models');
	assert.ok(logs.some(line => line.startsWith('error')), 'the failure is logged');
	store.writeModels([{ id: 'alltokens/auto', name: 'Auto', contextWindow: 200000 }]);
	assert.deepStrictEqual(store.readModels().map(model => model.id), ['alltokens/auto'],
		'the next write repairs the file');

	// Entries without an id are dropped instead of being published.
	store.writeModels([{ name: 'broken' }, { id: 'alltokens/free', name: 'Free' }]);
	assert.deepStrictEqual(read().models.map(model => model.id), ['alltokens/free']);

	console.log('model-store.cjs: OK');
})().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
