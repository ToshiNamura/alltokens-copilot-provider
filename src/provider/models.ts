import vscode from 'vscode';
import { getConfiguredModels, getExposeModelAliases, getMaxOutputTokens, getModelAliases, getRoutingMetadata } from '../config';
import {
	DEFAULT_CONTEXT_WINDOW,
	MAX_DERIVED_OUTPUT_TOKENS,
	MIN_DERIVED_OUTPUT_TOKENS,
	MODEL_FAMILY,
	MODEL_VERSION,
	ROUTING_MODEL_PREFIX,
} from '../consts';
import { t } from '../i18n';
import { isEmptyMetadata, mergeMetadata, normalizeMetadata, ROUTING_OBJECTIVES, type RoutingMetadata } from '../routing';
import type { CatalogEntry, ConfiguredModel, StoredModel } from '../types';

/**
 * Picker fields consumed by Copilot Chat but not part of the stable
 * `LanguageModelChatInformation` typings: pricing text, warning icon, the
 * BYOK/user-selectable flags and the per-model configuration panel.
 */
export type ModelPickerChatInformation = vscode.LanguageModelChatInformation & {
	readonly isBYOK: boolean;
	readonly isUserSelectable: boolean;
	readonly statusIcon?: vscode.ThemeIcon;
	readonly infoText?: { readonly pricing: string };
	readonly configurationSchema?: ModelConfigurationSchema;
};

export interface MetadataProperty {
	readonly type: 'string';
	readonly title: string;
	readonly enum: readonly string[];
	readonly enumItemLabels?: readonly string[];
	readonly enumDescriptions?: readonly string[];
	readonly default?: string;
	readonly group?: string;
}

export interface ModelConfigurationSchema {
	readonly properties: Readonly<Record<string, MetadataProperty>>;
}

/**
 * Levels accepted by the Copilot harness. Its agent host filters
 * `supportedReasoningEfforts` against exactly this list, so any other value is
 * dropped and the panel disappears in the Copilot environment.
 */
export const REASONING_LEVELS = ['low', 'medium', 'high', 'max'] as const;

export type ReasoningLevel = (typeof REASONING_LEVELS)[number];

/** Maps the panel level to the AllTokens routing objective it stands for. */
export const LEVEL_TO_OBJECTIVE: Readonly<Record<ReasoningLevel, (typeof ROUTING_OBJECTIVES)[number]>> = {
	low: 'cheapest',
	medium: 'fastest',
	high: 'balanced',
	max: 'reliable',
};

/** Reverse mapping, used to preselect the panel value from the configured objective. */
export function objectiveToLevel(objective: string | undefined): ReasoningLevel {
	for (const level of REASONING_LEVELS) {
		if (objective && LEVEL_TO_OBJECTIVE[level] === objective) {
			return level;
		}
	}
	return 'high';
}

/** Options carrying the per-model configuration the user picked in the panel. */
export type ResponseOptionsWithConfiguration = vscode.ProvideLanguageModelChatResponseOptions & {
	readonly modelConfiguration?: Record<string, unknown>;
	readonly configuration?: Record<string, unknown>;
};

export interface CatalogQuickPickItem extends vscode.QuickPickItem {
	readonly entry: CatalogEntry;
}

export interface ChatInfoContext {
	readonly hasApiKey: boolean;
	readonly baseUrl: string;
	readonly meta?: CatalogEntry;
}

/** `auto` keeps whatever `alltokens.metadata.objective` says. */
export const OBJECTIVE_AUTO = 'auto';

/** Choices rendered in the picker panel; "as configured" is omitted to keep the menu narrow. */
export const OBJECTIVE_CHOICES: readonly string[] = [...REASONING_LEVELS];

/**
 * Levels offered for a concrete model that accepts `reasoning_effort`.
 *
 * `none` is deliberately absent: the harness labels that value itself (in Russian it
 * reads "Нет") and ignores our `enumItemLabels`, so the only way to drop that item is
 * to leave it out of the list. `high` is the default, matching what Copilot uses for
 * its own models.
 */
export const REASONING_CHOICES = [...REASONING_LEVELS] as const;

export type ReasoningChoice = (typeof REASONING_CHOICES)[number];

/** Level sent when the user has not chosen one. */
export const DEFAULT_REASONING_LEVEL: ReasoningLevel = 'high';

/**
 * Property key used in `configurationSchema`.
 *
 * The Copilot harness only forwards `configurationSchema.properties.reasoningEffort`
 * to its agent host, and the agent host only keeps values from a fixed level list.
 * Both are respected here; the request handler maps the level back to
 * AllTokens `metadata.objective`.
 */
