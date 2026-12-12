import vscode from 'vscode';
import { CONFIG_SECTION, DEFAULT_BASE_URL, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_ROUTING_MODELS } from './consts';
import { getModelStorePath, hasModelStore, readModels, writeModels } from './modelStore';
import type { SubagentToolMode } from './provider/convert';
import { normalizeMetadata, type RoutingMetadata } from './routing';
import type { StoredModel } from './types';

export function getConfiguration(): vscode.WorkspaceConfiguration {
	return vscode.workspace.getConfiguration(CONFIG_SECTION);
}

export function getBaseUrl(): string {
	const value = String(getConfiguration().get('baseUrl') || DEFAULT_BASE_URL).trim();
	return value.replace(/\/+$/u, '');
}

export function getTimeoutMs(): number {
	const value = Number(getConfiguration().get('requestTimeoutMs'));
	return value > 0 ? value : DEFAULT_REQUEST_TIMEOUT_MS;
}

/**
 * Explicit output cap applied to every model, in tokens.
 * `0` leaves the choice to the API/model instead of inventing a limit.
 */
export function getMaxOutputTokens(): number {
	const value = Number(getConfiguration().get('maxOutputTokens'));
	return value > 0 ? Math.floor(value) : 0;
}

/** Explicit short id -> configured model id map from `alltokens.modelAliases`. */
export function getModelAliases(): Record<string, string> {
	const value = getConfiguration().get<unknown>('modelAliases');
	if (!value || typeof value !== 'object') {
		return {};
	}
	const aliases: Record<string, string> = {};
	for (const [alias, target] of Object.entries(value)) {
		if (alias.trim() && typeof target === 'string' && target.trim()) {
			aliases[alias.trim()] = target.trim();
		}
	}
	return aliases;
}

/**
 * Whether subagent launchers are forwarded to the model.
 *
 * Subagents work with this provider when the requested id is qualified; they are
 * forwarded by default because delegation is useful, and `hide` is there for the
 * cases where an agent definition keeps asking for an id that does not exist.
 */
export function getSubagentToolsMode(): SubagentToolMode {
	return getConfiguration().get<unknown>('subagentTools') === 'hide' ? 'hide' : 'allow';
}

/**
 * Whether short model aliases are published as extra picker entries.
 *
 * VS Code only honours `isUserSelectable: false` for its own provider, so a
 * published alias always shows up as a duplicate. Aliases are therefore opt-in:
 * they exist for agent definitions that reference a short id.
 */
export function getExposeModelAliases(): boolean {
	return getConfiguration().get<unknown>('exposeModelAliases') === true;
}

/**
 * Global routing metadata from `alltokens.metadata`; invalid values are dropped.
 */
export function getRoutingMetadata(): RoutingMetadata {
	return normalizeMetadata(getConfiguration().get<unknown>('metadata'));
}

/** Objectives a background helper request may be routed with. */
export const UTILITY_OBJECTIVES = ['cheapest', 'fastest'] as const;

export type UtilityObjective = (typeof UTILITY_OBJECTIVES)[number];

/**
 * Objective used for Copilot's own helper requests (titles, commit messages, ...).
 *
 * Those requests need no reasoning, so `cheapest` keeps the budget for the real
 * conversation. `undefined` disables the override.
 */
export function getUtilityObjective(): UtilityObjective | undefined {
	const value = getConfiguration().get<unknown>('utilityRequests');
	if (value === 'off') {
		return undefined;
	}
	return UTILITY_OBJECTIVES.includes(value as UtilityObjective) ? (value as UtilityObjective) : 'cheapest';
}

/** Writes or clears `alltokens.metadata.objective`, keeping the other keys. */
export async function updateRoutingObjective(objective: string | undefined): Promise<void> {
	const current = getConfiguration().get<unknown>('metadata');
	const base: Record<string, unknown> = current && typeof current === 'object' && !Array.isArray(current)
		? { ...(current as Record<string, unknown>) }
		: {};
	if (objective) {
		base.objective = objective;
	} else {
		delete base.objective;
	}
	await getConfiguration().update('metadata', base, vscode.ConfigurationTarget.Global);
}

/** Extra headers configured by the user; invalid entries are ignored. */
export function getRequestHeaders(): Record<string, string> {
	const value = getConfiguration().get<unknown>('requestHeaders');
	if (!value || typeof value !== 'object') {
		return {};
	}
	const headers: Record<string, string> = {};
	for (const [name, headerValue] of Object.entries(value)) {
		if (typeof headerValue === 'string' && headerValue.trim()) {
			headers[name] = headerValue;
		}
	}
	return headers;
}

/**
 * Raw configured models; entries are validated later by `normalizeModel`.
 *
 * The list lives in the extension's own `models.json` (see `modelStore`). Until
 * that file exists — the first activation after an upgrade, or a host without a
 * storage folder — the legacy `alltokens.models` setting is read instead, and a
 * setting that was never written yields the routing models, so a fresh install has
 * a usable Auto entry with the objective selector.
 */
export function getConfiguredModels(): StoredModel[] {
	if (hasModelStore()) {
		return readModels();
	}
	const value = readModelsSetting();
	if (value === undefined) {
		return DEFAULT_ROUTING_MODELS.map(model => ({ ...model }));
	}
	if (!Array.isArray(value)) {
		return [];
	}
	return value.filter((entry): entry is StoredModel => Boolean(entry) && typeof entry === 'object');
}

/** Raw `alltokens.models` value, kept only so the store can import it once. */
export function readModelsSetting(): unknown {
	return getConfiguration().get<unknown>('models');
}

export async function updateConfiguredModels(models: readonly StoredModel[]): Promise<void> {
	if (getModelStorePath()) {
		writeModels(models);
		return;
	}
	await getConfiguration().update('models', models, vscode.ConfigurationTarget.Global);
}

/** Automation fallback; environment and SecretStorage win over this value. */
export function getSettingsApiKey(): string | undefined {
	const value = getConfiguration().get<unknown>('apiKey');
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
