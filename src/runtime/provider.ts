import vscode from 'vscode';
import { API_KEY_SECRET, CONFIG_SECTION, COPILOT_CHAT_EXTENSION_ID, VENDOR } from '../consts';
import { errorMessage } from '../json';
import { logger } from '../logger';
import { AllTokensProvider } from '../provider';

/** Registers the provider and every subscription that keeps the picker current. */
export function registerProvider(context: vscode.ExtensionContext): AllTokensProvider {
	const provider = new AllTokensProvider(context);

	context.subscriptions.push(
		vscode.lm.registerLanguageModelChatProvider(VENDOR, provider),
		provider,
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(CONFIG_SECTION)) {
				provider.refresh();
			}
		}),
	);

	const secrets = context.secrets as vscode.SecretStorage | undefined;
	if (secrets && typeof secrets.onDidChange === 'function') {
		context.subscriptions.push(
			secrets.onDidChange(event => {
				// Multi-window: setting the key elsewhere does not fire onDidChangeConfiguration.
				if (event.key === API_KEY_SECRET) {
					provider.refresh();
				}
			}),
		);
	}

	provider.refresh();

	void provider.ensureCatalogMetadata().then(updated => {
		if (updated) {
			provider.refresh();
		}
	});

	void Promise.resolve(vscode.extensions.getExtension(COPILOT_CHAT_EXTENSION_ID)?.activate())
		.then(() => provider.refresh())
		.catch(error => logger.warn(`Copilot Chat activation failed: ${errorMessage(error)}`));

	return provider;
}
