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
- **Spending stays under control.** Copilot's own helper requests (titles, commit
  messages, progress messages) are routed to the cheap end of the catalogue, and
  the context indicator counts every part, so the prompt stops growing before the
  API refuses it.
- **Your key, your bill.** The API key is never written to `settings.json` — it is
  read from the environment, the Windows user environment, or VS Code
  SecretStorage.

## Install

Install from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider),
or run:

```powershell
code --install-extension toshinamura.alltokens-copilot-provider
```

Then:

1. **AllTokens: Set API Key** — or set `ALLTOKENS_API_KEY`.
2. **AllTokens: Add Model** — pick a model, for example `meta/muse-ember-1.1:free`.
3. Open **Chat** and choose the model under **AllTokens**.

## Documentation

| Document | What is inside |
|---|---|
| [Features](docs/features.en.md) | Live catalog, the `models.json` file, picker entries, token savings, streaming, key handling, localization. |
| [Routing parameters](docs/routing.en.md) | `metadata` for `alltokens/*` routers: `objective`, model filters, the thinking-level selector. |
| [Installation and quick start](docs/install.en.md) | Marketplace and from-source install, first run. |
| [Commands and settings](docs/settings.en.md) | Every command and every `alltokens.*` setting. |
| [Troubleshooting](docs/troubleshooting.en.md) | 401/402, `BYOK models are disabled by policy`, a stale key, truncated answers, looping agents. |
| [Development and publishing](docs/development.en.md) | Build scripts, test suite, repository layout, Marketplace release steps. |
| [Changelog](CHANGELOG.md) | Release notes. |

## Disclaimer

This is an unofficial extension. It is not affiliated with, endorsed by, or
sponsored by AllTokens or GitHub. Model names and prices belong to their owners.

## License

[MIT](LICENSE)
