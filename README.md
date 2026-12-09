<p align="center">
  <img src="docs/banner.png" alt="AllTokens Copilot Provider" width="880">
</p>

<h1 align="center">AllTokens Copilot Provider</h1>

<p align="center">
  <img src="https://img.shields.io/badge/VS%20Code-%5E1.104-007ACC?style=for-the-badge&logo=visualstudiocode&logoColor=white" alt="VS Code" />
  <img src="https://img.shields.io/badge/version-0.3.3-0070F3?style=for-the-badge" alt="Version" />
  <img src="https://img.shields.io/badge/license-MIT-0070F3?style=for-the-badge" alt="License" />
</p>

<p align="center">
  English |
  <a href="README.ru.md">Русский</a>
</p>

**Pick AllTokens models from the Copilot Chat model picker — and keep everything Copilot already gives you.**

No new sidebar, no new chat UI. Add the models you need from the live AllTokens
catalog, and they show up next to the built-in models with streaming, tool
calling and agent mode intact.

## Why this extension?

- **Copilot stays Copilot.** The extension registers a language model provider
  through the public `LanguageModelChatProvider` API; the chat UI, agents, tools
  and instructions you already use stay exactly as they are.
- **You choose the models.** Nothing is hard-coded: add or remove models from the
  live AllTokens catalog (`470+ models`) and the picker follows.
- **Readable model entries.** Each model shows a catalog description, context and
  output limits, tool/vision support, and the per-million price from the catalog.
- **Your key, your bill.** The API key is never written to `settings.json` — it is
  read from the environment, the Windows user environment, or VS Code
  SecretStorage.

## Features

### Models from the live catalog

**AllTokens: Add Model** downloads `GET {baseUrl}/models`, lets you search by id,
name or capability, and stores the model with its real context window, output
limit, tool/vision flags and price. **AllTokens: Remove Model** removes one or
several at once — an empty list is a valid state.

### Informative picker entries

The picker and its tooltip are built like the DeepSeek provider's entries:

- `detail` — the catalog description (RU UI) or `context · tools` summary;
- `tooltip` — model id, description, context/output limits, tools, vision and the
  active endpoint;
- `infoText.pricing` — input/output price per 1M tokens when the catalog provides it;
- warning icon and "API key required" when no key is configured.

### Streaming, thinking and tools

Responses are streamed over SSE: text deltas, `reasoning_content` thinking parts,
tool calls and tool results, plus token usage so the context indicator stays
accurate. Tool calling is passed through, so agent mode works.

### Key handling

1. `ALLTOKENS_API_KEY` in the extension host environment;
2. `ALLTOKENS_API_KEY` in the Windows user environment (`HKCU\Environment`) —
   picked up without restarting VS Code;
3. VS Code SecretStorage (**AllTokens: Set API Key**);
4. `alltokens.apiKey` setting (automation fallback).

### Localized UI

English and Russian (`package.nls.json` / `package.nls.ru.json`), including
commands, settings and walkthrough pages. Unsupported display languages fall back
to English.

## Installation

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
code --install-extension dist/alltokens-copilot-provider-0.3.3.vsix --force
```

Reload the window (`Developer: Reload Window`). The extension is installed locally
and is not code-signed, so VS Code may ask you to confirm the publisher.

## Quick start

1. **AllTokens: Set API Key** — or set `ALLTOKENS_API_KEY`.
2. **AllTokens: Add Model** — pick a model, for example `meta/muse-ember-1.1:free`.
3. Open **Chat** and choose the model under **AllTokens**.

The same flow is available as a walkthrough: **AllTokens: Open Guide**.

## Commands

| Command | Description |
|---|---|
| **AllTokens: Add Model** | Loads the catalog and adds the selected model to `alltokens.models`. |
| **AllTokens: Remove Model** | Multi-select removal of configured models. |
| **AllTokens: Set API Key** | Stores the key in VS Code SecretStorage. |
| **AllTokens: Clear API Key** | Removes the stored key. |
| **AllTokens: Test Connection** | Calls `GET /models` and reports the model count. |
| **AllTokens: Refresh Models** | Re-reads the catalog and re-publishes the picker entries. |
| **AllTokens: Show Logs** | Opens the `AllTokens` output channel. |
| **AllTokens: Open Guide** | Opens the walkthrough. |

## Settings

| Setting | Default | Description |
|---|---|---|
| `alltokens.baseUrl` | `https://api.alltokens.ru/api/v1` | OpenAI-compatible API base URL. |
| `alltokens.models` | `[]` | Configured models; managed by the add/remove commands. |
| `alltokens.requestTimeoutMs` | `180000` | Per-request timeout. |
| `alltokens.apiKey` | `""` | Fallback key, used only when no other source is set. |

## Troubleshooting

| Symptom | What to check |
|---|---|
| `HTTP 401 Invalid API key` | The key is missing or wrong — run **AllTokens: Set API Key**, or check `ALLTOKENS_API_KEY`. |
| `HTTP 402 Insufficient balance` | Paid models need a positive AllTokens balance; `:free` models work at zero cost. |
| Model is missing from the picker | The model list is empty by default — add one with **AllTokens: Add Model**. |
| Price or description is missing | The catalog did not return it; run **AllTokens: Refresh Models**. |
| A request fails | Open **AllTokens: Show Logs** — it contains the URL, status and response body. |

## Development

```powershell
node test/models.cjs          # empty default list, catalog mapping, add/remove helpers
node test/commands.cjs        # Add/Remove commands with a stubbed catalog
node test/key-resolution.cjs  # key resolution order
node test/localize.cjs        # nls coverage and runtime language selection
node test/run.cjs             # live API: model info, streaming, tool calling, 402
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

## Disclaimer

This is an unofficial extension. It is not affiliated with, endorsed by, or
sponsored by AllTokens or GitHub. Model names and prices belong to their owners.

## License

[MIT](LICENSE)
