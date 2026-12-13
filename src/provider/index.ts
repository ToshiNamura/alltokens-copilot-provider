import vscode from 'vscode';
import { AuthManager } from '../auth';
import { CatalogMetadataCache } from '../catalog';
import { buildRequestHeaders } from '../client/headers';
import { AllTokensClient } from '../client/core';
import { fetchCatalog } from '../client/catalog';
import {
	getBaseUrl,
	getConfiguredModels,
	getRequestHeaders,
	getRoutingMetadata,
	getSubagentToolsMode,
	getTimeoutMs,
	getUtilityObjective,
	updateConfiguredModels,
	updateRoutingObjective,
} from '../config';
import { DEFAULT_CHARS_PER_TOKEN } from '../consts';
import { errorMessage } from '../json';
import { t } from '../i18n';
import { logger } from '../logger';
import type { CatalogEntry, StoredModel } from '../types';
import { convertMessages, convertTools, findSubagentTools } from './convert';
import {
	addModelToList,
	buildModelIndex,
	catalogQuickPickItems,
	findModel,
	getConfiguredObjective,
	getConfiguredReasoningEffort,
	isRoutingModel,
	normalizeModel,
	removeModelsFromList,
	supportsReasoningEffort,
	toChatInfo,
	type ChatInfoContext,
	type ModelPickerChatInformation,
	type ResponseOptionsWithConfiguration,
} from './models';
import { streamChatResponse } from './stream';
import { ROUTING_OBJECTIVES } from '../routing';
import { classifyRequest, isUtilityRequest } from './requestKind';
import { countRequestChars, estimateMessageTokens, updateCharsPerToken } from './tokens';

export type { ModelPickerChatInformation } from './models';

type StoredModelWithId = StoredModel & { id: string };

let hiddenSubagentToolsLogged = false;

function logHiddenSubagentTools(names: readonly string[]): void {
	if (hiddenSubagentToolsLogged) {
		return;
	}
	hiddenSubagentToolsLogged = true;
	logger.info(
		`Subagent tools hidden from BYOK models (${names.join(', ')}): they need a GitHub-hosted model. Set alltokens.subagentTools to "allow" to forward them.`,
	);
}

function storedModelsWithId(): StoredModelWithId[] {
	return getConfiguredModels().filter((item): item is StoredModelWithId => typeof item.id === 'string');
}

const utilityKindsLogged = new Set<string>();

/**
 * Routes Copilot's own helper requests to the cheap end of the router.
 *
 * Titles, commit messages and the like need no reasoning, and the host sends them
 * with the same model the user picked, so they would otherwise burn the strong model
 * on formatting. Only routing models can act on it — a concrete model ignores
 * `metadata` — so the objective is left alone for those.
 */
function applyUtilityObjective(
	modelId: string,
	messages: readonly vscode.LanguageModelChatRequestMessage[],
	tools: readonly vscode.LanguageModelChatTool[] | undefined,
	metadata: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
	if (!isRoutingModel(modelId)) {
		return metadata;
	}
	const utilityObjective = getUtilityObjective();
	if (!utilityObjective) {
		return metadata;
	}
	const kind = classifyRequest({ messages, tools });
	if (!isUtilityRequest(kind)) {
		return metadata;
	}
	if (!utilityKindsLogged.has(kind)) {
		utilityKindsLogged.add(kind);
		logger.info(
			`Background request "${kind}" is routed with objective=${utilityObjective}; set alltokens.utilityRequests to "off" to keep the configured objective.`,
		);
	}
	return { ...(metadata ?? {}), objective: utilityObjective };
}

/**
 * AllTokens language model provider: publishes configured models to the Copilot
 * model picker and streams OpenAI-compatible chat completions.
 */
export class AllTokensProvider implements vscode.LanguageModelChatProvider {
	private readonly auth: AuthManager;
	private readonly catalogCache = new CatalogMetadataCache();
	private readonly onDidChangeEmitter = new vscode.EventEmitter<void>();
	private charsPerToken = DEFAULT_CHARS_PER_TOKEN;

