import { existsSync } from 'node:fs';
import vscode from 'vscode';
import { WALKTHROUGH_ID } from '../consts';
import { getConfiguredModels } from '../config';
import { t } from '../i18n';
import { errorMessage } from '../json';
import { logger } from '../logger';
import { getModelStorePath, writeModels } from '../modelStore';
import type { AllTokensProvider } from '../provider';

/** Registers the `alltokens.*` commands contributed in package.json. */
export function registerCommands(context: vscode.ExtensionContext, provider: AllTokensProvider): void {
	context.subscriptions.push(
		vscode.commands.registerCommand('alltokens.setApiKey', () => provider.configureApiKey()),
		vscode.commands.registerCommand('alltokens.clearApiKey', () => provider.clearApiKey()),
		vscode.commands.registerCommand('alltokens.addModel', () => provider.addModel()),
		vscode.commands.registerCommand('alltokens.removeModel', () => provider.removeModel()),
		vscode.commands.registerCommand('alltokens.refreshModels', () => provider.refreshModels()),
		vscode.commands.registerCommand('alltokens.testConnection', () => provider.testConnection()),
		vscode.commands.registerCommand('alltokens.setRoutingObjective', () => provider.setRoutingObjective()),
		vscode.commands.registerCommand('alltokens.showLogs', () => logger.show()),
		vscode.commands.registerCommand('alltokens.openModelsFile', openModelsFile),
		vscode.commands.registerCommand('alltokens.openGuide', openGuide),
	);
}

/** Opens the extension-owned `models.json` so the list can be inspected or edited by hand. */
async function openModelsFile(): Promise<void> {
	const file = getModelStorePath();
	if (!file) {
		vscode.window.showErrorMessage(t('modelsFileUnavailable'));
		return;
	}
	try {
		// Opening a document that does not exist shows an error instead of a file, so the
		// current effective list is written out first (this also repairs a corrupt file).
		if (!existsSync(file)) {
			writeModels(getConfiguredModels());
		}
		const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
		await vscode.window.showTextDocument(document, { preview: false });
	} catch (error) {
		logger.error(`Opening ${file} failed: ${errorMessage(error)}`);
		vscode.window.showErrorMessage(t('modelsFileOpenFailed', errorMessage(error)));
	}
}

function openGuide(): Thenable<unknown> {
	return vscode.commands.executeCommand('workbench.action.openWalkthrough', WALKTHROUGH_ID, false);
}
