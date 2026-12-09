![AllTokens Copilot Provider](docs/banner.png)

# AllTokens Copilot Provider

[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.104-007ACC?logo=visualstudiocode&logoColor=white)](https://code.visualstudio.com/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.3.2-0070f3.svg)](CHANGELOG.md)

Bring **AllTokens** models into GitHub Copilot Chat. The extension registers a
language model provider through the public `LanguageModelChatProvider` API and
talks to the OpenAI-compatible AllTokens endpoint (`{baseUrl}/chat/completions`).

Models are **not** shipped in the box: you add exactly the ones you need from the
live catalog, so the picker stays clean and nothing breaks when the catalog moves.

## Features

- **Add models from the live catalog** — search by id, name, or capability
  (tools / vision) and the extension stores the model with its real context and
  output limits.
- **Remove models** — multi-select cleanup, back to an empty list if you want.
- **Streaming** responses with thinking parts and token-usage reporting.
- **Tool calling** passed through end-to-end, so models work in agent mode.
- **No API key in settings required** — `ALLTOKENS_API_KEY` from the environment
  (including the Windows user environment, read through `HKCU\Environment`),
  SecretStorage, or a fallback setting.
- **Walkthrough** — *AllTokens: Open Guide* (`Get started with AllTokens`).
- **Localized UI** — English and Russian (`package.nls.json` / `package.nls.ru.json`),
  including commands, settings and walkthrough pages.

## Installation

Build the `.vsix` and install it:

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
code --install-extension dist/alltokens-copilot-provider-0.3.2.vsix --force
```

Then reload the window (`Developer: Reload Window`).

> The extension is installed locally and is not signed. VS Code may ask you to
> confirm the unknown publisher.

## Quick start

1. **AllTokens: Set API Key** — or set `ALLTOKENS_API_KEY`.
2. **AllTokens: Add Model** — pick a model, e.g. `meta/muse-ember-1.1:free`.
3. Open **Chat** and choose the model under **AllTokens**.

Prefer the guided tour: **AllTokens: Open Guide**.

## Commands

| Command | Description |
|---|---|
| **AllTokens: Add Model** | Loads `{baseUrl}/models` and adds the selected model to `alltokens.models`. |
| **AllTokens: Remove Model** | Multi-select removal of configured models. |
| **AllTokens: Set API Key** | Stores the key in VS Code SecretStorage. |
| **AllTokens: Clear API Key** | Removes the stored key. |
| **AllTokens: Test Connection** | Calls `GET /models` and reports the model count. |
| **AllTokens: Refresh Models** | Re-publishes the model list to the picker. |
| **AllTokens: Show Logs** | Opens the `AllTokens` output channel. |
| **AllTokens: Open Guide** | Opens the walkthrough. |

## API key

Resolution order:

1. `ALLTOKENS_API_KEY` in the extension host environment;
2. `ALLTOKENS_API_KEY` in the Windows user environment (`HKCU\Environment`);
3. VS Code SecretStorage (**AllTokens: Set API Key**);
4. `alltokens.apiKey` setting (fallback for automation).

## Settings

| Setting | Default | Description |
|---|---|---|
| `alltokens.baseUrl` | `https://api.alltokens.ru/api/v1` | OpenAI-compatible API base URL. |
| `alltokens.models` | `[]` | Configured models; managed by the add/remove commands. |
| `alltokens.requestTimeoutMs` | `180000` | Per-request timeout. |
| `alltokens.apiKey` | `""` | Fallback key, used only when no other source is set. |

## Localization

The UI follows the VS Code display language:

- `package.nls.json` — English (default);
- `package.nls.ru.json` — Russian;
- walkthrough pages are localized with `*.nls.ru.md` files;
- user-facing runtime messages (dialogs, quick picks) use the same language,
  falling back to English for unsupported locales.

## Notes and limitations

- Paid models return `HTTP 402 Insufficient balance` until the AllTokens account
  is topped up; `:free` models work at zero cost.
- The catalog call and chat requests need network access to `api.alltokens.ru`.
- The extension is a thin pass-through: system prompts and tools come from
  Copilot Chat, the model receives them as-is.
- This is an unofficial extension and is not affiliated with AllTokens.

## Development

```powershell
node test/models.cjs          # default-empty list, catalog mapping, add/remove helpers
node test/commands.cjs        # Add/Remove commands with a stubbed catalog
node test/key-resolution.cjs  # key resolution order
node test/localize.cjs        # nls coverage and runtime language selection
node test/run.cjs             # live API: streaming, tool calling, 402 handling
powershell -File build.ps1    # rebuild dist/*.vsix
python tools/make-branding.py # regenerate icon and banner
```

Repository layout:

```
out/extension.js        provider implementation (no build step)
resources/              icon and walkthrough pages (en + ru)
docs/                   repository banner
test/                   headless tests with a stubbed vscode module
build.ps1               packages the .vsix
```

## License

[MIT](LICENSE)