	readonly onDidChangeLanguageModelChatInformation = this.onDidChangeEmitter.event;

	constructor(context: vscode.ExtensionContext) {
		this.auth = new AuthManager(context.secrets);
	}

	refresh(): void {
		this.auth.invalidate();
		this.onDidChangeEmitter.fire();
	}

	async provideLanguageModelChatInformation(
		_options: vscode.PrepareLanguageModelChatModelOptions,
		_token: vscode.CancellationToken,
	): Promise<ModelPickerChatInformation[]> {
		const apiKey = await this.auth.getApiKey();
		const hasApiKey = Boolean(apiKey);
		const baseUrl = getBaseUrl();
		const context: ChatInfoContext = { hasApiKey, baseUrl };
		const index = buildModelIndex();
		const infos = index.models.map(model => toChatInfo(model, {
			...context,
			meta: this.catalogCache.get(model.id),
		}));
		// Short aliases let agent definitions use `gpt-6-luna` instead of the
		// prefixed catalog id; without them the host answers "model is not supported".
		for (const alias of index.aliases) {
			infos.push(toChatInfo(alias.model, {
				...context,
				meta: this.catalogCache.get(alias.model.id),
			}, alias.id));
		}
		// Helps diagnose why a host does not render the per-model configuration panel.
		const withSchema = infos.filter(info => info.configurationSchema).length;
		logger.info(`Publishing ${infos.length} model(s), ${withSchema} with a configuration schema`);
		logger.debug(
			`Published entries: ${infos.map(info => `${info.id} | ${info.detail ?? ''}`).join(' ; ')}`,
		);
		return infos;
	}

	async provideLanguageModelChatResponse(
		modelInfo: vscode.LanguageModelChatInformation,
		messages: readonly vscode.LanguageModelChatRequestMessage[],
		options: vscode.ProvideLanguageModelChatResponseOptions,
		progress: vscode.Progress<vscode.LanguageModelResponsePart>,
		token: vscode.CancellationToken,
	): Promise<void> {
		const apiKey = await this.auth.getApiKey();
		if (!apiKey) {
			throw new Error(t('keyMissing'));
		}

		const model = findModel(buildModelIndex(), modelInfo.id)
			?? normalizeModel({
				id: modelInfo.id,
				name: modelInfo.name || modelInfo.id,
				maxInputTokens: modelInfo.maxInputTokens,
				contextWindow: modelInfo.maxInputTokens + modelInfo.maxOutputTokens,
			}, undefined, getRoutingMetadata());
		if (!model) {
			throw new Error(`AllTokens model ${modelInfo.id} is not configured.`);
		}

		const requestMessages = convertMessages(messages);
		const requestChars = countRequestChars(requestMessages);
		const modelOptions = (options.modelOptions ?? {}) as Record<string, unknown>;
		// The picker panel value overrides the configured metadata for this session only,
		// and only a routing model can act on an objective at all.
		const objective = isRoutingModel(model.id)
			? getConfiguredObjective(options as ResponseOptionsWithConfiguration)
			: undefined;
		const metadata = objective
			? { ...(model.metadata ?? {}), objective }
			: model.metadata;
		const utilityMetadata = applyUtilityObjective(model.id, messages, options.tools, metadata);
		const subagentTools = getSubagentToolsMode();
		if (subagentTools === 'hide') {
			const hidden = findSubagentTools(options.tools);
			if (hidden.length > 0) {
				logHiddenSubagentTools(hidden);
			}
		}
		const client = new AllTokensClient({
			baseUrl: getBaseUrl(),
			apiKey,
			headers: getRequestHeaders(),
			timeoutMs: getTimeoutMs(),
		});

		await streamChatResponse({
			client,
			request: {
				model: model.id,
				messages: requestMessages,
				maxTokens: model.requestMaxTokens,
				tools: convertTools(options.tools, subagentTools),
				temperature: typeof modelOptions.temperature === 'number' ? modelOptions.temperature : undefined,
				topP: typeof modelOptions.top_p === 'number' ? modelOptions.top_p : undefined,
				reasoningEffort: supportsReasoningEffort(model, this.catalogCache.get(model.id))
					? getConfiguredReasoningEffort(options as ResponseOptionsWithConfiguration)
					: undefined,
				metadata: utilityMetadata,
			},
			progress,
			token,
			onUsage: usage => {
				this.charsPerToken = updateCharsPerToken(this.charsPerToken, requestChars, usage.prompt_tokens);
			},
		});
	}

