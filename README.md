<p align="center">
  <img src="docs/banner.png" alt="AllTokens Copilot Provider" width="880">
</p>

<h1 align="center">AllTokens Copilot Provider</h1>

<p align="center">
  <img src="https://img.shields.io/badge/VS%20Code-%5E1.104-007ACC?style=for-the-badge&logo=visualstudiocode&logoColor=white" alt="VS Code" />
  <a href="https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider"><img src="https://img.shields.io/visual-studio-marketplace/v/toshinamura.alltokens-copilot-provider?style=for-the-badge&label=marketplace" alt="Marketplace version" /></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider"><img src="https://img.shields.io/visual-studio-marketplace/i/toshinamura.alltokens-copilot-provider?style=for-the-badge" alt="Installs" /></a>
  <img src="https://img.shields.io/badge/license-MIT-0070F3?style=for-the-badge" alt="License" />
</p>

<p align="center">
  English |
  <a href="https://github.com/ToshiNamura/alltokens-copilot-provider/blob/main/README.ru.md">Русский</a>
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
- **Readable model entries.** Each model shows its context and capability summary,
  the per-million price in the local picker, and — for routing models — a routing
  selector.
- **Your key, your bill.** The API key is never written to `settings.json` — it is
  read from the environment, the Windows user environment, or VS Code
  SecretStorage.

## Features

### Models from the live catalog

**AllTokens: Add Model** downloads `GET {baseUrl}/models`, lets you search by id,
name or capability, and stores the model with its real context window, output
limit, tool/vision flags and price. **AllTokens: Remove Model** removes one or
several at once — an empty list is a valid state.

The list is extension state, so it lives in the extension's own file rather than in
`settings.json`:

| OS | Path |
|---|---|
| Windows | `%APPDATA%\Code\User\globalStorage\toshinamura.alltokens-copilot-provider\models.json` |
| macOS | `~/Library/Application Support/Code/User/globalStorage/toshinamura.alltokens-copilot-provider/models.json` |
| Linux | `~/.config/Code/User/globalStorage/toshinamura.alltokens-copilot-provider/models.json` |

The file is versioned (`{"version": 1, "models": [...]}`), written atomically
(temp file + rename) and watched by every window, so adding a model in one window
refreshes the picker in the others. An unexpected JSON value is repaired by the
next write; the previous `alltokens.models` setting is imported once and then
removed. An entry keeps its id, name, limits, capability flags and price — the
catalog description is not stored, because it is never displayed.
**AllTokens: Open Models File** opens the file in the editor (and creates it when
it was deleted by hand).

### Informative picker entries

The picker and its tooltip are built like the DeepSeek provider's entries:

- `detail` — one line: `context · tools` (or `context · auto-routing` for routers);
- `tooltip` — context and output limits. Concrete models publish none, because the
  card renders the tooltip as its description block; the catalog description is not
  shown;
- `infoText.pricing` — input/output price per 1M tokens when the catalog provides it.
  The Copilot environment receives only the name and limits from a BYOK provider, so
  the price is visible in the local picker only;
- warning icon and "API key required" when no key is configured.

### Spending less on the same work

Two things keep a conversation from burning tokens it does not need:

- **Helper requests go cheap.** Copilot Chat asks the model for a chat title, a
  commit message, a branch name, rename suggestions, a todo list, progress messages,
  prompt categorisation and settings lookup. Those are formatting jobs, so the
  provider recognises them by their system prompt and sends
  `metadata.objective: cheapest` — the router then answers with the cheapest model
  that fits instead of the strong one you picked for the conversation. Only routing
  models can act on it (a concrete model ignores `metadata`); set
  `alltokens.utilityRequests` to `fastest` or `off` to change it.
- **The context indicator counts every part.** Tool calls, tool results and images
  contribute to `provideTokenCount`, so the host knows how full the window really is
  instead of growing the prompt until the API refuses it. Images carry a fixed
  weight, because byte size says nothing about visual tokens.

The log shows what each turn cost:
`stream finished model=alltokens/auto routed=openai/gpt-5.4-mini finish=stop completion_tokens=812 prompt_tokens=15420 cached=12000 (78%)`.
A high `cached` share means the stable prefix is being billed at the cheaper cached
rate; a low one usually means the system prompt changes between turns.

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

### AllTokens routing parameters

