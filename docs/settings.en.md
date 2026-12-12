# Commands and settings

[English](settings.en.md) | [Русский](settings.ru.md) · [Back to README](../README.md)

## Commands

| Command | Description |
|---|---|
| **AllTokens: Add Model** | Loads the catalog and adds the selected model to the model file. |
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
| `alltokens.metadata` | `{}` | AllTokens routing metadata sent with every request: `objective`, `allowed_models`, `blocked_models`, `provider_policy`. See [routing parameters](routing.en.md). |
| `alltokens.utilityRequests` | `cheapest` | Objective for Copilot's own helper requests (chat titles, commit messages, branch names, rename suggestions, todo tracker, progress messages, prompt categorisation). Routing models answer them with the cheap end of the catalogue instead of the model you picked for the conversation. `fastest` prefers latency, `off` keeps the configured objective. |
| `alltokens.requestHeaders` | `{}` | Extra HTTP headers sent with chat and catalog requests (proxies, routing). |
| `alltokens.apiKey` | `""` | Fallback key, used only when no other source is set. |

## Model file

`alltokens.models` is read only while `models.json` does not exist yet. Editing the
file by hand is supported: the picker refreshes as soon as it changes. See
[Models from the live catalog](features.en.md#models-from-the-live-catalog) for the
paths and the entry shape.
