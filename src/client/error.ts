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

export function createHttpError(status: number, statusText: string, body: string): Error {
	const detail = body || statusText;
	const hint = httpErrorHint(status);
	const message = `AllTokens HTTP ${status}${detail ? `: ${detail}` : ''}${hint ? ` — ${hint}` : ''}`;
	return new Error(message);
}

export function isAbortError(error: unknown): boolean {
	return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}