Models such as `alltokens/auto`, `alltokens/auto-code`, `alltokens/pareto-code` and
`alltokens/free` are routing models: they pick a concrete model per request. They
are exposed by default, so a fresh install already has the objective selector.
The [AllTokens parameter reference](https://docs.alltokens.ru/concepts/parameters/)
exposes that choice through a `metadata` object, which the extension forwards as-is:

```jsonc
// settings.json
"alltokens.metadata": {
	"objective": "cheapest",              // cheapest | fastest | reliable | balanced
	"allowed_models": ["openai/*"],        // whitelist the router may pick from
	"blocked_models": ["google/*"],        // blacklist
	"provider_policy": { }                 // passed to AllTokens unchanged
}
```

- A per-model `alltokens.models[].metadata` object overrides the global one field by
  field, so one entry can use `fastest` while the rest stay on `cheapest`.
- Routing models also show a **Thinking level** selector in the model panel (the
  same `reasoningEffort` mechanism Copilot uses): **Low**, **Medium**, **High**,
  **Max**. The choice applies to the current session only; without it the router
  uses `alltokens.metadata`. The levels map to AllTokens objectives:
  `low → cheapest`, `medium → fastest`, `high → balanced`, `max → reliable`.
- **AllTokens: Set Thinking Level** changes the same value from the Command
  Palette, for hosts that do not render a per-model panel for third-party vendors.
  It writes `alltokens.metadata.objective` and leaves the other keys untouched.
- The model card of a routing model shows `auto-routing`; concrete models show no
  description, only the context/tools line and the price card.
- The selector is published only for routing models: AllTokens accepts `metadata`
  on a concrete model but does not route it (verified: `openai/gpt-6-luna` with
  `objective: cheapest` still answers from `openai/gpt-6-luna`), so a control there
  would be a placebo.
- Invalid values (an unknown `objective`, empty lists, a non-object
  `provider_policy`) are dropped instead of being sent.
- Unknown keys are forwarded, so new platform options work without a release.
- Every request logs the model the router actually used:
  `stream finished model=alltokens/auto routed=openai/gpt-5.4-mini via OpenAI finish=stop`.

## Installation

Install from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider):
open **Extensions** (`Ctrl+Shift+X`), search for **AllTokens Copilot Provider** and
click **Install**, or run:

```powershell
code --install-extension toshinamura.alltokens-copilot-provider
```

### From source

```powershell
npm ci
npm run package
code --install-extension dist/alltokens-copilot-provider-0.4.0.vsix --force
```

