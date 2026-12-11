import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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

/** Short digest of a key, so a log entry can be matched to a key without exposing it. */
function keyFingerprint(value: string): string {
	return createHash('sha256').update(value).digest('hex').slice(0, 8);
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
	private staleEnvChecked = false;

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
		let source: string = 'none';
		const fromEnv = process.env[API_KEY_ENV];
		if (fromEnv && fromEnv.trim()) {
			value = fromEnv.trim();
			source = 'extension host environment';
			this.warnAboutStaleProcessEnv(value);
		}
		if (!value) {
			value = this.readWindowsUserEnv();
			if (value) {
				source = 'Windows user environment';
			}
		}
		if (!value && this.secrets) {
			try {
				value = (await this.secrets.get(API_KEY_SECRET)) || undefined;
				if (value) {
					source = 'SecretStorage';
				}
			} catch (error) {
				logger.warn(`SecretStorage read failed: ${errorMessage(error)}`);
			}
		}
		if (!value) {
			value = getSettingsApiKey();
			if (value) {
				source = 'alltokens.apiKey setting';
			}
		}

		logger.debug(`API key source: ${source}${value ? ` (sha256 ${keyFingerprint(value)})` : ''}`);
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

	/**
	 * Warns once when the extension host still holds a different key than the
	 * Windows user environment.
	 *
	 * The host environment is a snapshot of the shell that started VS Code, so a
	 * key changed with `setx` afterwards is invisible until VS Code restarts —
	 * including after a window reload, which re-forks the host from the same parent.
	 */
	private warnAboutStaleProcessEnv(fromEnv: string): void {
		if (this.staleEnvChecked) {
			return;
		}
		this.staleEnvChecked = true;
		const fromRegistry = this.readWindowsUserEnv();
		if (fromRegistry && fromRegistry !== fromEnv) {
			logger.warn(
				`${t('keyStaleEnv', keyFingerprint(fromEnv), keyFingerprint(fromRegistry))}`,
			);
		}
	}

	private readWindowsUserEnv(): string | undefined {		if (process.platform !== 'win32') {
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
