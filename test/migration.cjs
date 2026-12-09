'use strict';

/**
 * Verifies the 0.4.1 migration: models saved by earlier versions carry a
 * hard-coded `maxOutputTokens: 32000` fallback that must be dropped, unless the
 * user configured a global limit on purpose.
 *
 * Run: node test/migration.cjs
 */

const assert = require('assert');
const Module = require('module');
const path = require('path');

class Disposable { dispose() { } }
class EventEmitter { constructor() { this.event = () => new Disposable(); } fire() { } dispose() { } }

const settings = {
	maxOutputTokens: 0,
	models: [
		{ id: 'anthropic/claude-sonnet-5', name: 'Claude Sonnet 5', contextWindow: 1000000, maxOutputTokens: 32000 },
		{ id: 'anthropic/claude-opus-4.1', name: 'Claude Opus 4.1', contextWindow: 200000, maxOutputTokens: 64000 },
		{ id: 'qwen/qwen4-max', name: 'Qwen4 Max', contextWindow: 1000000 },
	],
};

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

const { migrateLegacyOutputLimit } = require(path.join(__dirname, '..', 'out', 'migrations.js'));

(async () => {
	// The legacy fallback is removed, explicit limits are kept.
	assert.strictEqual(await migrateLegacyOutputLimit(), true);
	assert.ok(!('maxOutputTokens' in settings.models[0]), 'legacy 32000 limit must be dropped');
	assert.strictEqual(settings.models[1].maxOutputTokens, 64000, 'a real catalog limit must survive');
	assert.ok(!('maxOutputTokens' in settings.models[2]), 'entries without a limit stay untouched');

	// The migration is idempotent.
	assert.strictEqual(await migrateLegacyOutputLimit(), false);

	// A configured global limit means 32000 may be intentional, so nothing is rewritten.
	settings.maxOutputTokens = 32000;
	settings.models = [{ id: 'anthropic/claude-sonnet-5', contextWindow: 1000000, maxOutputTokens: 32000 }];
	assert.strictEqual(await migrateLegacyOutputLimit(), false);
	assert.strictEqual(settings.models[0].maxOutputTokens, 32000);

	console.log('migration.cjs: OK');
})().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
