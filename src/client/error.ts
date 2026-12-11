import { t } from '../i18n';

const ERROR_BODY_LIMIT = 500;

export async function readErrorBody(response: Response): Promise<string> {
	try {
		const text = await response.text();
		return text.slice(0, ERROR_BODY_LIMIT);
	} catch {
		return '';
	}
}

/** Actionable hint for the status codes AllTokens returns for common failures. */
export function httpErrorHint(status: number): string | undefined {
	if (status === 401 || status === 403) {
		return t('errorHttp401');
	}
	if (status === 402) {
		return t('errorHttp402');
	}
	if (status === 429) {
		return t('errorHttp429');
	}
	if (status >= 500) {
		return t('errorHttpServer');
	}
	return undefined;
}

interface PlatformError {
	readonly type?: string;
	readonly message?: string;
}

/**
 * Reads `{"error":{"type","message"}}` from an error body.
 *
 * AllTokens answers a paid model on an account without funds with HTTP 402 and a
 * generic `invalid_request` body, so the status — not this text — names the cause.
 */
export function parsePlatformError(body: string): PlatformError | undefined {
	if (!body.trim().startsWith('{')) {
		return undefined;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(body);
	} catch {
		return undefined;
	}
	const error = parsed && typeof parsed === 'object'
		? (parsed as { error?: unknown }).error
		: undefined;
	if (!error || typeof error !== 'object') {
		return undefined;
	}
	const candidate = error as { type?: unknown; message?: unknown };
	const type = typeof candidate.type === 'string' ? candidate.type : undefined;
	const message = typeof candidate.message === 'string' ? candidate.message : undefined;
	return type || message ? { type, message } : undefined;
}

export function createHttpError(status: number, statusText: string, body: string): Error {
	const hint = httpErrorHint(status);
	const platform = parsePlatformError(body);
	const detail = platform
		? [platform.type, platform.message].filter(Boolean).join(': ')
		: body || statusText;

	if (status === 402) {
		// The payment verdict comes first: the platform body is usually a generic
		// `invalid_request` that names no real cause.
		const platformNote = detail ? ` (${t('errorHttpPlatform', detail)})` : '';
		return new Error(`AllTokens HTTP 402 — ${hint ?? statusText}${platformNote}`);
	}

	const message = `AllTokens HTTP ${status}${detail ? `: ${detail}` : ''}${hint ? ` — ${hint}` : ''}`;
	return new Error(message);
}

export function isAbortError(error: unknown): boolean {
	return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}