Building needs Node.js 22 or newer. After a side-loaded VSIX, reload the window
(`Developer: Reload Window`): local builds are not code-signed, so VS Code may ask
you to confirm the publisher.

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
| **AllTokens: Set Thinking Level** | Picks Low, Medium, High, Max or "as configured" and writes the matching `alltokens.metadata.objective`. |
| **AllTokens: Open Models File** | Opens `models.json` (the extension's own model list) in the editor; creates it if it is missing. |
| **AllTokens: Refresh Models** | Re-reads the catalog and re-publishes the picker entries. |
| **AllTokens: Show Logs** | Opens the `AllTokens` output channel. |
| **AllTokens: Open Guide** | Opens the walkthrough. |

## Settings

| Setting | Default | Description |
|---|---|---|
| `alltokens.baseUrl` | `https://api.alltokens.ru/api/v1` | OpenAI-compatible API base URL. |
| `alltokens.models` | routing models | **Legacy.** Imported once into the extension's `models.json` and then removed from settings. Use **AllTokens: Add Model** / **AllTokens: Remove Model** — the file lives in the extension's global storage folder. |
| `alltokens.requestTimeoutMs` | `180000` | Inactivity timeout: aborts only when the model sends nothing for this long. Long streams are not cut. |
| `alltokens.maxOutputTokens` | `0` | `max_tokens` sent for every model. `0` sends no limit and lets the model decide. |
| `alltokens.subagentTools` | `allow` | `allow` forwards `task` and `search_code_subagent`, so delegation works. `hide` drops them when an agent definition keeps asking for a model id that does not exist. |
| `alltokens.modelAliases` | `{}` | Extra model ids to publish, mapped to a configured id, for example `{"deepseek-v4-pro": "deepseek/deepseek-v4-pro-0813"}`. |
| `alltokens.exposeModelAliases` | `false` | Also publish a short id for every model so agent definitions like `gpt-6-luna` resolve. Off by default: VS Code lists every entry of a third-party provider, so aliases would duplicate models in the picker. |
| `alltokens.metadata` | `{}` | AllTokens routing metadata sent with every request: `objective`, `allowed_models`, `blocked_models`, `provider_policy`. |
| `alltokens.utilityRequests` | `cheapest` | Objective for Copilot's own helper requests (chat titles, commit messages, branch names, rename suggestions, todo tracker, progress messages, prompt categorisation). Routing models answer them with the cheap end of the catalogue instead of the model you picked for the conversation. `fastest` prefers latency, `off` keeps the configured objective. |
| `alltokens.requestHeaders` | `{}` | Extra HTTP headers sent with chat and catalog requests (proxies, routing). |
| `alltokens.apiKey` | `""` | Fallback key, used only when no other source is set. |

## Troubleshooting

| Symptom | What to check |
|---|---|
| `HTTP 401 Invalid API key` | The key is missing or wrong — run **AllTokens: Set API Key**, or check `ALLTOKENS_API_KEY`. |
| `HTTP 402 Insufficient balance` | Paid models need a positive AllTokens balance; `:free` models work at zero cost. AllTokens sometimes labels this body `invalid_request` — the status is the cause. |
| A new `ALLTOKENS_API_KEY` has no effect | Quit and start VS Code again: the extension host keeps the environment of the shell that launched VS Code, and a window reload reuses it. The log then warns that the running value differs from the Windows user environment, with both keys shown as `sha256` fingerprints. |
| `BYOK models are disabled by policy` | This comes from the Copilot agent host, not from the extension: VS Code disables BYOK when it cannot fetch a Copilot token (the log shows `CAPI models request failed: 403 forbidden`). Sign out of GitHub in VS Code and sign in again, or check the Copilot plan.
| Model is missing from the picker | The model list is empty by default — add one with **AllTokens: Add Model**. |
| Price or description is missing | The catalog did not return it; run **AllTokens: Refresh Models**. |
| Answer stops mid-sentence at a round number | An output limit is configured: set `alltokens.maxOutputTokens` to `0` (default) and remove `maxOutputTokens` from the model entry in `alltokens.models`. The extension then sends no `max_tokens` and the model decides. |
| A request fails | Open **AllTokens: Show Logs** — it contains the URL, status and response body. |
| The answer stops with no error | The log now ends each request with `stream finished ... finish=... completion_tokens=...`. `finish=length` means a limit was hit, a timeout names the idle gap, and an in-stream provider error is reported instead of being dropped. |
| The agent repeats the same tool call forever | The requested model id does not resolve. Agent definitions use short ids (`gpt-6-luna`) while the catalog id is prefixed (`openai/gpt-6-luna`); each configured model is therefore also published under its short id. If a definition asks for a different name, add it to `alltokens.modelAliases`, or set `alltokens.subagentTools` to `hide`. |

## Development

```powershell
npm ci                        # TypeScript, @types/vscode and vsce
npm run compile               # tsc -> out/
npm run watch                 # rebuild on change
npm test                      # compile + headless tests
npm run package               # compile + vsce -> dist/*.vsix
node test/run.cjs             # live API: model info, streaming, tool calling, 402
python tools/make-branding.py # regenerate icon and banner
```

`npm test` runs `test/models.cjs`, `test/commands.cjs`, `test/localize.cjs`,
`test/key-resolution.cjs`, `test/client.cjs` and `test/migration.cjs` against the
compiled `out/` tree. `test/run.cjs` needs `ALLTOKENS_API_KEY` and network access,
so it is not part of the default suite.

Repository layout:

```
src/                    TypeScript sources (consts, config, auth, i18n, client/, provider/, runtime/)
out/                    compiled extension, generated by tsc and not committed
resources/              icon and walkthrough pages (en + ru)
docs/                   repository banner
test/                   headless tests with a stubbed vscode module
tsconfig.json           compiler options
vscode.proposed...d.ts  local typings for the thinking and data response parts
```

## Publishing

The extension is published to the Visual Studio Marketplace under the
`toshinamura` publisher:
https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider

One-time setup:

1. Create the publisher `toshinamura` at
   https://marketplace.visualstudio.com/manage (it must match `publisher` in
   `package.json`; the extension ID will be
   `toshinamura.alltokens-copilot-provider`).
2. Create a Personal Access Token in Azure DevOps with **Marketplace → Manage**
   and **All accessible organizations**, then export it as `VSCE_PAT`.

Publish:

```powershell
$env:VSCE_PAT = '<token>'
npx vsce login toshinamura     # once per machine
npm run publish                # compiles, bumps nothing, publishes package.json version

# or upload an already built package
npx vsce publish --packagePath dist/alltokens-copilot-provider-0.4.0.vsix
```

A published version cannot be replaced: bump `version` and `CHANGELOG.md` before
every upload.

## Disclaimer

This is an unofficial extension. It is not affiliated with, endorsed by, or
sponsored by AllTokens or GitHub. Model names and prices belong to their owners.

## License

[MIT](LICENSE)
