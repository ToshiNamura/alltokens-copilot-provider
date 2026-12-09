import { mapCatalogEntry } from '../catalog';
import { CATALOG_TIMEOUT_MS } from '../consts';
import { logger } from '../logger';
import type { CatalogEntry } from '../types';
import { createHttpError, readErrorBody } from './error';
import { buildRequestHeaders } from './headers';

export interface CatalogRequestOptions {
	readonly apiKey: string;
	readonly headers?: Readonly<Record<string, string>>;
	readonly timeoutMs?: number;
}

/** Downloads `GET {baseUrl}/models` and maps the catalog entries. */
export async function fetchCatalog(
	baseUrl: string,
	options: CatalogRequestOptions,
): Promise<CatalogEntry[]> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? CATALOG_TIMEOUT_MS);
	try {
		const response = await fetch(`${baseUrl}/models`, {
			headers: buildRequestHeaders(options.apiKey, options.headers),
			signal: controller.signal,
		});
		if (!response.ok) {
			const body = await readErrorBody(response);
			logger.error(`Catalog request failed: HTTP ${response.status}`, body);
			throw createHttpError(response.status, response.statusText, body);
		}
		const text = await response.text();
		const payload = JSON.parse(text) as { data?: unknown };
		const data = Array.isArray(payload.data) ? payload.data : [];
		return data
			.map(mapCatalogEntry)
			.filter((entry): entry is CatalogEntry => entry !== undefined);
	} finally {
		clearTimeout(timer);
	}
}
