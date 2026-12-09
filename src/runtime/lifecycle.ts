import vscode from 'vscode';
import { logger } from '../logger';
import { migrateLegacyOutputLimit } from '../migrations';
import { registerCommands } from './commands';
import { registerProvider } from './provider';

export function activate(context: vscode.ExtensionContext): void {
	logger.info('AllTokens provider activating');
	const provider = registerProvider(context);
	registerCommands(context, provider);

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
