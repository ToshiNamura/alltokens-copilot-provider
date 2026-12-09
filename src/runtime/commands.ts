import vscode from 'vscode';
import { WALKTHROUGH_ID } from '../consts';
import { logger } from '../logger';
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
		vscode.commands.registerCommand('alltokens.openGuide', openGuide),
	);
}

function openGuide(): Thenable<unknown> {
	return vscode.commands.executeCommand('workbench.action.openWalkthrough', WALKTHROUGH_ID, false);
}
