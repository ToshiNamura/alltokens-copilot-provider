import { getConfiguredModels, getMaxOutputTokens, updateConfiguredModels } from './config';
import { LEGACY_DEFAULT_MAX_OUTPUT_TOKENS } from './consts';
import { logger } from './logger';
import type { StoredModel } from './types';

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
