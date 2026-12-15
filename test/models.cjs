'use strict';

/**
 * Checks the "no models by default" behaviour, the add/remove helpers and the
 * catalog mapping. No network access is required.
 *
 * Run: node test/models.cjs
 */

const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

/** Model list now lives in the extension's own file; each run gets a throwaway folder. */
const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alltokens-models-'));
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

const settings = {}; // models is undefined: default empty list
const commands = new Map();

// The chat-completion assertion below must not depend on the machine's credentials.
process.env.ALLTOKENS_API_KEY = 'test-key';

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
		showQuickPick: async () => undefined,
		showInformationMessage: () => undefined,
		showWarningMessage: () => undefined,
		showErrorMessage: () => undefined,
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

global.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ data: [] }) });

const extension = require(path.join(__dirname, '..', 'out', 'extension.js'));
const models = require(path.join(__dirname, '..', 'out', 'provider', 'models.js'));
const catalog = require(path.join(__dirname, '..', 'out', 'catalog.js'));
const tokens = require(path.join(__dirname, '..', 'out', 'provider', 'tokens.js'));
const convert = require(path.join(__dirname, '..', 'out', 'provider', 'convert.js'));
const routing = require(path.join(__dirname, '..', 'out', 'routing.js'));
const config = require(path.join(__dirname, '..', 'out', 'config.js'));
const requestKind = require(path.join(__dirname, '..', 'out', 'provider', 'requestKind.js'));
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
		globalStorageUri: { fsPath: storeDir },
	});

	const store = require(path.join(__dirname, '..', 'out', 'modelStore.js'));
	const storedIds = () => config.getConfiguredModels().map(model => model.id);

	assert.ok(commands.has('alltokens.addModel'), 'addModel command registered');
	assert.ok(commands.has('alltokens.removeModel'), 'removeModel command registered');
	assert.ok(commands.has('alltokens.openGuide'), 'openGuide command registered');

	// A fresh install starts with the routing models already written to models.json.
	let infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	assert.deepStrictEqual(
		infos.map(info => info.id),
		['alltokens/auto', 'alltokens/auto-code', 'alltokens/pareto-code', 'alltokens/free'],
		'routing models are published by default',
	);
	assert.ok(infos[0].configurationSchema, 'the default Auto entry carries the objective selector');
	assert.ok(infos.every(info => String(info.name).startsWith('AllTokens: ')),
		'every default routing model names its origin in the picker');
	assert.ok(fs.existsSync(path.join(storeDir, 'models.json')), 'the extension owns its model file');

	// An explicit empty list stays empty.
	store.writeModels([]);
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	assert.deepStrictEqual(infos, [], 'an explicitly empty list must stay empty');

	// Adding a model to the list deduplicates by id.
	const model = models.normalizeModel({ id: 'meta/muse-ember-1.1:free', name: 'Muse', contextWindow: 1000000, maxOutputTokens: 8000, description: 'Catalog description that is no longer kept' });
	assert.strictEqual(model.maxInputTokens, 992000);
	assert.strictEqual(model.requestMaxTokens, 8000, 'an explicit limit is sent as max_tokens');
	assert.ok(!('description' in model), 'the catalog description is not part of a configured model');
	let list = models.addModelToList([], model);
	assert.strictEqual(list.length, 1);
	list = models.addModelToList(list, model);
	assert.strictEqual(list.length, 1, 'duplicate must not be added');

	// Removing by id.
	const removed = models.removeModelsFromList(list, ['meta/muse-ember-1.1:free']);
	assert.deepStrictEqual(removed, []);

	// Adaptive token estimation: calibrated from usage, clamped to a sane range.
	assert.strictEqual(tokens.estimateTokens('abcdefgh', 4), 2);
	assert.ok(tokens.updateCharsPerToken(4, 1000, 200) > 4, 'ratio must follow the API usage');
	assert.strictEqual(tokens.updateCharsPerToken(4, 0, 1), 4, 'missing request data must not change the ratio');

	// Every part type counts: tool calls, tool results and images used to count as 0,
	// so the host believed the conversation was smaller than it was.
	const toolCallMessage = {
		role: 2,
		content: [{ callId: 'call_1', name: 'read_file', input: { path: 'a'.repeat(40) } }],
	};
	assert.ok(tokens.estimateMessageTokens(toolCallMessage, 4) > 10,
		'a tool call contributes its id, name and arguments');
	assert.ok(tokens.estimateMessageTokens({
		role: 1,
		content: [new TextPart('ok'), { callId: 'call_1', content: [new TextPart('b'.repeat(400))] }],
	}, 4) > 100, 'a tool result contributes its nested text');
	assert.strictEqual(tokens.estimateMessageTokens({ role: 1, content: [{ mimeType: 'image/png', data: new Uint8Array(40000) }] }, 4),
		384, 'an image has a fixed weight, not one derived from its byte size');
	assert.strictEqual(tokens.estimateMessageTokens('abcdefgh', 4), 2);

	// Copilot's own helper requests are recognised, so they can skip the strong model.
	const classify = (system, extra = {}) => requestKind.classifyRequest({
		messages: [{ role: 1, content: [new TextPart(system)], ...extra }],
		tools: extra.tools,
	});
	assert.strictEqual(classify('You are an expert in crafting ultra-compact titles for chats'), 'chat-title');
	assert.strictEqual(classify('You are an AI programming assistant, helping a software developer to come with the best git commit message for their code changes.'), 'git-commit-message');
	assert.strictEqual(classify('You are a distinguished software engineer.'), 'rename-suggestions');
	assert.strictEqual(classify('You are a background task tracker'), 'todo-tracker');
	assert.strictEqual(classify('You are an expert AI programming assistant in VS Code'), 'main-agent');
	assert.ok(requestKind.isUtilityRequest('chat-title'), 'a chat title is a utility request');
	assert.ok(!requestKind.isUtilityRequest('main-agent'), 'the main agent is not');

	// Subagent launchers are forwarded by default (delegation works), and hidden on demand.
	const offeredTools = [
		{ name: 'powershell', description: 'Run a command', inputSchema: { type: 'object' } },
		{ name: 'task', description: 'Launch a subagent', inputSchema: { type: 'object' } },
		{ name: 'search_code_subagent', description: 'Search via subagent', inputSchema: { type: 'object' } },
	];
	const allowedTools = convert.convertTools(offeredTools);
	assert.strictEqual(allowedTools.length, 3, 'subagent launchers must be forwarded by default');
	const hiddenTools = convert.convertTools(offeredTools, 'hide');
	assert.deepStrictEqual(hiddenTools.map(tool => tool.function.name), ['powershell']);
	assert.deepStrictEqual(convert.findSubagentTools(offeredTools), ['task', 'search_code_subagent']);
	assert.deepStrictEqual(convert.convertTools([{ name: 'task', description: '' }], 'hide'), undefined,
		'a tool list reduced to subagent launchers must be omitted');

	// No configured output limit -> nothing is sent as max_tokens, the picker shows a derived budget.
	const autoModel = models.normalizeModel({ id: 'anthropic/claude-sonnet-5', contextWindow: 1000000 });
	assert.strictEqual(autoModel.requestMaxTokens, undefined, 'no limit must be invented');
	assert.strictEqual(autoModel.maxOutputTokens, 65536, 'picker budget is capped at a quarter of the window');
	assert.strictEqual(autoModel.maxInputTokens, 1000000 - 65536);
	assert.strictEqual(models.deriveMaxOutputTokens(200000), 50000);
	assert.strictEqual(models.deriveMaxOutputTokens(1024), 1024);

	// The global setting is used when the model entry has no limit of its own.
	const globalModel = models.normalizeModel({ id: 'anthropic/claude-opus-4.1', contextWindow: 200000 }, 64000);
	assert.strictEqual(globalModel.requestMaxTokens, 64000);
	assert.strictEqual(globalModel.maxOutputTokens, 64000);

	// A per-model value wins over the global one.
	const perModel = models.normalizeModel({ id: 'anthropic/claude-opus-4.1', contextWindow: 200000, maxOutputTokens: 8000 }, 64000);
	assert.strictEqual(perModel.requestMaxTokens, 8000);

	// Configured models are published, limits are derived.
	store.writeModels([model]);
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	assert.deepStrictEqual(infos.map(info => info.id), ['meta/muse-ember-1.1:free'],
		'no alias entry by default: VS Code lists every entry of a third-party provider');
	const primary = infos[0];
	assert.strictEqual(primary.maxInputTokens, 992000);
	assert.strictEqual(primary.maxOutputTokens, 8000);
	assert.strictEqual(primary.isUserSelectable, true);
	assert.strictEqual(primary.detail, '1.0M ctx · tools', 'the catalog description is not shown in the picker');
	assert.ok(!String(primary.tooltip).includes('Catalog'), 'the description paragraph is gone from the tooltip');

	// Short ids are opt-in; agent definitions need them, the picker does not.
	settings.exposeModelAliases = true;
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	const alias = infos.find(info => info.id === 'muse-ember-1.1:free');
	assert.ok(alias, 'exposeModelAliases publishes the short id');
	assert.strictEqual(alias.isUserSelectable, false, 'aliases are not meant for manual picking');
	assert.strictEqual(alias.maxInputTokens, primary.maxInputTokens);
	assert.strictEqual(models.shortModelId('openai/gpt-6-luna'), 'gpt-6-luna');
	assert.strictEqual(models.findModel(models.buildModelIndex(), 'muse-ember-1.1:free').id,
		'meta/muse-ember-1.1:free');

	// A request for the alias is sent to the API with the full catalog id.
	let chatBody;
	global.fetch = async (_url, init) => {
		chatBody = JSON.parse(init.body);
		return {
			ok: true,
			status: 200,
			headers: { get: () => 'application/json' },
			json: async () => ({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
		};
	};
	await provider.provideLanguageModelChatResponse(
		alias,
		[{ role: 1, content: [new TextPart('hi')] }],
		{ tools: [] },
		{ report: () => { } },
		token,
	);
	assert.strictEqual(chatBody.model, 'meta/muse-ember-1.1:free', 'the API must receive the prefixed id');
	settings.exposeModelAliases = false;

	// Explicit aliases from the setting are published too.
	settings.modelAliases = { 'claude-short': 'meta/muse-ember-1.1:free' };
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	assert.ok(infos.some(info => info.id === 'claude-short'), 'alltokens.modelAliases adds ids');
	delete settings.modelAliases;

	// Routing metadata: global setting, per-model override, request field.
	settings.metadata = { objective: 'cheapest', allowed_models: ['openai/*', ' anthropic/* '], bogus_objective: 'x' };
	const routingModel = models.normalizeModel({ id: 'alltokens/auto', contextWindow: 200000 }, 0, config.getRoutingMetadata());
	assert.deepStrictEqual(routingModel.metadata, {
		objective: 'cheapest',
		allowed_models: ['openai/*', 'anthropic/*'],
		bogus_objective: 'x',
	}, 'unknown metadata keys are forwarded, lists are trimmed');

	const overridden = models.normalizeModel(
		{ id: 'alltokens/auto', contextWindow: 200000, metadata: { objective: 'fastest', blocked_models: ['google/*'] } },
		0,
		config.getRoutingMetadata(),
	);
	assert.strictEqual(overridden.metadata.objective, 'fastest', 'a per-model objective wins');
	assert.deepStrictEqual(overridden.metadata.allowed_models, ['openai/*', 'anthropic/*'], 'other global keys survive');
	assert.deepStrictEqual(overridden.metadata.blocked_models, ['google/*']);

	assert.deepStrictEqual(routing.normalizeMetadata({ objective: 'wrong', allowed_models: [], provider_policy: 'x' }), {},
		'invalid routing values are dropped instead of sent');
	store.writeModels([{ id: 'alltokens/auto', name: 'Auto', contextWindow: 200000 }]);
	chatBody = undefined;
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	await provider.provideLanguageModelChatResponse(
		infos.find(info => info.id === 'alltokens/auto'),
		[{ role: 1, content: [new TextPart('hi')] }],
		{ tools: [] },
		{ report: () => { } },
		token,
	);
	assert.deepStrictEqual(chatBody.metadata, {
		objective: 'cheapest',
		allowed_models: ['openai/*', 'anthropic/*'],
		bogus_objective: 'x',
	}, 'the request carries alltokens.metadata');
	assert.strictEqual(chatBody.model, 'alltokens/auto');
	delete settings.metadata;

	// The picker panel selector: published only for routing models.
	store.writeModels([{ id: 'alltokens/auto', name: 'Auto', contextWindow: 200000 }]);
	settings.metadata = { objective: 'cheapest' };
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	const autoInfo = infos.find(info => info.id === 'alltokens/auto');
	assert.ok(autoInfo.configurationSchema, 'routing models publish a configuration panel');
	const objectiveProperty = autoInfo.configurationSchema.properties.reasoningEffort;
	assert.ok(objectiveProperty, 'the knob uses the key the Copilot harness renders');
	assert.deepStrictEqual(objectiveProperty.enum, ['low', 'medium', 'high', 'max'],
		'the Copilot harness only keeps levels from its own list');
	assert.strictEqual(objectiveProperty.default, 'low', 'the cheap objective preselects the low level');
	assert.strictEqual(objectiveProperty.title, 'Thinking level', 'the panel uses the Copilot wording');
	assert.ok(objectiveProperty.enumItemLabels.length === 4, 'every choice is labelled');
	assert.deepStrictEqual(objectiveProperty.enumItemLabels, ['Low', 'Medium', 'High', 'Max'],
		'every level is labelled like the Copilot thinking levels');
	assert.ok(String(autoInfo.detail).includes('auto-routing'), 'the router entry keeps a one-line description');

	// Without a configured objective the default is the balanced level.
	delete settings.metadata;
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	const unsetSchema = infos.find(info => info.id === 'alltokens/auto').configurationSchema;
	assert.strictEqual(unsetSchema.properties.reasoningEffort.default, 'high');
	settings.metadata = { objective: 'cheapest' };

	// A concrete model has nothing to configure.
	const concrete = models.toChatInfo(
		models.normalizeModel({ id: 'openai/gpt-6-luna', contextWindow: 1000000 }),
		{ hasApiKey: true, baseUrl: 'https://api.example.test' },
	);
	assert.strictEqual(concrete.configurationSchema, undefined, 'concrete models have no objective panel');
	assert.strictEqual(concrete.tooltip, undefined,
		'concrete models publish no tooltip: the model card renders it as the description');
	const routingInfo = infos.find(info => info.configurationSchema);
	assert.strictEqual(typeof routingInfo.tooltip, 'string', 'the routing tooltip must be a plain string');
	assert.ok(!String(routingInfo.tooltip).includes('\n'),
		'the routing tooltip stays a single line, the menu is small');
	assert.ok(!String(routingInfo.tooltip).includes('Routing'),
		'the tooltip does not repeat the routing objective, the panel already shows it');

	// The price stays in the card; the name is left alone because the suffix reads badly.
	const priced = models.toChatInfo(
		models.normalizeModel({ id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', contextWindow: 1000000, inputPrice: 13, outputPrice: 63 }),
		{ hasApiKey: true, baseUrl: 'https://api.example.test' },
	);
	assert.strictEqual(priced.name, 'GPT-6 Luna', 'the price is not appended to the model name');
	assert.ok(priced.infoText.pricing.includes('13 ₽/1M'), 'the price stays in the model card');

	// A reasoning model gets the thinking-level selector instead of a routing one.
	const reasoningInfo = models.toChatInfo(
		models.normalizeModel({ id: 'z-ai/glm-5.3-flash', contextWindow: 200000, reasoningEffort: true }),
		{ hasApiKey: true, baseUrl: 'https://api.example.test' },
	);
	const reasoningProperty = reasoningInfo.configurationSchema.properties.reasoningEffort;
	assert.deepStrictEqual(reasoningProperty.enum, ['low', 'medium', 'high', 'max'],
		'no `none` item: the harness labels that value itself, and it always reads as "None"');
	assert.deepStrictEqual(reasoningProperty.enumItemLabels, ['Low', 'Medium', 'High', 'Max']);
	assert.strictEqual(reasoningProperty.default, 'high', 'High is the default, like Copilot`s own models');

	// The level reaches the API as reasoning_effort, and Auto sends nothing.
	store.writeModels([{ id: 'z-ai/glm-5.3-flash', name: 'GLM', contextWindow: 200000, reasoningEffort: true }]);
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	const reasonerInfo = infos.find(info => info.id === 'z-ai/glm-5.3-flash');
	assert.ok(reasonerInfo.configurationSchema, 'the published reasoning model carries the panel');
	const sendReasoning = async level => {
		chatBody = undefined;
		await provider.provideLanguageModelChatResponse(
			reasonerInfo,
			[{ role: 1, content: [new TextPart('hi')] }],
			{ tools: [], modelConfiguration: { reasoningEffort: level } },
			{ report: () => { } },
			token,
		);
		return chatBody;
	};
	assert.strictEqual(await sendReasoning('high').then(body => body.reasoning_effort), 'high', 'the level is forwarded');
	assert.deepStrictEqual(await sendReasoning('high').then(body => body.metadata), { objective: 'cheapest' },
		'the level is not turned into a routing objective for a concrete model');
	assert.strictEqual(await sendReasoning(undefined).then(body => body.reasoning_effort), 'high',
		'a host that sends no configuration gets the default level');
	assert.strictEqual(await sendReasoning('nonsense').then(body => body.reasoning_effort), 'high',
		'an unknown level falls back to the default');
	assert.strictEqual(await sendReasoning('low').then(body => body.reasoning_effort), 'low', 'an explicit level wins');
	assert.strictEqual(await sendReasoning('none').then(body => body.reasoning_effort), undefined,
		'a session left on the removed `none` value sends no parameter');

	// A model without the capability never receives the parameter, even if the panel sends it.
	store.writeModels([{ id: 'qwen/qwen4-max', name: 'Qwen', contextWindow: 1000000 }]);
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	const plainInfo = infos.find(info => info.id === 'qwen/qwen4-max');
	assert.strictEqual(plainInfo.configurationSchema, undefined, 'no panel without the capability');
	chatBody = undefined;
	await provider.provideLanguageModelChatResponse(
		plainInfo,
		[{ role: 1, content: [new TextPart('hi')] }],
		{ tools: [], modelConfiguration: { reasoningEffort: 'high' } },
		{ report: () => { } },
		token,
	);
	assert.strictEqual(chatBody.reasoning_effort, undefined,
		'reasoning_effort is never sent to a model that does not advertise it');
	// Session choice overrides the configured metadata for that request only.
	const sendWith = async options => {
		chatBody = undefined;
		await provider.provideLanguageModelChatResponse(
			autoInfo,
			[{ role: 1, content: [new TextPart('hi')] }],
			options,
			{ report: () => { } },
			token,
		);
		return chatBody.metadata;
	};
	assert.deepStrictEqual(await sendWith({ tools: [], modelOptions: { reasoningEffort: 'low' } }),
		{ objective: 'cheapest' }, 'the panel level maps to cheap');
	assert.deepStrictEqual(await sendWith({ tools: [], modelConfiguration: { reasoningEffort: 'max' } }),
		{ objective: 'reliable' }, 'modelConfiguration is read as well');
	assert.deepStrictEqual(await sendWith({ tools: [], modelOptions: { objective: 'fastest' } }),
		{ objective: 'fastest' }, 'a raw objective is still accepted');
	assert.deepStrictEqual(await sendWith({ tools: [], modelOptions: { reasoningEffort: 'nonsense' } }),
		{ objective: 'cheapest' }, 'an unknown value falls back to the setting');
	store.writeModels([{ id: 'alltokens/auto', name: 'Auto', contextWindow: 200000 }]);
	delete settings.metadata;

	// Copilot's helper requests are answered by the cheap end of the router, so the
	// strong model picked for the conversation is not spent on chat titles.
	const TITLE_PROMPT = 'You are an expert in crafting ultra-compact titles for chats';
	const sendUtility = async (options = {}) => {
		chatBody = undefined;
		await provider.provideLanguageModelChatResponse(
			autoInfo,
			[{ role: 1, content: [new TextPart(TITLE_PROMPT)] }],
			{ tools: [], ...options },
			{ report: () => { } },
			token,
		);
		return chatBody.metadata;
	};
	assert.deepStrictEqual(await sendUtility(), { objective: 'cheapest' },
		'a background title request uses the cheapest objective');
	assert.deepStrictEqual(await sendUtility({ modelOptions: { reasoningEffort: 'max' } }), { objective: 'cheapest' },
		'the utility override wins over the panel level, the request is not a conversation');
	settings.utilityRequests = 'fastest';
	assert.deepStrictEqual(await sendUtility(), { objective: 'fastest' }, 'the setting picks the objective');
	settings.utilityRequests = 'off';
	assert.deepStrictEqual(await sendUtility(), undefined,
		'"off" keeps the configured metadata for helper requests');
	delete settings.utilityRequests;

	// A concrete model ignores metadata, so its request stays untouched.
	store.writeModels([{ id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', contextWindow: 1000000 }]);
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	chatBody = undefined;
	await provider.provideLanguageModelChatResponse(
		infos.find(info => info.id === 'openai/gpt-6-luna'),
		[{ role: 1, content: [new TextPart(TITLE_PROMPT)] }],
		{ tools: [] },
		{ report: () => { } },
		token,
	);
	assert.strictEqual(chatBody.metadata, undefined,
		'a concrete model is never given a routing objective');
	store.writeModels([{ id: 'alltokens/auto', name: 'Auto', contextWindow: 200000 }]);
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);

	// Catalog entry -> stored model shape.
	const mapped = catalog.mapCatalogEntry({
		id: 'qwen/qwen4-max',
		name: 'Qwen4 Max',
		context_length: 1000000,
		top_provider: { max_completion_tokens: null },
		supported_parameters: ['tools', 'temperature'],
		architecture: { input_modalities: ['text', 'image'] },
	});
	assert.strictEqual(mapped.toolCalling, true);
	assert.strictEqual(mapped.vision, true);
	assert.strictEqual(mapped.maxOutputTokens, undefined, 'catalog without a completion limit must not invent one');
	assert.strictEqual(mapped.reasoningEffort, false, 'a model without reasoning_effort advertises no selector');

	const reasoner = catalog.mapCatalogEntry({
		id: 'z-ai/glm-5.3-flash',
		name: 'GLM 5.3 Flash',
		context_length: 200000,
		supported_parameters: ['tools', 'reasoning_effort'],
		architecture: { input_modalities: ['text'] },
	});
	assert.strictEqual(reasoner.reasoningEffort, true, 'reasoning_effort in the catalog enables the selector');
	assert.strictEqual(models.supportsReasoningEffort({ id: 'z-ai/glm-5.3-flash', reasoningEffort: false }, reasoner), true,
		'the catalog capabilities fill in for a model saved before the flag existed');

	const items = models.catalogQuickPickItems([mapped]);
	assert.strictEqual(items[0].label, 'qwen/qwen4-max');
	assert.ok(items[0].description.includes('1.0M ctx'));
	assert.ok(items[0].description.includes('tools'));

	// Removing every configured model empties the picker; no defaults come back.
	store.writeModels([]);
	infos = await provider.provideLanguageModelChatInformation({ silent: false }, token);
	assert.deepStrictEqual(infos, []);

	console.log('models.cjs: OK');
})().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
