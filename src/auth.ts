import { execFileSync } from 'node:child_process';
import vscode from 'vscode';
import { API_KEY_CACHE_TTL_MS, API_KEY_ENV, API_KEY_SECRET } from './consts';
import { getSettingsApiKey } from './config';
import { errorMessage } from './json';
import { t } from './i18n';
import { logger } from './logger';

interface CachedKey {
	readonly value: string | undefined;
	readonly at: number;
}

function emptyCache(): CachedKey {
	return { value: undefined, at: 0 };
}

/**
 * API key resolution order:
 *   1. ALLTOKENS_API_KEY in the extension host environment;
 *   2. ALLTOKENS_API_KEY in the Windows user environment (HKCU\Environment),
 *      so a running VS Code does not need a restart after `setx`;
 *   3. VS Code SecretStorage, written by "AllTokens: Set API Key";
 *   4. the `alltokens.apiKey` setting (fallback for automation).
 */
export class AuthManager {
	private cachedKey: CachedKey = emptyCache();
	private registryLookupFailureLogged = false;

	constructor(private readonly secrets: vscode.SecretStorage | undefined) { }

	invalidate(): void {
		this.cachedKey = emptyCache();
	}

	async getApiKey(force = false): Promise<string | undefined> {
		const now = Date.now();
		if (!force && this.cachedKey.value !== undefined && now - this.cachedKey.at < API_KEY_CACHE_TTL_MS) {
			return this.cachedKey.value;
		}

		let value: string | undefined;
		const fromEnv = process.env[API_KEY_ENV];
		if (fromEnv && fromEnv.trim()) {
			value = fromEnv.trim();
		}
		if (!value) {
			value = this.readWindowsUserEnv();
		}
		if (!value && this.secrets) {
			try {
				value = (await this.secrets.get(API_KEY_SECRET)) || undefined;
			} catch (error) {
				logger.warn(`SecretStorage read failed: ${errorMessage(error)}`);
			}
		}
		if (!value) {
			value = getSettingsApiKey();
		}

		this.cachedKey = { value, at: now };
		return value;
	}

	async promptForApiKey(): Promise<boolean> {
		const value = await vscode.window.showInputBox({
			title: t('keyPromptTitle'),
			prompt: t('keyPrompt'),
			password: true,
			ignoreFocusOut: true,
			validateInput: input => (input && input.trim() ? undefined : t('keyPromptEmpty')),
		});
		if (!value) {
			return false;
		}
		await this.secrets?.store(API_KEY_SECRET, value.trim());
		this.invalidate();
		vscode.window.showInformationMessage(t('keySaved'));
		return true;
	}

	async clearApiKey(): Promise<void> {
		await this.secrets?.delete(API_KEY_SECRET);
		this.invalidate();
	}

	private readWindowsUserEnv(): string | undefined {
		if (process.platform !== 'win32') {
			return undefined;
		}
		try {
			const output = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', API_KEY_ENV], {
				encoding: 'utf8',
				windowsHide: true,
				timeout: 3000,
			});
			const match = output.match(/REG_(?:SZ|EXPAND_SZ)\s+(.+?)\s*$/m);
			return match && match[1] ? match[1].trim() : undefined;
		} catch (error) {
			if (!this.registryLookupFailureLogged) {
				this.registryLookupFailureLogged = true;
				logger.warn(
					`HKCU\\Environment lookup failed (${errorMessage(error)}); falling back to SecretStorage/settings`,
				);
			}
			return undefined;
		}
	}
}
