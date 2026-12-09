'use strict';

/**
 * AllTokens Copilot Provider
 *
 * Registers a language model chat provider (vendor `alltokens`) that talks to an
 * OpenAI-compatible Chat Completions endpoint. Models are added explicitly from
 * the AllTokens catalog, so the picker only contains what the user configured.
 *
 * API key resolution order:
 *   1. ALLTOKENS_API_KEY in the extension host environment;
 *   2. ALLTOKENS_API_KEY in the Windows user environment (HKCU\Environment),
 *      so a running VS Code does not need a restart after `setx`;
 *   3. VS Code SecretStorage, written by "AllTokens: Set API Key";
 *   4. the `alltokens.apiKey` setting (fallback for automation).
 */

const vscode = require('vscode');
const { execFileSync } = require('child_process');

const VENDOR = 'alltokens';
const SECTION = 'alltokens';
const SECRET_KEY = 'alltokens.apiKey';
const DEFAULT_BASE_URL = 'https://api.alltokens.ru/api/v1';
const USAGE_MIME = 'usage';
const DEFAULT_MAX_OUTPUT = 32000;
const CATALOG_TIMEOUT_MS = 30000;

const MESSAGES = {
	en: {
		keyMissing: 'AllTokens API key is not configured. Run "AllTokens: Set API Key" or set ALLTOKENS_API_KEY.',
		keyRequiredDetail: 'API key required',
		keyWarning: 'API key is not configured. Run "AllTokens: Set API Key" or set ALLTOKENS_API_KEY.',
		keyPromptTitle: 'AllTokens: Set API Key',
		keyPrompt: 'Paste the AllTokens API key. It is stored in VS Code SecretStorage.',
		keyPromptEmpty: 'API key must not be empty',
		keySaved: 'AllTokens: API key saved.',
		keyRemoved: 'AllTokens: API key removed from SecretStorage. Environment variable, if set, is still used.',
		addTitle: 'AllTokens: Add Model',
		addPlaceholder: 'Search models by id, name, or capability (tools, vision)',
		addNoKey: 'AllTokens: API key is not configured. Run "AllTokens: Set API Key" first.',
		catalogFailed: 'AllTokens: cannot load the model catalog — {0}',
		catalogEmpty: 'AllTokens: the catalog returned no models.',
		modelAlready: 'AllTokens: model {0} is already configured.',
		modelAdded: 'AllTokens: model {0} added.',
		removeTitle: 'AllTokens: Remove Model',
		removePlaceholder: 'Select one or more models to remove',
		noModels: 'AllTokens: no models are configured. Add one with "AllTokens: Add Model".',
		removedCount: 'AllTokens: removed {0} model(s).',
		refreshDone: 'AllTokens: model list refreshed.',
		testNoKey: 'AllTokens: API key is not configured.',
		testHttp: 'AllTokens: HTTP {0} — {1}',
		testOk: 'AllTokens: OK, {0} models available via {1}.',
		testFailed: 'AllTokens: connection failed — {0}',
		ctx: 'ctx',
		tools: 'tools',
		noTools: 'no tools',
		vision: 'vision',
		text: 'text',
		tipContext: 'Context',
		tipOutput: 'Output',
		tipTools: 'Tools',
		tipVision: 'Vision',
		tipEndpoint: 'Endpoint',
		yes: 'yes',
		no: 'no',
		pricingTitle: 'Catalog price (per 1M tokens)',
		inputLabel: 'Input',
		outputLabel: 'Output',
		priceUnit: '₽/1M',
	},
	ru: {
		keyMissing: 'API-ключ AllTokens не настроен. Выполните «AllTokens: Задать API-ключ» или задайте ALLTOKENS_API_KEY.',
		keyRequiredDetail: 'Нужен API-ключ',
		keyWarning: 'API-ключ не настроен. Выполните «AllTokens: Задать API-ключ» или задайте ALLTOKENS_API_KEY.',
		keyPromptTitle: 'AllTokens: Задать API-ключ',
		keyPrompt: 'Вставьте API-ключ AllTokens. Он будет сохранён в SecretStorage VS Code.',
		keyPromptEmpty: 'API-ключ не может быть пустым',
		keySaved: 'AllTokens: API-ключ сохранён.',
		keyRemoved: 'AllTokens: API-ключ удалён из SecretStorage. Переменная окружения, если задана, продолжит использоваться.',
		addTitle: 'AllTokens: Добавить модель',
		addPlaceholder: 'Поиск модели по id, названию или возможностям (tools, vision)',
		addNoKey: 'AllTokens: API-ключ не настроен. Сначала выполните «AllTokens: Задать API-ключ».',
		catalogFailed: 'AllTokens: не удалось загрузить каталог моделей — {0}',
		catalogEmpty: 'AllTokens: каталог не вернул ни одной модели.',
		modelAlready: 'AllTokens: модель {0} уже добавлена.',
		modelAdded: 'AllTokens: модель {0} добавлена.',
		removeTitle: 'AllTokens: Удалить модель',
		removePlaceholder: 'Выберите одну или несколько моделей для удаления',
		noModels: 'AllTokens: модели не настроены. Добавьте их командой «AllTokens: Добавить модель».',
		removedCount: 'AllTokens: удалено моделей: {0}.',
		refreshDone: 'AllTokens: список моделей обновлён.',
		testNoKey: 'AllTokens: API-ключ не настроен.',
		testHttp: 'AllTokens: HTTP {0} — {1}',
		testOk: 'AllTokens: OK, доступно моделей: {0} ({1}).',
		testFailed: 'AllTokens: не удалось подключиться — {0}',
		ctx: 'контекст',
		tools: 'инструменты',
		noTools: 'без инструментов',
		vision: 'изображения',
		text: 'текст',
		tipContext: 'Контекст',
		tipOutput: 'Выход',
		tipTools: 'Инструменты',
		tipVision: 'Изображения',
		tipEndpoint: 'Эндпоинт',
		yes: 'да',
		no: 'нет',
		pricingTitle: 'Цена по каталогу (за 1M токенов)',
		inputLabel: 'Вход',
		outputLabel: 'Выход',
		priceUnit: '₽/1M',
	},
};

