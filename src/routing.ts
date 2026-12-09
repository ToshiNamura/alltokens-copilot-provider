/**
 * AllTokens routing metadata.
 *
 * The platform accepts an OpenAI-compatible `metadata` object (or `extra_body`)
 * with `objective`, `allowed_models`, `blocked_models` and `provider_policy`.
 * Unknown keys are forwarded unchanged so newer platform options keep working
 * without an extension release.
 */

export const ROUTING_OBJECTIVES = ['cheapest', 'fastest', 'reliable', 'balanced'] as const;

export interface RoutingMetadata {
	objective?: (typeof ROUTING_OBJECTIVES)[number];
	allowed_models?: string[];
	blocked_models?: string[];
	provider_policy?: Record<string, unknown>;
	[key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeStringList(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) {
		return undefined;
	}
	const items = value
		.filter((item): item is string => typeof item === 'string')
		.map(item => item.trim())
		.filter(Boolean);
	return items.length > 0 ? items : undefined;
}

/** Validates raw user input; invalid entries are dropped instead of sent. */
export function normalizeMetadata(raw: unknown): RoutingMetadata {
	if (!isRecord(raw)) {
		return {};
	}
	const metadata: RoutingMetadata = {};
	for (const [key, value] of Object.entries(raw)) {
		if (value === undefined || value === null) {
			continue;
		}
		if (key === 'objective') {
			const objective = typeof value === 'string' ? value.trim() : '';
			if ((ROUTING_OBJECTIVES as readonly string[]).includes(objective)) {
				metadata.objective = objective as RoutingMetadata['objective'];
			}
			continue;
		}
		if (key === 'allowed_models' || key === 'blocked_models') {
			const list = normalizeStringList(value);
			if (list) {
				metadata[key] = list;
			}
			continue;
		}
		if (key === 'provider_policy') {
			if (isRecord(value)) {
				metadata.provider_policy = value;
			}
			continue;
		}
		metadata[key] = value;
	}
	return metadata;
}

/** Per-model metadata wins over the global setting field by field. */
export function mergeMetadata(
	base: RoutingMetadata,
	override: RoutingMetadata,
): RoutingMetadata {
	return { ...base, ...override };
}

export function isEmptyMetadata(metadata: RoutingMetadata): boolean {
	return Object.keys(metadata).length === 0;
}
