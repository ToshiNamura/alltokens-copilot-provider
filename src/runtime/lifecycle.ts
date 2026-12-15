import vscode from 'vscode';
import { errorMessage } from '../json';
import { logger } from '../logger';
import { configureModelStore } from '../modelStore';
import { dropModelDescriptions, migrateLegacyOutputLimit, migrateModelsToStore, migrateRoutingModelNames, seedRoutingModels } from '../migrations';
import { registerCommands } from './commands';
import { registerProvider } from './provider';

export function activate(context: vscode.ExtensionContext): void {
	const version = String(
		(context.extension as { packageJSON?: { version?: unknown } } | undefined)?.packageJSON?.version ?? 'unknown',
	);
	logger.info(`AllTokens provider activating, version=${version}`);
	// The model file must be known before the first publish, because the picker is
	// built synchronously from it.
	configureModelStore(context);
	const provider = registerProvider(context);
	registerCommands(context, provider);

	void migrateModelsToStore()
		.then(async created => {
			const seeded = await seedRoutingModels(context);
			const trimmed = await migrateLegacyOutputLimit();
			const cleaned = await dropModelDescriptions();
			const renamed = await migrateRoutingModelNames();
			if (created || seeded || trimmed || cleaned || renamed) {
				provider.refresh();
			}
		})
		.catch(error => logger.warn(`Model migration failed: ${errorMessage(error)}`));

	logger.info('AllTokens provider activated');
}

export function deactivate(): void {
	logger.info('AllTokens provider deactivated');
	logger.dispose();
}