function currentLocale() {
	const language = vscode.env && typeof vscode.env.language === 'string'
		? vscode.env.language.toLowerCase()
		: 'en';
	return language.startsWith('ru') ? 'ru' : 'en';
}

function t(key, ...args) {
	const table = MESSAGES[currentLocale()] || MESSAGES.en;
	const template = table[key] !== undefined ? table[key] : (MESSAGES.en[key] !== undefined ? MESSAGES.en[key] : key);
	return String(template).replace(/\{(\d+)\}/g, (match, index) => (
		args[Number(index)] !== undefined ? String(args[Number(index)]) : match
	));
}

let output;

function log(message) {
	const line = `[${new Date().toISOString()}] ${message}`;
	if (output) {
		output.appendLine(line);
	}
}

function getOutput() {
	if (!output) {
		output = vscode.window.createOutputChannel('AllTokens');
	}
	return output;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

function getConfiguration() {
	return vscode.workspace.getConfiguration(SECTION);
}

function getBaseUrl() {
	const value = String(getConfiguration().get('baseUrl') || DEFAULT_BASE_URL).trim();
	return value.replace(/\/+$/u, '');
}

function getTimeoutMs() {
	const value = Number(getConfiguration().get('requestTimeoutMs'));
	return value > 0 ? value : 180000;
}

/** Raw configured models (possibly empty). */
function getConfiguredModels() {
	const value = getConfiguration().get('models');
	return Array.isArray(value) ? value : [];
}

async function updateConfiguredModels(models) {
	await getConfiguration().update('models', models, vscode.ConfigurationTarget.Global);
}

function normalizeModel(raw) {
	if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) {
		return undefined;
	}
	const id = raw.id.trim();
	const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
	const maxOutputTokens = Number(raw.maxOutputTokens) > 0 ? Number(raw.maxOutputTokens) : DEFAULT_MAX_OUTPUT;
	const contextWindow = Number(raw.contextWindow) > 0 ? Number(raw.contextWindow) : undefined;
	let maxInputTokens = Number(raw.maxInputTokens) > 0 ? Number(raw.maxInputTokens) : undefined;
	if (!maxInputTokens) {
		maxInputTokens = Math.max(1024, (contextWindow || 128000) - maxOutputTokens);
	}
	return {
		id,
		name,
		maxInputTokens,
		maxOutputTokens,
		toolCalling: raw.toolCalling !== false,
		vision: raw.vision === true,
		description: typeof raw.description === 'string' ? raw.description.trim() : undefined,
		inputPrice: Number(raw.inputPrice) > 0 ? Number(raw.inputPrice) : undefined,
		outputPrice: Number(raw.outputPrice) > 0 ? Number(raw.outputPrice) : undefined,
	};
}

/** Cached catalog metadata, used to enrich the model picker without extra requests. */
let catalogCache = { at: 0, entries: new Map() };