export const OBJECTIVE_SCHEMA_KEY = 'reasoningEffort';

/** Routing models pick a concrete model per request, so objective applies to them. */
export function isRoutingModel(id: string): boolean {
	return id.startsWith(ROUTING_MODEL_PREFIX);
}

/**
 * Builds the selector shown in the model picker panel, the same non-public
 * `configurationSchema` field the DeepSeek provider uses for reasoning effort.
 */
export function buildObjectiveSchema(currentObjective?: string): ModelConfigurationSchema {
	return {
		properties: {
			[OBJECTIVE_SCHEMA_KEY]: {
				type: 'string',
				title: t('objective.title'),
				enum: OBJECTIVE_CHOICES,
				enumItemLabels: REASONING_LEVELS.map(level => t(`objective.${LEVEL_TO_OBJECTIVE[level]}`)),
				enumDescriptions: REASONING_LEVELS.map(level => t(`objective.${LEVEL_TO_OBJECTIVE[level]}.desc`)),
				default: objectiveToLevel(currentObjective),
				group: 'navigation',
			},
		},
	};
}

/**
 * Selector for a concrete model that advertises `reasoning_effort`.
 *
 * Same `reasoningEffort` key as the routing selector — the harness only renders that
 * one — but the value is forwarded to the API as `reasoning_effort` instead of being
 * turned into a routing objective.
 */
export function buildReasoningSchema(): ModelConfigurationSchema {
	return {
		properties: {
			[OBJECTIVE_SCHEMA_KEY]: {
				type: 'string',
				title: t('thinking.title'),
				enum: REASONING_CHOICES,
				enumItemLabels: REASONING_CHOICES.map(choice => t(`thinking.${choice}`)),
				enumDescriptions: REASONING_CHOICES.map(choice => t(`thinking.${choice}.desc`)),
				default: DEFAULT_REASONING_LEVEL,
				group: 'navigation',
			},
		},
	};
}

/** Whether a model may receive `reasoning_effort`, from its entry or the catalog. */
export function supportsReasoningEffort(model: ConfiguredModel, meta?: CatalogEntry): boolean {
	return model.reasoningEffort || Boolean(meta && meta.reasoningEffort);
}

/**
 * The level the user picked for a concrete reasoning model.
 *
 * A missing value falls back to {@link DEFAULT_REASONING_LEVEL}, so the panel's
 * default is also what a host that sends no configuration gets. `none` is still
 * accepted from an older session and treated as "no parameter"; any other unknown
 * value is ignored rather than forwarded.
 */
export function getConfiguredReasoningEffort(options: ResponseOptionsWithConfiguration): string | undefined {
	for (const candidate of reasoningCandidates(options)) {
		if (typeof candidate !== 'string' || !candidate) {
			continue;
		}
		if (candidate === 'none') {
			return undefined;
		}
		if (REASONING_LEVELS.includes(candidate as ReasoningLevel)) {
			return candidate;
		}
	}
	return DEFAULT_REASONING_LEVEL;
}

function reasoningCandidates(options: ResponseOptionsWithConfiguration): readonly unknown[] {
	return [
		options.modelConfiguration?.[OBJECTIVE_SCHEMA_KEY],
		options.modelOptions?.[OBJECTIVE_SCHEMA_KEY],
		options.configuration?.[OBJECTIVE_SCHEMA_KEY],
	];
}

/**
 * Reads the objective the user picked for this request.
 *
 * The panel sends a reasoning level; a raw objective (older builds or the
 * command) is accepted too. `auto` means "use the configured metadata".
 */
export function getConfiguredObjective(options: ResponseOptionsWithConfiguration): string | undefined {
	const candidates = [
		options.modelOptions?.[OBJECTIVE_SCHEMA_KEY],
		options.modelConfiguration?.[OBJECTIVE_SCHEMA_KEY],
		options.configuration?.[OBJECTIVE_SCHEMA_KEY],
		options.modelOptions?.objective,
		options.modelConfiguration?.objective,
		options.configuration?.objective,
	];
	for (const candidate of candidates) {
		if (typeof candidate !== 'string' || !candidate) {
			continue;
		}
		if (candidate === OBJECTIVE_AUTO) {
			return undefined;
		}
		const level = candidate as ReasoningLevel;
		if (REASONING_LEVELS.includes(level)) {
			return LEVEL_TO_OBJECTIVE[level];
		}
		if (ROUTING_OBJECTIVES.includes(candidate as (typeof ROUTING_OBJECTIVES)[number])) {
			return candidate;
		}
	}
	return undefined;
}

