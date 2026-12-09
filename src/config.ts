import vscode from 'vscode';
import { CONFIG_SECTION, DEFAULT_BASE_URL, DEFAULT_REQUEST_TIMEOUT_MS } from './consts';
import type { SubagentToolMode } from './provider/convert';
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

/**
 * Whether subagent launchers are forwarded to the model.
 *
 * They always fail with BYOK models ("400 The requested model is not supported")
 * and the agent can loop on them, so they are hidden unless explicitly allowed.
 */
export function getSubagentToolsMode(): SubagentToolMode {
	return getConfiguration().get<unknown>('subagentTools') === 'allow' ? 'allow' : 'hide';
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

/** Raw configured models; entries are validated later by `normalizeModel`. */
export function getConfiguredModels(): StoredModel[] {
	const value = getConfiguration().get<unknown>('models');
	if (!Array.isArray(value)) {
		return [];
	}
	return value.filter((entry): entry is StoredModel => Boolean(entry) && typeof entry === 'object');
}

export async function updateConfiguredModels(models: readonly StoredModel[]): Promise<void> {
	await getConfiguration().update('models', models, vscode.ConfigurationTarget.Global);
}

/** Automation fallback; environment and SecretStorage win over this value. */
export function getSettingsApiKey(): string | undefined {
	const value = getConfiguration().get<unknown>('apiKey');
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
