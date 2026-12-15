'use strict';

/**
 * Verifies the migrations that run on activation:
 *   1. the legacy `alltokens.models` setting is imported into the extension's own
 *      `models.json` and then removed;
 *   2. routing models are seeded once into an existing list;
 *   3. the 0.4.1 hard-coded `maxOutputTokens: 32000` is dropped unless a global
 *      limit was configured on purpose.
 *
 * Run: node test/migration.cjs
 */

const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

class Disposable { dispose() { } }
class EventEmitter { constructor() { this.event = () => new Disposable(); } fire() { } dispose() { } }

const settings = { maxOutputTokens: 0 };

const vscodeStub = {
	env: { language: 'en' },
	ConfigurationTarget: { Global: 1 },
	Disposable,
	EventEmitter,
	window: {
		createOutputChannel: () => ({ info: () => { }, warn: () => { }, error: () => { }, debug: () => { }, appendLine: () => { }, show() { }, dispose() { } }),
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

const { dropModelDescriptions, migrateLegacyOutputLimit, migrateModelsToStore, migrateRoutingModelNames, seedRoutingModels } = require(path.join(__dirname, '..', 'out', 'migrations.js'));
const config = require(path.join(__dirname, '..', 'out', 'config.js'));
const store = require(path.join(__dirname, '..', 'out', 'modelStore.js'));

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'alltokens-migration-'));
process.on('exit', () => {
	try {
		fs.rmSync(folder, { recursive: true, force: true });
	} catch { }
});

const file = path.join(folder, 'models.json');
const ids = () => config.getConfiguredModels().map(model => model.id);

(async () => {
	// ---- without a storage folder nothing is imported, the setting keeps working ----
	store.configureModelStore(undefined);
	delete settings.models;
	assert.deepStrictEqual(ids(),
		['alltokens/auto', 'alltokens/auto-code', 'alltokens/pareto-code', 'alltokens/free'],
		'an unset setting falls back to the routing models');
	assert.strictEqual(await migrateModelsToStore(), false);

	// ---- a pre-store installation is imported ----
	store.configureModelStore({ globalStorageUri: { fsPath: folder } });
	settings.models = [
		{ id: 'anthropic/claude-sonnet-5', name: 'Claude Sonnet 5', contextWindow: 1000000, maxOutputTokens: 32000 },
		{ id: 'anthropic/claude-opus-4.1', name: 'Claude Opus 4.1', contextWindow: 200000, maxOutputTokens: 64000 },
		{ id: 'qwen/qwen4-max', name: 'Qwen4 Max', contextWindow: 1000000 },
	];
	assert.strictEqual(await migrateModelsToStore(), true);
	assert.strictEqual(settings.models, undefined, 'the setting is removed after the import');
	assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).version, 1);
	assert.deepStrictEqual(ids(), ['anthropic/claude-sonnet-5', 'anthropic/claude-opus-4.1', 'qwen/qwen4-max']);

	// ---- the legacy 32000 output limit is dropped from the file ----
	assert.strictEqual(await migrateLegacyOutputLimit(), true);
	const migrated = config.getConfiguredModels();
	assert.ok(!('maxOutputTokens' in migrated[0]), 'legacy 32000 limit must be dropped');
	assert.strictEqual(migrated[1].maxOutputTokens, 64000, 'a real catalog limit must survive');
	assert.ok(!('maxOutputTokens' in migrated[2]), 'entries without a limit stay untouched');

	// The migration is idempotent.
	assert.strictEqual(await migrateLegacyOutputLimit(), false);

	// A configured global limit means 32000 may be intentional, so nothing is rewritten.
	store.writeModels([{ id: 'anthropic/claude-sonnet-5', contextWindow: 1000000, maxOutputTokens: 32000 }]);
	settings.maxOutputTokens = 32000;
	assert.strictEqual(await migrateLegacyOutputLimit(), false);
	assert.strictEqual(config.getConfiguredModels()[0].maxOutputTokens, 32000);
	settings.maxOutputTokens = 0;

	// ---- routing models are seeded once into an existing list ----
	const state = new Map();
	const context = {
		globalState: {
			get: key => state.get(key),
			update: async (key, value) => { state.set(key, value); },
		},
	};

	store.writeModels([{ id: 'anthropic/claude-sonnet-5', contextWindow: 1000000 }]);
	assert.strictEqual(await seedRoutingModels(context), true);
	assert.deepStrictEqual(ids(),
		['anthropic/claude-sonnet-5', 'alltokens/auto', 'alltokens/auto-code', 'alltokens/pareto-code', 'alltokens/free'],
		'routing models are appended, existing models keep their order');

	// A second activation does nothing.
	assert.strictEqual(await seedRoutingModels(context), false);

	// Removing a routing model sticks: it is not resurrected.
	store.writeModels(config.getConfiguredModels().filter(model => model.id !== 'alltokens/auto'));
	assert.strictEqual(await seedRoutingModels(context), false);
	assert.ok(!ids().includes('alltokens/auto'), 'removed model stays removed');

	// ---- routing model names gain the brand prefix once ----
	store.writeModels([
		{ id: 'alltokens/auto', name: 'Auto Router', contextWindow: 2000000 },
		{ id: 'alltokens/auto-code', name: 'Auto Code', contextWindow: 2000000 },
		{ id: 'alltokens/free', name: 'My Free Router', contextWindow: 200000 },
		{ id: 'openai/gpt-6.2-sol', name: 'OpenAI: GPT-6.2 Sol', contextWindow: 1050000 },
	]);
	assert.strictEqual(await migrateRoutingModelNames(), true, 'legacy default names are prefixed');
	const named = config.getConfiguredModels().map(model => model.name);
	assert.deepStrictEqual(named, [
		'AllTokens: Auto Router',
		'AllTokens: Auto Code',
		'My Free Router',
		'OpenAI: GPT-6.2 Sol',
	], 'only the old default names change: a custom rename and catalog names stay as they are');
	assert.strictEqual(await migrateRoutingModelNames(), false, 'the migration is idempotent');

	console.log('migration.cjs: OK');
})().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
