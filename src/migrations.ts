import vscode from 'vscode';
import {
	getConfiguration,
	getConfiguredModels,
	getMaxOutputTokens,
	readModelsSetting,
	updateConfiguredModels,
} from './config';
import {
	DEFAULT_ROUTING_MODELS,
	LEGACY_DEFAULT_MAX_OUTPUT_TOKENS,
	ROUTING_NAME_PREFIX,
	ROUTING_SEED_STATE_KEY,
} from './consts';
import { errorMessage } from './json';
import { logger } from './logger';
import { getModelStorePath, hasModelStore, modelsHaveDescriptions, readModels, writeModels } from './modelStore';
import type { StoredModel } from './types';

/**
 * Drops the catalog `description` from models saved by an earlier version.
 *
 * The field was never displayed after descriptions were removed from the picker, so
 * it only bloated `models.json`. New entries no longer carry it; this cleans a list
 * that already does, so the file shrinks without the user touching it.
 */
export async function dropModelDescriptions(): Promise<boolean> {
	if (!hasModelStore() || !modelsHaveDescriptions()) {
		return false;
	}
	writeModels(readModels());
	logger.info(`Removed stored model descriptions from ${getModelStorePath()}`);
	return true;
}

/**
 * Moves the model list from `settings.json` into the extension's own file once.
 *
 * A pre-store installation keeps its models in `alltokens.models`; that setting is
 * imported and then removed, so the file is the single source of truth. A fresh
 * install gets the routing models written out, which makes "no models" an explicit
 * empty list instead of "the setting was never written".
 */
export async function migrateModelsToStore(): Promise<boolean> {
	if (hasModelStore()) {
		return false;
	}
	const legacy = readModelsSetting();
	const imported = Array.isArray(legacy);
	const models: StoredModel[] = imported
		? legacy.filter((entry): entry is StoredModel => Boolean(entry) && typeof entry === 'object')
		: DEFAULT_ROUTING_MODELS.map(model => ({ ...model }));

	try {
		writeModels(models);
	} catch (error) {
		logger.error(`Model file could not be created: ${error instanceof Error ? error.message : String(error)}`);
		return false;
	}

	if (imported) {
		try {
			await getConfiguration().update('models', undefined, vscode.ConfigurationTarget.Global);
			logger.info(
				`Imported ${models.length} model(s) from the alltokens.models setting into ${getModelStorePath()}`,
			);
		} catch (error) {
			// The file already holds the models, so the import is not repeated; a stale
			// setting is then ignored, because the file is authoritative.
			logger.warn(`The alltokens.models setting could not be cleared: ${errorMessage(error)}`);
		}
	} else {
		logger.info(`Created ${getModelStorePath()} with ${models.length} default model(s)`);
	}
	return true;
}

/**
 * Adds the brand prefix to default routing models saved by an older version.
 *
 * Only the old default names are rewritten: a model the user renamed already is not
 * touched, and the migration is idempotent because the new name no longer matches.
 */
export async function migrateRoutingModelNames(): Promise<boolean> {
	if (!hasModelStore()) {
		return false;
	}
	const defaults = new Map<string, string>();
	for (const model of DEFAULT_ROUTING_MODELS) {
		if (typeof model.id === 'string' && typeof model.name === 'string') {
			defaults.set(model.id, model.name);
		}
	}
	let changed = false;
	const models = getConfiguredModels().map(model => {
		const defaultName = typeof model.id === 'string' ? defaults.get(model.id) : undefined;
		if (!defaultName || typeof model.name !== 'string') {
			return model;
		}
		const legacyName = defaultName.slice(ROUTING_NAME_PREFIX.length);
		if (model.name !== legacyName) {
			return model;
		}
		changed = true;
		return { ...model, name: defaultName };
	});
	if (!changed) {
		return false;
	}
	await updateConfiguredModels(models);
	logger.info(`Prefixed default routing model names with "${ROUTING_NAME_PREFIX.trim()}"`);
	return true;
}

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
