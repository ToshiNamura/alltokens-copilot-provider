import vscode from 'vscode';
import { logger } from '../logger';
import { migrateLegacyOutputLimit, seedRoutingModels } from '../migrations';
import { registerCommands } from './commands';
import { registerProvider } from './provider';

export function activate(context: vscode.ExtensionContext): void {
	const version = String(
		(context.extension as { packageJSON?: { version?: unknown } } | undefined)?.packageJSON?.version ?? 'unknown',
	);
	logger.info(`AllTokens provider activating, version=${version}`);
	const provider = registerProvider(context);
	registerCommands(context, provider);

	void seedRoutingModels(context)
		.then(changed => {
			if (changed) {
				provider.refresh();
			}
		})
		.catch(error => logger.warn('Routing model seed failed', error));

	void migrateLegacyOutputLimit()
		.then(changed => {
			if (changed) {
				provider.refresh();
			}
		})
		.catch(error => logger.warn('Output limit migration failed', error));

	logger.info('AllTokens provider activated');
}

export function deactivate(): void {
	logger.info('AllTokens provider deactivated');
	logger.dispose();
}
