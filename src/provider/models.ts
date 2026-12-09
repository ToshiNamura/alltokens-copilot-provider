import vscode from 'vscode';
import { getConfiguredModels } from '../config';
import { DEFAULT_CONTEXT_WINDOW, DEFAULT_MAX_OUTPUT_TOKENS, MODEL_FAMILY, MODEL_VERSION } from '../consts';
import { currentLocale, t } from '../i18n';
import type { CatalogEntry, ConfiguredModel, StoredModel } from '../types';

/**
 * Picker fields consumed by Copilot Chat but not part of the stable
 * `LanguageModelChatInformation` typings: pricing text, warning icon and the
 * BYOK/user-selectable flags.
 */
export type ModelPickerChatInformation = vscode.LanguageModelChatInformation & {
	readonly isBYOK: boolean;
	readonly isUserSelectable: boolean;
	readonly statusIcon?: vscode.ThemeIcon;
	readonly infoText?: { readonly pricing: string };
};

export interface CatalogQuickPickItem extends vscode.QuickPickItem {
	readonly entry: CatalogEntry;
}

export interface ChatInfoContext {
	readonly hasApiKey: boolean;
	readonly baseUrl: string;
	readonly meta?: CatalogEntry;
}

/** Validates one raw `alltokens.models` entry. */
export function normalizeModel(raw: StoredModel | null | undefined): ConfiguredModel | undefined {
	if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) {
		return undefined;
	}
	const id = raw.id.trim();
	const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
	const maxOutputTokens = Number(raw.maxOutputTokens) > 0
		? Number(raw.maxOutputTokens)
		: DEFAULT_MAX_OUTPUT_TOKENS;
	const contextWindow = Number(raw.contextWindow) > 0 ? Number(raw.contextWindow) : undefined;
	let maxInputTokens = Number(raw.maxInputTokens) > 0 ? Number(raw.maxInputTokens) : undefined;
	if (!maxInputTokens) {
		maxInputTokens = Math.max(1024, (contextWindow ?? DEFAULT_CONTEXT_WINDOW) - maxOutputTokens);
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

/** Configured models, normalized and de-duplicated by id. */
export function getModels(): ConfiguredModel[] {
	const seen = new Set<string>();
	const models: ConfiguredModel[] = [];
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

export function toChatInfo(model: ConfiguredModel, context: ChatInfoContext): ModelPickerChatInformation {
	const warning = context.hasApiKey ? undefined : t('keyWarning');
	const meta = context.meta;
	const rawDescription = String(model.description || (meta && meta.description) || '').trim();
	// The AllTokens catalog describes models in Russian; show it only for the RU UI.
	const description = currentLocale() === 'ru' ? rawDescription : '';
	const contextWindow = model.maxInputTokens + model.maxOutputTokens;

	const detailText = warning
		? t('keyRequiredDetail')
		: (description
			? truncateText(description, 120)
			: `${formatTokens(contextWindow)} ${t('ctx')} · ${model.toolCalling ? t('tools') : t('noTools')}`);

	let tooltip: string | vscode.MarkdownString;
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
			`${t('tipEndpoint')}: ${context.baseUrl}`,
		);
		tooltip = makeTooltip(lines.join('\n'));
	}

	const promptPrice = Number(model.inputPrice ?? (meta && meta.pricing && meta.pricing.prompt) ?? 0);
	const completionPrice = Number(model.outputPrice ?? (meta && meta.pricing && meta.pricing.completion) ?? 0);

	const info: ModelPickerChatInformation = {
		id: model.id,
		name: model.name,
		family: MODEL_FAMILY,
		version: MODEL_VERSION,
		detail: detailText,
		// Copilot renders the MarkdownString, but the public type still declares a string.
		tooltip: tooltip as unknown as string,
		statusIcon: warning ? new vscode.ThemeIcon('warning') : undefined,
		maxInputTokens: model.maxInputTokens,
		maxOutputTokens: model.maxOutputTokens,
		isBYOK: true,
		isUserSelectable: true,
		capabilities: {
			toolCalling: model.toolCalling,
			imageInput: model.vision,
		},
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

function truncateText(text: string, max: number): string {
	const value = String(text || '').replace(/\s+/g, ' ').trim();
	return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function makeTooltip(text: string): vscode.MarkdownString | string {
	return typeof vscode.MarkdownString === 'function' ? new vscode.MarkdownString(text) : text;
}