async function ensureCatalogMetadata(context, force = false) {
	if (!force && Date.now() - catalogCache.at < 5 * 60 * 1000) {
		return false;
	}
	const apiKey = await resolveApiKey(context);
	if (!apiKey) {
		return false;
	}
	try {
		const catalog = await fetchCatalog(getBaseUrl(), apiKey);
		catalogCache = { at: Date.now(), entries: new Map(catalog.map(entry => [entry.id, entry])) };
		return true;
	} catch (error) {
		log(`Catalog metadata refresh failed: ${error && error.message}`);
		return false;
	}
}

function truncateText(text, max) {
	const value = String(text || '').replace(/\s+/g, ' ').trim();
	return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function makeTooltip(text) {
	return typeof vscode.MarkdownString === 'function' ? new vscode.MarkdownString(text) : text;
}

/** Configured models, normalized and de-duplicated by id. */
function getModels() {
	const seen = new Set();
	const models = [];
	for (const raw of getConfiguredModels()) {
		const model = normalizeModel(raw);
		if (!model || seen.has(model.id)) {
			continue;
		}
		seen.add(model.id);
		models.push(model);
	}
	return models;
}

// ---------------------------------------------------------------------------
// API key resolution
// ---------------------------------------------------------------------------

let cachedKey = { value: undefined, at: 0 };
let registryLookupFailureLogged = false;

function invalidateKeyCache() {
	cachedKey = { value: undefined, at: 0 };
}

function readWindowsUserEnv(name) {
	if (process.platform !== 'win32') {
		return undefined;
	}
	try {
		const out = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', name], {
			encoding: 'utf8',
			windowsHide: true,
			timeout: 3000,
		});
		const match = out.match(/REG_(?:SZ|EXPAND_SZ)\s+(.+?)\s*$/m);
		return match ? match[1].trim() : undefined;
	} catch (error) {
		if (!registryLookupFailureLogged) {
			registryLookupFailureLogged = true;
			log(`HKCU\\Environment lookup failed (${error && error.message}); falling back to SecretStorage/settings`);
		}
		return undefined;
	}
}

async function resolveApiKey(context, force = false) {
	const now = Date.now();
	if (!force && cachedKey.value !== undefined && now - cachedKey.at < 5000) {
		return cachedKey.value;
	}
	let value;
	const fromEnv = process.env.ALLTOKENS_API_KEY;
	if (fromEnv && fromEnv.trim()) {
		value = fromEnv.trim();
	}
	if (!value) {
		value = readWindowsUserEnv('ALLTOKENS_API_KEY');
	}
	if (!value && context && context.secrets) {
		try {
			value = (await context.secrets.get(SECRET_KEY)) || undefined;
		} catch (error) {
			log(`SecretStorage read failed: ${error && error.message}`);
		}
	}
	if (!value) {
		const fallback = getConfiguration().get('apiKey');
		if (typeof fallback === 'string' && fallback.trim()) {
			value = fallback.trim();
		}
	}
	cachedKey = { value, at: now };
	return value;
}

// ---------------------------------------------------------------------------
// AllTokens catalog
// ---------------------------------------------------------------------------

function mapCatalogEntry(entry) {
	if (!entry || typeof entry.id !== 'string' || !entry.id.trim()) {
		return undefined;
	}
	const id = entry.id.trim();
	const contextWindow = Number(entry.context_length) > 0 ? Number(entry.context_length) : 128000;
	const providerMaxOut = entry.top_provider && Number(entry.top_provider.max_completion_tokens);
	const maxOutputTokens = providerMaxOut > 0
		? Math.min(providerMaxOut, Math.max(1024, contextWindow - 1024))
		: Math.min(DEFAULT_MAX_OUTPUT, Math.max(1024, contextWindow - 1024));
	const parameters = Array.isArray(entry.supported_parameters) ? entry.supported_parameters : [];
	const modalities = (entry.architecture && Array.isArray(entry.architecture.input_modalities))
		? entry.architecture.input_modalities
		: [];
	return {
		id,
		name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : id,
		contextWindow,
		maxOutputTokens,
		toolCalling: parameters.includes('tools'),
		vision: modalities.includes('image'),
		modalities,
		description: typeof entry.description === 'string' ? entry.description.trim() : '',
		pricing: entry.pricing && typeof entry.pricing === 'object'
			? {
				prompt: Number(entry.pricing.prompt) || 0,
				completion: Number(entry.pricing.completion) || 0,
			}
			: undefined,
	};
}

