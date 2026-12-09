import { CATALOG_CACHE_TTL_MS, DEFAULT_CONTEXT_WINDOW, DEFAULT_MAX_OUTPUT_TOKENS } from './consts';
import type { CatalogEntry } from './types';

interface RawCatalogEntry {
	id?: unknown;
	name?: unknown;
	context_length?: unknown;
	top_provider?: { max_completion_tokens?: unknown } | null;
	supported_parameters?: unknown;
	architecture?: { input_modalities?: unknown } | null;
	description?: unknown;
	pricing?: { prompt?: unknown; completion?: unknown } | null;
}

/** Maps one `GET /models` entry to the shape stored in `alltokens.models`. */
export function mapCatalogEntry(entry: unknown): CatalogEntry | undefined {
	if (!entry || typeof entry !== 'object') {
		return undefined;
	}
	const raw = entry as RawCatalogEntry;
	if (typeof raw.id !== 'string' || !raw.id.trim()) {
		return undefined;
	}

	const id = raw.id.trim();
	const contextWindow = Number(raw.context_length) > 0 ? Number(raw.context_length) : DEFAULT_CONTEXT_WINDOW;
	const providerMaxOutput = raw.top_provider ? Number(raw.top_provider.max_completion_tokens) : 0;
	const maxOutputTokens = providerMaxOutput > 0
		? Math.min(providerMaxOutput, Math.max(1024, contextWindow - 1024))
		: Math.min(DEFAULT_MAX_OUTPUT_TOKENS, Math.max(1024, contextWindow - 1024));
	const parameters = Array.isArray(raw.supported_parameters) ? raw.supported_parameters : [];
	const modalities = raw.architecture && Array.isArray(raw.architecture.input_modalities)
		? raw.architecture.input_modalities
		: [];

	return {
		id,
		name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id,
		contextWindow,
		maxOutputTokens,
		toolCalling: parameters.includes('tools'),
		vision: modalities.includes('image'),
		modalities,
		description: typeof raw.description === 'string' ? raw.description.trim() : '',
		pricing: raw.pricing && typeof raw.pricing === 'object'
			? {
				prompt: Number(raw.pricing.prompt) || 0,
				completion: Number(raw.pricing.completion) || 0,
			}
			: undefined,
	};
}

/** Catalog metadata cached for the model picker, refreshed in the background. */
export class CatalogMetadataCache {
	private at = 0;
	private readonly entries = new Map<string, CatalogEntry>();

	get size(): number {
		return this.entries.size;
	}

	get(id: string): CatalogEntry | undefined {
		return this.entries.get(id);
	}

	isFresh(now = Date.now()): boolean {
		return this.at > 0 && now - this.at < CATALOG_CACHE_TTL_MS;
	}

	replace(entries: readonly CatalogEntry[]): void {
		this.entries.clear();
		for (const entry of entries) {
			this.entries.set(entry.id, entry);
		}
		this.at = Date.now();
	}

	clear(): void {
		this.entries.clear();
		this.at = 0;
	}
}
