import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type vscode from 'vscode';
import { MODEL_STORE_FILE, MODEL_STORE_VERSION } from './consts';
import { errorMessage } from './json';
import { logger } from './logger';
import type { StoredModel } from './types';

/**
 * The model list is owned by the extension and kept in its own file under
 * `globalStorageUri`, not in `settings.json`.
 *
 * `settings.json` is for user preferences and is synchronised between machines; the
 * list is extension state that the Add/Remove commands rewrite on every change, so
 * it lives next to the catalog cache instead of polluting the user's settings.
 */
interface ModelStoreDocument {
	readonly version: number;
	readonly models: StoredModel[];
}

let storeDir: string | undefined;
let storeDirUri: vscode.Uri | undefined;
let storeFile: string | undefined;
let cached: { readonly models: StoredModel[]; readonly stamp: string } | undefined;

function validModel(entry: unknown): entry is StoredModel {
	return Boolean(entry) && typeof entry === 'object' && typeof (entry as { id?: unknown }).id === 'string';
}

/**
 * The catalog description is not shown anywhere and only bloats the file, so it is
 * dropped on every read and write — a list saved by an earlier version is cleaned
 * the next time it is touched.
 */
function withoutDescription(model: StoredModel): StoredModel {
	if (!('description' in model)) {
		return { ...model };
	}
	const { description: _dropped, ...rest } = model as StoredModel & { description?: unknown };
	return { ...rest };
}

/** Points the store at `<globalStorage>/models.json`; no-op without a storage folder. */
export function configureModelStore(context: vscode.ExtensionContext | undefined): void {
	const uri = context?.globalStorageUri;
	if (!uri || typeof uri.fsPath !== 'string' || !uri.fsPath) {
		storeDir = undefined;
		storeDirUri = undefined;
		storeFile = undefined;
		cached = undefined;
		return;
	}
	storeDir = uri.fsPath;
	storeDirUri = uri;
	storeFile = join(uri.fsPath, MODEL_STORE_FILE);
	cached = undefined;
	try {
		mkdirSync(uri.fsPath, { recursive: true });
	} catch (error) {
		logger.warn(`Model store folder is not writable: ${errorMessage(error)}`);
	}
}

/** Absolute path of `models.json`, or undefined when the folder is unknown. */
export function getModelStorePath(): string | undefined {
	return storeFile;
}

/** Folder that holds `models.json`; used to watch the file across windows. */
export function getModelStoreFolderUri(): vscode.Uri | undefined {
	return storeDirUri;
}

/** Whether the extension already owns a model file. */
export function hasModelStore(): boolean {
	return Boolean(storeFile) && existsSync(storeFile as string);
}

function stamp(file: string): string | undefined {
	try {
		const stat = statSync(file);
		return `${stat.mtimeMs}:${stat.size}`;
	} catch {
		return undefined;
	}
}

interface ParsedDocument {
	readonly models: StoredModel[];
	readonly withDescription: boolean;
}

/** Reads and validates `models.json` without touching the cache. */
function parseDocument(file: string): ParsedDocument {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(file, 'utf8'));
	} catch (error) {
		logger.error(`Reading ${file} failed: ${errorMessage(error)}`);
		return { models: [], withDescription: false };
	}
	const document: Partial<ModelStoreDocument> = parsed && typeof parsed === 'object'
		? (parsed as Partial<ModelStoreDocument>)
		: {};
	if (Array.isArray(document.models) && document.version !== MODEL_STORE_VERSION) {
		logger.warn(`${file} has version ${String(document.version)}, expected ${MODEL_STORE_VERSION}`);
	}
	if (!Array.isArray(document.models)) {
		return { models: [], withDescription: false };
	}
	const valid = document.models.filter(validModel);
	return {
		models: valid.map(withoutDescription),
		withDescription: valid.some(model => 'description' in model),
	};
}

/** Whether the file still holds catalog descriptions from an older version. */
export function modelsHaveDescriptions(): boolean {
	return Boolean(storeFile) && existsSync(storeFile as string)
		? parseDocument(storeFile as string).withDescription
		: false;
}

/**
 * Models stored on disk; an absent or unreadable file yields no models.
 *
 * A corrupt file must not take the picker down, so it is reported and treated as
 * empty until the next write replaces it.
 */
export function readModels(): StoredModel[] {
	if (!storeFile) {
		return [];
	}
	const current = stamp(storeFile);
	if (!current) {
		cached = undefined;
		return [];
	}
	if (cached && cached.stamp === current) {
		return cached.models.map(model => ({ ...model }));
	}
	const { models } = parseDocument(storeFile);
	cached = { models, stamp: current };
	return models.map(model => ({ ...model }));
}

/**
 * Replaces the stored list: temp file, then rename, so a crash mid-write cannot
 * leave a truncated `models.json` behind.
 */
export function writeModels(models: readonly StoredModel[]): void {
	if (!storeFile || !storeDir) {
		throw new Error('Model store is not configured: no extension storage folder is available');
	}
	mkdirSync(storeDir, { recursive: true });
	const document: ModelStoreDocument = {
		version: MODEL_STORE_VERSION,
		models: models.filter(validModel).map(withoutDescription),
	};
	const payload = `${JSON.stringify(document, null, '\t')}\n`;
	const temporary = `${storeFile}.tmp`;
	writeFileSync(temporary, payload, 'utf8');
	renameSync(temporary, storeFile);
	cached = undefined;
}