async function fetchCatalog(baseUrl, apiKey) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), CATALOG_TIMEOUT_MS);
	try {
		const response = await fetch(`${baseUrl}/models`, {
			headers: { Authorization: `Bearer ${apiKey}` },
			signal: controller.signal,
		});
		const text = await response.text();
		if (!response.ok) {
			throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
		}
		const payload = JSON.parse(text);
		const data = Array.isArray(payload.data) ? payload.data : [];
		return data.map(mapCatalogEntry).filter(Boolean);
	} finally {
		clearTimeout(timer);
	}
}

// ---------------------------------------------------------------------------
// Model metadata
// ---------------------------------------------------------------------------

function toChatInfo(model, hasKey) {
	const warning = hasKey ? undefined : t('keyWarning');
	const meta = catalogCache.entries.get(model.id);
	const rawDescription = String(model.description || (meta && meta.description) || '').trim();
	// The AllTokens catalog describes models in Russian; show it only for the RU UI.
	const description = currentLocale() === 'ru' ? rawDescription : '';
	const contextWindow = model.maxInputTokens + model.maxOutputTokens;

	const detailText = warning
		? t('keyRequiredDetail')
		: (description
			? truncateText(description, 120)
			: `${formatTokens(contextWindow)} ${t('ctx')} · ${model.toolCalling ? t('tools') : t('noTools')}`);

	let tooltip;
	if (warning) {
		tooltip = warning;
	} else {
		const lines = [`**${model.name}** — \`${model.id}\``];
		if (description) {
			lines.push('', truncateText(description, 400));
		}
		lines.push(
			'',
			`${t('tipContext')}: ${formatTokens(contextWindow)} · ${t('tipOutput')}: ${formatTokens(model.maxOutputTokens)}`,
			`${t('tipTools')}: ${model.toolCalling ? t('yes') : t('no')} · ${t('tipVision')}: ${model.vision ? t('yes') : t('no')}`,
			`${t('tipEndpoint')}: ${getBaseUrl()}`,
		);
		tooltip = makeTooltip(lines.join('\n'));
	}

	const promptPrice = Number(model.inputPrice ?? (meta && meta.pricing && meta.pricing.prompt));
	const completionPrice = Number(model.outputPrice ?? (meta && meta.pricing && meta.pricing.completion));

	const info = {
		id: model.id,
		name: model.name,
		family: 'alltokens',
		version: '1.0.0',
		detail: detailText,
		tooltip,
		statusIcon: warning ? new vscode.ThemeIcon('warning') : undefined,
		maxInputTokens: model.maxInputTokens,
		maxOutputTokens: model.maxOutputTokens,
		isBYOK: true,
		isUserSelectable: true,
		capabilities: {
			toolCalling: model.toolCalling,
			imageInput: model.vision,
		},
	};

	if (!warning && (promptPrice > 0 || completionPrice > 0)) {
		info.infoText = {
			pricing: [
				t('pricingTitle'),
				'',
				'```bash',
				`${t('inputLabel')}: ${promptPrice} ${t('priceUnit')}`,
				`${t('outputLabel')}: ${completionPrice} ${t('priceUnit')}`,
				'```',
			].join('\n'),
		};
	}

	return info;
}

// ---------------------------------------------------------------------------
// Message conversion: vscode.LanguageModelChatRequestMessage -> OpenAI messages
// ---------------------------------------------------------------------------

function isTextPart(part) {
	return part && (part instanceof vscode.LanguageModelTextPart || typeof part.value === 'string');
}

function isToolCallPart(part) {
	return part && (part instanceof vscode.LanguageModelToolCallPart
		|| (typeof part.callId === 'string' && typeof part.name === 'string' && part.input !== undefined));
}

function isToolResultPart(part) {
	return part && (part instanceof vscode.LanguageModelToolResultPart
		|| (typeof part.callId === 'string' && Array.isArray(part.content)));
}

function isImagePart(part) {
	if (!part) {
		return false;
	}
	if (typeof part.mimeType !== 'string' || !part.mimeType.startsWith('image/')) {
		return false;
	}
	return part instanceof vscode.LanguageModelDataPart || part.data !== undefined;
}

function toBase64(data) {
	if (typeof data === 'string') {
		return data;
	}
	return Buffer.from(data).toString('base64');
}

function roleName(role) {
	const roles = vscode.LanguageModelChatMessageRole;
	if (roles) {
		if (role === roles.Assistant || role === 2) {
			return 'assistant';
		}
		if (role === roles.User || role === 1) {
			return 'user';
		}
	}
	if (role === 3) {
		return 'system';
	}
	return 'user';
}