	async provideTokenCount(
		_modelInfo: vscode.LanguageModelChatInformation,
		text: string | vscode.LanguageModelChatRequestMessage,
		_token: vscode.CancellationToken,
	): Promise<number> {
		return estimateMessageTokens(text, this.charsPerToken);
	}

	// ---- Command handlers ----

	async configureApiKey(): Promise<void> {
		const saved = await this.auth.promptForApiKey();
		if (saved) {
			this.refresh();
		}
	}

	async clearApiKey(): Promise<void> {
		await this.auth.clearApiKey();
		this.refresh();
		vscode.window.showInformationMessage(t('keyRemoved'));
	}

	async addModel(): Promise<void> {
		const apiKey = await this.auth.getApiKey(true);
		if (!apiKey) {
			vscode.window.showErrorMessage(t('addNoKey'));
			return;
		}

		let catalog: CatalogEntry[];
		try {
			catalog = await fetchCatalog(getBaseUrl(), { apiKey, headers: getRequestHeaders() });
			this.catalogCache.replace(catalog);
		} catch (error) {
			logger.error('Catalog request failed', error);
			vscode.window.showErrorMessage(t('catalogFailed', errorMessage(error)));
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
		const current = storedModelsWithId();
		if (current.some(item => item.id === entry.id)) {
			vscode.window.showInformationMessage(t('modelAlready', entry.id));
			return;
		}

		const stored: StoredModelWithId = {
			id: entry.id,
			name: entry.name,
			contextWindow: entry.contextWindow,
			...(entry.maxOutputTokens ? { maxOutputTokens: entry.maxOutputTokens } : {}),
			toolCalling: entry.toolCalling,
			vision: entry.vision,
			...(entry.reasoningEffort ? { reasoningEffort: true } : {}),
			inputPrice: entry.pricing && entry.pricing.prompt > 0 ? entry.pricing.prompt : undefined,
			outputPrice: entry.pricing && entry.pricing.completion > 0 ? entry.pricing.completion : undefined,
		};
		await updateConfiguredModels(addModelToList(current, stored));
		this.refresh();
		vscode.window.showInformationMessage(t('modelAdded', entry.id));
	}

	async removeModel(): Promise<void> {
		const models = storedModelsWithId();
		if (models.length === 0) {
			vscode.window.showInformationMessage(t('noModels'));
			return;
		}

		const picks = await vscode.window.showQuickPick(
			models.map(model => ({
				label: model.id,
				description: typeof model.name === 'string' ? model.name : '',
			})),
			{
				title: t('removeTitle'),
				placeHolder: t('removePlaceholder'),
				canPickMany: true,
			},
		);
		if (!picks || picks.length === 0) {
			return;
		}

		await updateConfiguredModels(removeModelsFromList(models, picks.map(pick => pick.label)));
		this.refresh();
		vscode.window.showInformationMessage(t('removedCount', picks.length));
	}

	async refreshModels(): Promise<void> {
		await this.ensureCatalogMetadata(true);
		this.refresh();
		vscode.window.showInformationMessage(t('refreshDone'));
	}

	async testConnection(): Promise<void> {
		const apiKey = await this.auth.getApiKey(true);
		if (!apiKey) {
			vscode.window.showErrorMessage(t('testNoKey'));
			return;
		}

		const baseUrl = getBaseUrl();
		logger.info(`GET ${baseUrl}/models`);
		try {
			const response = await fetch(`${baseUrl}/models`, {
				headers: buildRequestHeaders(apiKey, getRequestHeaders()),
			});
			const text = await response.text();
			if (!response.ok) {
				logger.error(`HTTP ${response.status}: ${text.slice(0, 500)}`);
				vscode.window.showErrorMessage(t('testHttp', response.status, text.slice(0, 200)));
				return;
			}
			const payload = JSON.parse(text) as { data?: unknown };
			const count = Array.isArray(payload.data) ? payload.data.length : 0;
			vscode.window.showInformationMessage(t('testOk', count, baseUrl));
		} catch (error) {
			logger.error(`Connection test failed: ${errorMessage(error)}`);
			vscode.window.showErrorMessage(t('testFailed', errorMessage(error)));
		}
	}

	async setRoutingObjective(): Promise<void> {
		const current = getRoutingMetadata().objective;
		const choices = [
			{ label: t('objective.auto'), description: t('objective.auto.desc'), value: undefined as string | undefined },
			...ROUTING_OBJECTIVES.map(objective => ({
				label: t(`objective.${objective}`),
				description: t(`objective.${objective}.desc`),
				value: objective as string | undefined,
			})),
		];
		const picked = await vscode.window.showQuickPick(
			choices.map(choice => ({
				...choice,
				description: choice.value === current ? `${choice.description} ✓` : choice.description,
			})),
			{ title: t('objective.pickTitle'), placeHolder: t('objective.pickPlaceholder') },
		);
		if (!picked) {
			return;
		}
		await updateRoutingObjective(picked.value);
		this.refresh();
		vscode.window.showInformationMessage(t('objective.set', picked.label));
	}

	/** Refreshes catalog metadata used by the picker; returns whether it changed. */
	async ensureCatalogMetadata(force = false): Promise<boolean> {
		if (!force && this.catalogCache.isFresh()) {
			return false;
		}
		const apiKey = await this.auth.getApiKey();
		if (!apiKey) {
			return false;
		}
		try {
			const catalog = await fetchCatalog(getBaseUrl(), { apiKey, headers: getRequestHeaders() });
			this.catalogCache.replace(catalog);
			await this.persistReasoningCapability(catalog);
			return true;
		} catch (error) {
			logger.warn(`Catalog metadata refresh failed: ${errorMessage(error)}`);
			return false;
		}
	}

	/**
	 * Writes the `reasoning_effort` capability into models stored before it existed.
	 *
	 * The picker can fall back to the cached catalog, but the request handler needs the
	 * flag even on a cold cache, and a model the catalog does not advertise must keep
	 * the parameter out of its requests. Only a positive answer is stored, and only
	 * once per model.
	 */
	private async persistReasoningCapability(catalog: readonly CatalogEntry[]): Promise<void> {
		const supported = new Set(catalog.filter(entry => entry.reasoningEffort).map(entry => entry.id));
		if (supported.size === 0) {
			return;
		}
		const models = storedModelsWithId();
		let changed = false;
		const next = models.map(model => {
			if (model.reasoningEffort !== undefined || !supported.has(model.id)) {
				return model;
			}
			changed = true;
			return { ...model, reasoningEffort: true };
		});
		if (!changed) {
			return;
		}
		try {
			await updateConfiguredModels(next);
			logger.info(
				`Marked ${next.filter(model => model.reasoningEffort === true).length} model(s) as accepting reasoning_effort`,
			);
			this.refresh();
		} catch (error) {
			logger.warn(`Storing the reasoning capability failed: ${errorMessage(error)}`);
		}
	}

	dispose(): void {
		this.onDidChangeEmitter.dispose();
	}
}
