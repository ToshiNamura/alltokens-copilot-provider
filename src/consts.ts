import type { StoredModel } from './types';

/** Vendor id used by the `languageModelChatProviders` contribution and `lm.registerLanguageModelChatProvider`. */
export const VENDOR = 'alltokens';

/**
 * Brand prefix of the default routing models.
 *
 * The picker lists third-party models next to built-in Copilot ones, so every
 * AllTokens-owned entry names its origin up front; catalog models already carry the
 * provider prefix from the catalog (`OpenAI: GPT-6.3 Astra`).
 */
export const ROUTING_NAME_PREFIX = 'AllTokens: ';

/**
 * Routing models exposed when `alltokens.models` has never been configured.
 * They pick a concrete model per request, so they also carry the objective selector.
 */
export const DEFAULT_ROUTING_MODELS: readonly StoredModel[] = [
	{
		id: 'alltokens/auto',
		name: `${ROUTING_NAME_PREFIX}Auto Router`,
		contextWindow: 2000000,
		toolCalling: true,
		vision: true,
	},
	{
		id: 'alltokens/auto-code',
		name: `${ROUTING_NAME_PREFIX}Auto Code`,
		contextWindow: 2000000,
		toolCalling: true,
		vision: true,
	},
	{
		id: 'alltokens/pareto-code',
		name: `${ROUTING_NAME_PREFIX}Pareto Code Router`,
		contextWindow: 2000000,
		toolCalling: true,
		vision: false,
	},
	{
		id: 'alltokens/free',
		name: `${ROUTING_NAME_PREFIX}Free Models Router`,
		contextWindow: 200000,
		toolCalling: true,
		vision: true,
	},
];

/** memento key: routing models are seeded once, so a later removal sticks. */
export const ROUTING_SEED_STATE_KEY = 'alltokens.seededRoutingModels';

/** Model list owned by the extension, stored in `globalStorageUri`. */
export const MODEL_STORE_FILE = 'models.json';

/** Schema version of `models.json`, so a future format can be migrated. */
export const MODEL_STORE_VERSION = 1;

/** VS Code configuration section for every setting of this extension. */
export const CONFIG_SECTION = 'alltokens';

/** SecretStorage key written by "AllTokens: Set API Key". */
export const API_KEY_SECRET = 'alltokens.apiKey';

/** Environment variable checked before SecretStorage. */
export const API_KEY_ENV = 'ALLTOKENS_API_KEY';

export const DEFAULT_BASE_URL = 'https://api.alltokens.ru/api/v1';

export const DEFAULT_CONTEXT_WINDOW = 128000;

/**
 * Output budget published to the picker when neither the catalog nor the user
 * configures one: a quarter of the context window, clamped to a realistic range.
 */
export const MAX_DERIVED_OUTPUT_TOKENS = 65536;

export const MIN_DERIVED_OUTPUT_TOKENS = 1024;

/** Output cap the extension used to invent before 0.4.1; only used for migration. */
export const LEGACY_DEFAULT_MAX_OUTPUT_TOKENS = 32000;

export const DEFAULT_REQUEST_TIMEOUT_MS = 180000;

export const CATALOG_TIMEOUT_MS = 30000;

export const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;

export const API_KEY_CACHE_TTL_MS = 5000;

/** Mime type of the data part Copilot Chat reads for token usage. */
export const USAGE_MIME = 'usage';

/** Walkthrough opened by "AllTokens: Open Guide". */
export const WALKTHROUGH_ID = 'local.alltokens-copilot-provider#alltokens.gettingStarted';

/** Extension whose activation refreshes the picker once Copilot Chat is ready. */
export const COPILOT_CHAT_EXTENSION_ID = 'github.copilot-chat';

/** Model family reported to the picker for every configured model. */
export const MODEL_FAMILY = 'alltokens';

export const MODEL_VERSION = '1.0.0';

/** Ids such as `alltokens/auto` are routing models: they pick a model per request. */
export const ROUTING_MODEL_PREFIX = 'alltokens/';

// VS Code's internal LanguageModelChatMessageRole.System is not exposed in @types/vscode.
export const LANGUAGE_MODEL_CHAT_SYSTEM_ROLE = 3;

/**
 * Tools that delegate work to a subagent. They require a model hosted by GitHub, so
 * with a BYOK model every call fails with "400 The requested model is not supported"
 * and the agent keeps retrying the same call instead of doing the work itself.
 */
export const SUBAGENT_TOOL_NAMES: readonly string[] = ['task', 'search_code_subagent'];

export const DEFAULT_CHARS_PER_TOKEN = 4;

/** Fixed weight of one image part: its byte size says nothing about visual tokens. */
export const IMAGE_PART_TOKENS = 384;

export const MIN_CHARS_PER_TOKEN = 2;

export const MAX_CHARS_PER_TOKEN = 8;