function toolResultText(part) {
	const chunks = [];
	for (const item of part.content || []) {
		if (isTextPart(item)) {
			chunks.push(item.value);
		} else if (item && typeof item.value === 'string') {
			chunks.push(item.value);
		} else if (item && item.data !== undefined) {
			chunks.push('[binary tool result omitted]');
		}
	}
	return chunks.join('');
}

function convertMessages(messages) {
	const result = [];
	for (const message of messages || []) {
		const role = roleName(message.role);
		const text = [];
		const images = [];
		const toolCalls = [];
		const toolResults = [];

		for (const part of message.content || []) {
			if (isToolCallPart(part)) {
				toolCalls.push({
					id: part.callId,
					type: 'function',
					function: { name: part.name, arguments: safeStringify(part.input) },
				});
			} else if (isToolResultPart(part)) {
				toolResults.push(part);
			} else if (isImagePart(part)) {
				images.push({
					type: 'image_url',
					image_url: { url: `data:${part.mimeType};base64,${toBase64(part.data)}` },
				});
			} else if (isTextPart(part)) {
				text.push(part.value);
			}
		}

		const textValue = text.join('');

		if (role === 'assistant') {
			if (textValue || toolCalls.length > 0) {
				const msg = { role: 'assistant', content: textValue };
				if (toolCalls.length > 0) {
					msg.tool_calls = toolCalls;
				}
				result.push(msg);
			}
		} else if (role === 'system') {
			if (textValue) {
				result.push({ role: 'system', content: textValue });
			}
		} else if (images.length > 0) {
			const content = [];
			if (textValue) {
				content.push({ type: 'text', text: textValue });
			}
			content.push(...images);
			result.push({ role: 'user', content });
		} else if (textValue) {
			result.push({ role: 'user', content: textValue });
		}

		for (const part of toolResults) {
			result.push({ role: 'tool', tool_call_id: part.callId, content: toolResultText(part) });
		}
	}
	return result;
}

function convertTools(tools) {
	if (!Array.isArray(tools) || tools.length === 0) {
		return undefined;
	}
	return tools.map(tool => ({
		type: 'function',
		function: {
			name: tool.name,
			description: tool.description || '',
			parameters: tool.inputSchema || { type: 'object', properties: {} },
		},
	}));
}

function safeStringify(value) {
	try {
		return JSON.stringify(value ?? {});
	} catch {
		return '{}';
	}
}

// ---------------------------------------------------------------------------
// Streaming
// ---------------------------------------------------------------------------

function reportThinking(progress, text, runId) {
	if (!text) {
		return;
	}
	const ThinkingPart = vscode.LanguageModelThinkingPart;
	if (typeof ThinkingPart === 'function') {
		try {
			progress.report(new ThinkingPart(text, runId));
		} catch {
			/* thinking parts unavailable: ignore */
		}
	}
}

function reportUsage(progress, usage) {
	if (!usage) {
		return;
	}
	const DataPart = vscode.LanguageModelDataPart;
	if (typeof DataPart !== 'function') {
		return;
	}
	try {
		const payload = {
			prompt_tokens: usage.prompt_tokens ?? 0,
			completion_tokens: usage.completion_tokens ?? 0,
			total_tokens: usage.total_tokens ?? (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0),
			prompt_tokens_details: {
				cached_tokens: (usage.prompt_tokens_details && usage.prompt_tokens_details.cached_tokens) || 0,
			},
		};
		progress.report(new DataPart(new TextEncoder().encode(JSON.stringify(payload)), USAGE_MIME));
	} catch {
		/* usage reporting is best effort */
	}
}

async function readErrorBody(response) {
	try {
		const text = await response.text();
		return text.slice(0, 500);
	} catch {
		return '';
	}
}