/**
 * Output budget shown in the picker when no explicit limit is configured.
 * A quarter of the context window keeps room for the prompt and stays within
 * the output ceiling of current models.
 */
export function deriveMaxOutputTokens(contextWindow: number): number {
	const window = contextWindow > 0 ? contextWindow : DEFAULT_CONTEXT_WINDOW;
	return Math.min(
		MAX_DERIVED_OUTPUT_TOKENS,
		Math.max(MIN_DERIVED_OUTPUT_TOKENS, Math.floor(window / 4)),
	);
}

/**
 * Validates one raw `alltokens.models` entry.
 *
 * `outputLimit` is the global `alltokens.maxOutputTokens` setting. Neither it nor
 * a per-model value is invented: when both are absent `requestMaxTokens` stays
 * undefined so requests leave `max_tokens` out and the API picks its own ceiling.
 */
export function normalizeModel(
	raw: StoredModel | null | undefined,
	outputLimit?: number,
	globalMetadata?: RoutingMetadata,
): ConfiguredModel | undefined {
	if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) {
		return undefined;
	}
	const id = raw.id.trim();
	const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
	const configuredOutput = Number(raw.maxOutputTokens) > 0 ? Number(raw.maxOutputTokens) : undefined;
	const requestMaxTokens = configuredOutput ?? (Number(outputLimit) > 0 ? Number(outputLimit) : undefined);
	const contextWindow = Number(raw.contextWindow) > 0 ? Number(raw.contextWindow) : undefined;
	const maxOutputTokens = requestMaxTokens ?? deriveMaxOutputTokens(contextWindow ?? 0);
	let maxInputTokens = Number(raw.maxInputTokens) > 0 ? Number(raw.maxInputTokens) : undefined;
	if (!maxInputTokens) {
		maxInputTokens = Math.max(1024, (contextWindow ?? DEFAULT_CONTEXT_WINDOW) - maxOutputTokens);
	}
	const metadata = mergeMetadata(
		globalMetadata ?? {},
		normalizeMetadata(raw.metadata),
	);

	return {
		id,
		name,
		maxInputTokens,
		maxOutputTokens,
		requestMaxTokens,
		toolCalling: raw.toolCalling !== false,
		vision: raw.vision === true,
		reasoningEffort: raw.reasoningEffort === true,
		inputPrice: Number(raw.inputPrice) > 0 ? Number(raw.inputPrice) : undefined,
		outputPrice: Number(raw.outputPrice) > 0 ? Number(raw.outputPrice) : undefined,
		...(isEmptyMetadata(metadata) ? {} : { metadata }),
	};
}

/** Configured models, normalized and de-duplicated by id. */
export function getModels(): ConfiguredModel[] {
	const seen = new Set<string>();
	const models: ConfiguredModel[] = [];
	const outputLimit = getMaxOutputTokens();
	const globalMetadata = getRoutingMetadata();
	for (const raw of getConfiguredModels()) {
		const model = normalizeModel(raw, outputLimit, globalMetadata);
		if (!model || seen.has(model.id)) {
			continue;
		}
		seen.add(model.id);
		models.push(model);
	}
	return models;
}

/** Short id an agent definition may use instead of the full catalog id. */
export function shortModelId(id: string): string {
	const slash = id.lastIndexOf('/');
	return slash >= 0 && slash < id.length - 1 ? id.slice(slash + 1) : id;
}

export interface ModelAlias {
	/** Id published to the picker, for example `gpt-6-luna`. */
	readonly id: string;
	/** Configured model the alias resolves to. */
	readonly model: ConfiguredModel;
}

export interface ModelIndex {
	readonly models: readonly ConfiguredModel[];
	readonly aliases: readonly ModelAlias[];
}

/**
 * Builds the published model list plus optional aliases.
 *
 * Agent definitions and custom agents reference models by a short id
 * (`gpt-6-luna`), while the catalog id is prefixed (`openai/gpt-6-luna`).
 * Publishing the short id makes `alltokens/gpt-6-luna` resolve, but VS Code shows
 * every entry of a third-party provider, so aliases are opt-in to avoid duplicates.
 * `alltokens.modelAliases` entries are always published, since the user asked for
 * them by name.
 */
export function buildModelIndex(): ModelIndex {
	const models = getModels();
	const taken = new Set(models.map(model => model.id));
	const byId = new Map(models.map(model => [model.id, model]));
	const aliases: ModelAlias[] = [];
	const addAlias = (id: string, model: ConfiguredModel | undefined): void => {
		if (!model || !id || taken.has(id)) {
			return;
		}
		taken.add(id);
		aliases.push({ id, model });
	};

	if (getExposeModelAliases()) {
		for (const model of models) {
			addAlias(shortModelId(model.id), model);
		}
	}
	for (const [id, targetId] of Object.entries(getModelAliases())) {
		addAlias(id, byId.get(targetId));
	}

	return { models, aliases };
}

