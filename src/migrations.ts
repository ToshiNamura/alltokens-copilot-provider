import vscode from 'vscode';
import { getConfiguredModels, getMaxOutputTokens, updateConfiguredModels } from './config';
import {
	DEFAULT_ROUTING_MODELS,
	LEGACY_DEFAULT_MAX_OUTPUT_TOKENS,
	ROUTING_SEED_STATE_KEY,
} from './consts';
import { logger } from './logger';
import type { StoredModel } from './types';

/**
 * Adds the routing models to an existing configuration once.
 *
 * A configuration written before routing models existed contains only concrete
 * models, so the objective selector had nothing to attach to. Seeding once keeps
 * that promise without resurrecting models the user removes later.
 */
export async function seedRoutingModels(context: vscode.ExtensionContext): Promise<boolean> {
	if (context.globalState.get<boolean>(ROUTING_SEED_STATE_KEY)) {
		return false;
	}

	const current = getConfiguredModels();
	const present = new Set(current.filter(model => typeof model.id === 'string').map(model => model.id));
	const missing = DEFAULT_ROUTING_MODELS.filter(model => !present.has(model.id as string));
	if (missing.length > 0) {
		await updateConfiguredModels([...current, ...missing.map(model => ({ ...model }))]);
		logger.info(`Seeded default routing models: ${missing.map(model => model.id).join(', ')}`);
	}
	await context.globalState.update(ROUTING_SEED_STATE_KEY, true);
	return missing.length > 0;
}

/**
 * Before 0.4.1 every model added from the catalog got a hard-coded
 * `maxOutputTokens: 32000`, because the catalog never reports a completion
 * limit. That value was sent as `max_tokens` and cut every answer off at 32k.
 *
 * The rewrite only runs while no global limit is configured, so an intentional
 * 32k cap set through `alltokens.maxOutputTokens` is never touched.
 */
export async function migrateLegacyOutputLimit(): Promise<boolean> {
	if (getMaxOutputTokens() > 0) {
		return false;
	}

	let changed = false;
	const models: StoredModel[] = getConfiguredModels().map(model => {
		if (Number(model.maxOutputTokens) !== LEGACY_DEFAULT_MAX_OUTPUT_TOKENS) {
			return model;
		}
		changed = true;
		const { maxOutputTokens: _removed, ...rest } = model;
		return rest;
	});
	if (!changed) {
		return false;
	}

	await updateConfiguredModels(models);
	logger.info(
		`Removed the legacy ${LEGACY_DEFAULT_MAX_OUTPUT_TOKENS} output limit from configured models`,
	);
	return true;
}