async function streamChatCompletion({ baseUrl, apiKey, model, messages, tools, timeoutMs, progress, token, modelOptions }) {
	const body = {
		model: model.id,
		messages,
		stream: true,
		stream_options: { include_usage: true },
		max_tokens: model.maxOutputTokens,
	};
	const convertedTools = convertTools(tools);
	if (convertedTools) {
		body.tools = convertedTools;
		body.tool_choice = 'auto';
	}
	if (modelOptions && typeof modelOptions === 'object') {
		if (typeof modelOptions.temperature === 'number') {
			body.temperature = modelOptions.temperature;
		}
		if (typeof modelOptions.top_p === 'number') {
			body.top_p = modelOptions.top_p;
		}
	}

	const controller = new AbortController();
	const cancel = token && token.onCancellationRequested
		? token.onCancellationRequested(() => controller.abort())
		: undefined;
	const timer = setTimeout(() => controller.abort(), timeoutMs);

	const url = `${baseUrl}/chat/completions`;
	log(`POST ${url} model=${model.id} messages=${messages.length} tools=${convertedTools ? convertedTools.length : 0}`);

	let response;
	try {
		response = await fetch(url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${apiKey}`,
			},
			body: JSON.stringify(body),
			signal: controller.signal,
		});
	} catch (error) {
		clearTimeout(timer);
		if (cancel) {
			cancel.dispose();
		}
		if (controller.signal.aborted && token && token.isCancellationRequested) {
			throw new vscode.CancellationError();
		}
		throw new Error(`AllTokens request failed: ${error && error.message ? error.message : error}`);
	}

	if (!response.ok) {
		const details = await readErrorBody(response);
		clearTimeout(timer);
		if (cancel) {
			cancel.dispose();
		}
		log(`HTTP ${response.status}: ${details}`);
		throw new Error(`AllTokens HTTP ${response.status}: ${details || response.statusText}`);
	}

	const contentType = response.headers.get('content-type') || '';
	const toolCallAccumulator = new Map();
	let thinkingRun = undefined;
	let sawUsage = false;

	const emitToolCalls = () => {
		for (const entry of toolCallAccumulator.values()) {
			let input = {};
			try {
				input = entry.arguments ? JSON.parse(entry.arguments) : {};
			} catch {
				input = {};
			}
			progress.report(new vscode.LanguageModelToolCallPart(entry.id, entry.name, input));
		}
		toolCallAccumulator.clear();
	};

	const handleChunk = chunk => {
		if (!chunk || typeof chunk !== 'object') {
			return;
		}
		if (chunk.usage) {
			sawUsage = true;
			reportUsage(progress, chunk.usage);
		}
		const choice = Array.isArray(chunk.choices) ? chunk.choices[0] : undefined;
		if (!choice) {
			return;
		}
		const delta = choice.delta || {};
		const reasoning = typeof delta.reasoning_content === 'string'
			? delta.reasoning_content
			: (typeof delta.reasoning === 'string' ? delta.reasoning : undefined);
		if (reasoning) {
			if (!thinkingRun) {
				thinkingRun = `alltokens-${Date.now()}-${Math.random().toString(16).slice(2)}`;
			}
			reportThinking(progress, reasoning, thinkingRun);
		}
		if (typeof delta.content === 'string' && delta.content.length > 0) {
			thinkingRun = undefined;
			progress.report(new vscode.LanguageModelTextPart(delta.content));
		}
		if (Array.isArray(delta.tool_calls)) {
			thinkingRun = undefined;
			for (const call of delta.tool_calls) {
				const index = typeof call.index === 'number' ? call.index : 0;
				const existing = toolCallAccumulator.get(index) || { id: '', name: '', arguments: '' };
				if (call.id) {
					existing.id = call.id;
				}
				if (call.function && call.function.name) {
					existing.name = call.function.name;
				}
				if (call.function && typeof call.function.arguments === 'string') {
					existing.arguments += call.function.arguments;
				}
				toolCallAccumulator.set(index, existing);
			}
		}
	};

	try {
		if (contentType.includes('application/json')) {
			const payload = await response.json();
			handleChunk(payload);
			emitToolCalls();
			return;
		}

		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';
		for (;;) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			buffer += decoder.decode(value, { stream: true });
			let newlineIndex;
			while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
				const line = buffer.slice(0, newlineIndex).trim();
				buffer = buffer.slice(newlineIndex + 1);
				if (!line || line.startsWith(':') || line.startsWith('event:')) {
					continue;
				}
				if (!line.startsWith('data:')) {
					continue;
				}
				const payloadText = line.slice(5).trim();
				if (!payloadText || payloadText === '[DONE]') {
					continue;
				}
				try {
					handleChunk(JSON.parse(payloadText));
				} catch (error) {
					log(`Skipped malformed SSE chunk: ${error && error.message}`);
				}
			}
		}
		emitToolCalls();
		if (!sawUsage) {
			log('No usage chunk received; token usage left to VS Code estimation');
		}
	} catch (error) {
		if (controller.signal.aborted && token && token.isCancellationRequested) {
			throw new vscode.CancellationError();
		}
		throw error;
	} finally {
		clearTimeout(timer);
		if (cancel) {
			cancel.dispose();
		}
	}
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

class AllTokensProvider {
	constructor(context) {
		this.context = context;
		this.onDidChangeEmitter = new vscode.EventEmitter();
		this.onDidChangeLanguageModelChatInformation = this.onDidChangeEmitter.event;
	}

	refresh() {
		invalidateKeyCache();
		this.onDidChangeEmitter.fire();
	}

	async provideLanguageModelChatInformation(_options, _token) {
		const apiKey = await resolveApiKey(this.context);
		return getModels().map(model => toChatInfo(model, Boolean(apiKey)));
	}

	async provideLanguageModelChatResponse(modelInfo, messages, options, progress, token) {
		const apiKey = await resolveApiKey(this.context);
		if (!apiKey) {
			throw new Error(t('keyMissing'));
		}
		const model = getModels().find(item => item.id === modelInfo.id)
			|| normalizeModel({
				id: modelInfo.id,
				name: modelInfo.name || modelInfo.id,
				maxInputTokens: modelInfo.maxInputTokens,
				maxOutputTokens: modelInfo.maxOutputTokens,
			});
		await streamChatCompletion({
			baseUrl: getBaseUrl(),
			apiKey,
			model,
			messages: convertMessages(messages),
			tools: options && options.tools,
			timeoutMs: getTimeoutMs(),
			progress,
			token,
			modelOptions: options && options.modelOptions,
		});
	}

	async provideTokenCount(_modelInfo, text, _token) {
		const value = typeof text === 'string'
			? text
			: Array.isArray(text)
				? text.map(part => (part && typeof part.value === 'string' ? part.value : '')).join('')
				: '';
		return Math.max(1, Math.ceil(value.length / 4));
	}

	async dispose() {
		this.onDidChangeEmitter.dispose();
	}
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

async function setApiKey(context, provider) {
	const value = await vscode.window.showInputBox({
		title: t('keyPromptTitle'),
		prompt: t('keyPrompt'),
		password: true,
		ignoreFocusOut: true,
		validateInput: v => (v && v.trim() ? undefined : t('keyPromptEmpty')),
	});
	if (!value) {
		return;
	}
	await context.secrets.store(SECRET_KEY, value.trim());
	provider.refresh();
	vscode.window.showInformationMessage(t('keySaved'));
}

async function clearApiKey(context, provider) {
	await context.secrets.delete(SECRET_KEY);
	provider.refresh();
	vscode.window.showInformationMessage(t('keyRemoved'));
}

function addModelToList(list, model) {
	if (!model || !model.id) {
		return list;
	}
	if (list.some(item => item.id === model.id)) {
		return list;
	}
	return [...list, model];
}

function removeModelsFromList(list, ids) {
	const drop = new Set(ids);
	return list.filter(item => !drop.has(item.id));
}

function catalogQuickPickItems(catalog) {
	return catalog
		.slice()
		.sort((a, b) => a.id.localeCompare(b.id))
		.map(entry => ({
			label: entry.id,
			description: [
				`${formatTokens(entry.contextWindow)} ${t('ctx')}`,
				entry.toolCalling ? t('tools') : t('noTools'),
				entry.vision ? t('vision') : t('text'),
			].join(' · '),
			detail: entry.name,
			entry,
		}));
}

function formatTokens(value) {
	if (value >= 1000000) {
		return `${(value / 1000000).toFixed(1)}M`;
	}
	if (value >= 1000) {
		return `${Math.round(value / 1000)}k`;
	}
	return String(value);
}

async function addModel(context, provider) {
	const apiKey = await resolveApiKey(context, true);
	if (!apiKey) {
		vscode.window.showErrorMessage(t('addNoKey'));
		return;
	}
	const baseUrl = getBaseUrl();

	let catalog;
	try {
		catalog = await fetchCatalog(baseUrl, apiKey);
		catalogCache = { at: Date.now(), entries: new Map(catalog.map(item => [item.id, item])) };
	} catch (error) {
		log(`Catalog request failed: ${error && error.message}`);
		vscode.window.showErrorMessage(t('catalogFailed', error && error.message));
		return;
	}

	if (catalog.length === 0) {
		vscode.window.showWarningMessage(t('catalogEmpty'));
		return;
	}

	const picked = await vscode.window.showQuickPick(catalogQuickPickItems(catalog), {
		title: t('addTitle'),
		placeHolder: t('addPlaceholder'),
		matchOnDescription: true,
		matchOnDetail: true,
	});
	if (!picked) {
		return;
	}

	const entry = picked.entry;
	const current = getConfiguredModels();
	if (current.some(item => item && item.id === entry.id)) {
		vscode.window.showInformationMessage(t('modelAlready', entry.id));
		return;
	}
	const stored = {
		id: entry.id,
		name: entry.name,
		contextWindow: entry.contextWindow,
		maxOutputTokens: entry.maxOutputTokens,
		toolCalling: entry.toolCalling,
		vision: entry.vision,
		description: entry.description || undefined,
		inputPrice: entry.pricing && entry.pricing.prompt > 0 ? entry.pricing.prompt : undefined,
		outputPrice: entry.pricing && entry.pricing.completion > 0 ? entry.pricing.completion : undefined,
	};
	await updateConfiguredModels(addModelToList(current, stored));
	provider.refresh();
	vscode.window.showInformationMessage(t('modelAdded', entry.id));
}

async function removeModel(provider) {
	const models = getConfiguredModels().filter(item => item && typeof item.id === 'string');
	if (models.length === 0) {
		vscode.window.showInformationMessage(t('noModels'));
		return;
	}
	const picks = await vscode.window.showQuickPick(
		models.map(model => ({ label: model.id, description: model.name || '' })),
		{
			title: t('removeTitle'),
			placeHolder: t('removePlaceholder'),
			canPickMany: true,
		},
	);
	if (!picks || picks.length === 0) {
		return;
	}
	const remaining = removeModelsFromList(models, picks.map(pick => pick.label));
	await updateConfiguredModels(remaining);
	provider.refresh();
	vscode.window.showInformationMessage(t('removedCount', picks.length));
}

async function testConnection(context) {
	const apiKey = await resolveApiKey(context, true);
	if (!apiKey) {
		vscode.window.showErrorMessage(t('testNoKey'));
		return;
	}
	const baseUrl = getBaseUrl();
	log(`GET ${baseUrl}/models`);
	try {
		const response = await fetch(`${baseUrl}/models`, { headers: { Authorization: `Bearer ${apiKey}` } });
		const text = await response.text();
		if (!response.ok) {
			log(`HTTP ${response.status}: ${text.slice(0, 500)}`);
			vscode.window.showErrorMessage(t('testHttp', response.status, text.slice(0, 200)));
			return;
		}
		const payload = JSON.parse(text);
		const count = Array.isArray(payload.data) ? payload.data.length : 0;
		vscode.window.showInformationMessage(t('testOk', count, baseUrl));
	} catch (error) {
		log(`Connection test failed: ${error && error.message}`);
		vscode.window.showErrorMessage(t('testFailed', error && error.message));
	}
}

function openGuide() {
	return vscode.commands.executeCommand(
		'workbench.action.openWalkthrough',
		'local.alltokens-copilot-provider#alltokens.gettingStarted',
		false,
	);
}

// ---------------------------------------------------------------------------
// Activation
// ---------------------------------------------------------------------------

function activate(context) {
	getOutput();
	log('AllTokens provider activating');

	const provider = new AllTokensProvider(context);

	context.subscriptions.push(
		vscode.commands.registerCommand('alltokens.setApiKey', () => setApiKey(context, provider)),
		vscode.commands.registerCommand('alltokens.clearApiKey', () => clearApiKey(context, provider)),
		vscode.commands.registerCommand('alltokens.addModel', () => addModel(context, provider)),
		vscode.commands.registerCommand('alltokens.removeModel', () => removeModel(provider)),
		vscode.commands.registerCommand('alltokens.refreshModels', async () => {
			await ensureCatalogMetadata(context, true);
			provider.refresh();
			vscode.window.showInformationMessage(t('refreshDone'));
		}),
		vscode.commands.registerCommand('alltokens.testConnection', () => testConnection(context)),
		vscode.commands.registerCommand('alltokens.showLogs', () => getOutput().show()),
		vscode.commands.registerCommand('alltokens.openGuide', openGuide),
		vscode.lm.registerLanguageModelChatProvider(VENDOR, provider),
		provider,
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(SECTION)) {
				provider.refresh();
			}
		}),
	);

	provider.refresh();

	void ensureCatalogMetadata(context).then(updated => {
		if (updated) {
			provider.refresh();
		}
	});

	Promise.resolve(vscode.extensions.getExtension('github.copilot-chat')?.activate())
		.then(() => provider.refresh())
		.catch(error => log(`Copilot Chat activation failed: ${error && error.message}`));

	log('AllTokens provider activated');
}

function deactivate() {
	log('AllTokens provider deactivated');
}

module.exports = {
	activate,
	deactivate,
	__test: {
		normalizeModel,
		addModelToList,
		removeModelsFromList,
		mapCatalogEntry,
		catalogQuickPickItems,
		convertMessages,
		convertTools,
	},
};