/** Resolves a published id, whether it is a model or an alias, to its model. */
export function findModel(index: ModelIndex, id: string): ConfiguredModel | undefined {
	return index.models.find(model => model.id === id)
		?? index.aliases.find(alias => alias.id === id)?.model;
}

export function addModelToList<T extends { id: string }>(list: readonly T[], model: T | undefined): T[] {
	if (!model || !model.id) {
		return [...list];
	}
	if (list.some(item => item.id === model.id)) {
		return [...list];
	}
	return [...list, model];
}

export function removeModelsFromList<T extends { id: string }>(
	list: readonly T[],
	ids: readonly string[],
): T[] {
	const drop = new Set(ids);
	return list.filter(item => !drop.has(item.id));
}

export function formatTokens(value: number): string {
	if (value >= 1000000) {
		return `${(value / 1000000).toFixed(1)}M`;
	}
	if (value >= 1000) {
		return `${Math.round(value / 1000)}k`;
	}
	return String(value);
}

export function catalogQuickPickItems(catalog: readonly CatalogEntry[]): CatalogQuickPickItem[] {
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

export function toChatInfo(
	model: ConfiguredModel,
	context: ChatInfoContext,
	publishedId: string = model.id,
): ModelPickerChatInformation {
	const warning = context.hasApiKey ? undefined : t('keyWarning');
	const meta = context.meta;
	const contextWindow = model.maxInputTokens + model.maxOutputTokens;
	const isAlias = publishedId !== model.id;
	const promptPrice = Number(model.inputPrice ?? (meta && meta.pricing && meta.pricing.prompt) ?? 0);
	const completionPrice = Number(model.outputPrice ?? (meta && meta.pricing && meta.pricing.completion) ?? 0);

	// The catalog description is not shown: the picker keeps one informative line
	// (context and tools) plus the price, which stays in `infoText.pricing`.
	const detailText = warning
		? t('keyRequiredDetail')
		: isRoutingModel(model.id)
			? `${formatTokens(contextWindow)} ${t('ctx')} · ${t('routingDetail')}`
			: `${formatTokens(contextWindow)} ${t('ctx')} · ${model.toolCalling ? t('tools') : t('noTools')}`;

	let tooltip: string | undefined;
	if (warning) {
		tooltip = warning;
	} else if (isRoutingModel(model.id)) {
		tooltip = `${t('tipContext')}: ${formatTokens(contextWindow)} · ${t('tipOutput')}: ${formatTokens(model.maxOutputTokens)}${model.requestMaxTokens ? '' : ` (${t('autoOutput')})`}`;
	}
	// Concrete models publish no tooltip: the model card renders it as the
	// description block, and descriptions are intentionally not shown.

	const info: ModelPickerChatInformation = {
		id: publishedId,
		name: model.name,
		family: MODEL_FAMILY,
		version: MODEL_VERSION,
		detail: isAlias ? `${detailText} · ${t('aliasDetail')}` : detailText,
		// The host renders Markdown from a plain string; a MarkdownString object breaks the model card.
		tooltip,
		statusIcon: warning ? new vscode.ThemeIcon('warning') : undefined,
		maxInputTokens: model.maxInputTokens,
		maxOutputTokens: model.maxOutputTokens,
		isBYOK: true,
		// Aliases exist for agent definitions, not for manual picking.
		isUserSelectable: !isAlias,
		capabilities: {
			toolCalling: model.toolCalling,
			imageInput: model.vision,
		},
		// Routing models turn the level into a routing objective; a concrete model that
		// advertises `reasoning_effort` receives it as the API parameter instead.
		...(warning
			? {}
			: isRoutingModel(model.id)
				? {
						configurationSchema: buildObjectiveSchema(
							model.metadata && typeof model.metadata.objective === 'string'
								? model.metadata.objective
								: undefined,
						),
					}
				: supportsReasoningEffort(model, meta)
					? { configurationSchema: buildReasoningSchema() }
					: {}),
		...(warning || (promptPrice <= 0 && completionPrice <= 0)
			? {}
			: {
					infoText: {
						pricing: [
							t('pricingTitle'),
							'',
							'```bash',
							`${t('inputLabel')}: ${promptPrice} ${t('priceUnit')}`,
							`${t('outputLabel')}: ${completionPrice} ${t('priceUnit')}`,
							'```',
						].join('\n'),
					},
				}),
	};

	return info;
}
