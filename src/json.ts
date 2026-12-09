/** JSON.stringify that always returns a string, even for cyclic input. */
export function safeStringify(value: unknown): string {
	try {
		return JSON.stringify(value ?? {});
	} catch {
		return '{}';
	}
}

/** Human-readable message for an unknown thrown value. */
export function errorMessage(error: unknown): string {
	if (error instanceof Error) {
		return error.message;
	}
	return String(error);
}
