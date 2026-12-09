/** Vendor id used by the `languageModelChatProviders` contribution and `lm.registerLanguageModelChatProvider`. */
export const VENDOR = 'alltokens';

/** VS Code configuration section for every setting of this extension. */
export const CONFIG_SECTION = 'alltokens';

/** SecretStorage key written by "AllTokens: Set API Key". */
export const API_KEY_SECRET = 'alltokens.apiKey';

/** Environment variable checked before SecretStorage. */
export const API_KEY_ENV = 'ALLTOKENS_API_KEY';

export const DEFAULT_BASE_URL = 'https://api.alltokens.ru/api/v1';

export const DEFAULT_MAX_OUTPUT_TOKENS = 32000;

export const DEFAULT_CONTEXT_WINDOW = 128000;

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

// VS Code's internal LanguageModelChatMessageRole.System is not exposed in @types/vscode.
export const LANGUAGE_MODEL_CHAT_SYSTEM_ROLE = 3;

export const DEFAULT_CHARS_PER_TOKEN = 4;

export const MIN_CHARS_PER_TOKEN = 2;

export const MAX_CHARS_PER_TOKEN = 8;
