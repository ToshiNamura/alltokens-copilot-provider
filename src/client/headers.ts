/**
 * Builds request headers for the AllTokens API.
 *
 * User-defined headers are applied last, but they can never replace the API key
 * or the JSON content type.
 */
export function buildRequestHeaders(
	apiKey: string,
	extraHeaders?: Readonly<Record<string, string>>,
	baseHeaders?: Readonly<Record<string, string>>,
): Record<string, string> {
	const headers: Record<string, string> = { ...baseHeaders, Authorization: `Bearer ${apiKey}` };
	for (const [name, value] of Object.entries(extraHeaders ?? {})) {
		const lower = name.toLowerCase();
		if (lower === 'authorization' || lower === 'content-type') {
			continue;
		}
		headers[name] = value;
	}
	return headers;
}
