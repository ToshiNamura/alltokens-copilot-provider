import vscode from 'vscode';
import { API_KEY_SECRET, CONFIG_SECTION, COPILOT_CHAT_EXTENSION_ID, MODEL_STORE_FILE, VENDOR } from '../consts';
import { errorMessage } from '../json';
import { logger } from '../logger';
import { getModelStoreFolderUri } from '../modelStore';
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

	watchModelFile(context, provider);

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

/**
 * Refreshes the picker when `models.json` changes on disk.
 *
 * With the list in `settings.json`, VS Code fired `onDidChangeConfiguration` in every
 * window. A file has no such event, so the file itself is watched: adding or removing
 * a model in one window updates the others.
 */
function watchModelFile(context: vscode.ExtensionContext, provider: AllTokensProvider): void {
	const folder = getModelStoreFolderUri();
	if (!folder || typeof vscode.workspace.createFileSystemWatcher !== 'function') {
		return;
	}
	try {
		const watcher = vscode.workspace.createFileSystemWatcher(
			new vscode.RelativePattern(folder, MODEL_STORE_FILE),
		);
		const refresh = () => provider.refresh();
		context.subscriptions.push(
			watcher,
			watcher.onDidChange(refresh),
			watcher.onDidCreate(refresh),
			watcher.onDidDelete(refresh),
		);
	} catch (error) {
		logger.warn(`Model file watcher failed: ${errorMessage(error)}`);
	}
}
