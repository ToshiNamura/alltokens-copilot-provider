# Installation and quick start

[English](install.en.md) | [Русский](install.ru.md) · [Back to README](../README.md)

## From the Marketplace

Install from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider):
open **Extensions** (`Ctrl+Shift+X`), search for **AllTokens Copilot Provider** and
click **Install**, or run:

```powershell
code --install-extension toshinamura.alltokens-copilot-provider
```

## From source

```powershell
npm ci
npm run package
code --install-extension dist/alltokens-copilot-provider-0.8.0.vsix --force
```

Building needs Node.js 22 or newer. After a side-loaded VSIX, reload the window
(`Developer: Reload Window`): local builds are not code-signed, so VS Code may ask
you to confirm the publisher.

## Quick start

1. **AllTokens: Set API Key** — or set `ALLTOKENS_API_KEY`.
2. **AllTokens: Add Model** — pick a model, for example `meta/muse-ember-1.1:free`.
3. Open **Chat** and choose the model under **AllTokens**.

The same flow is available as a walkthrough: **AllTokens: Open Guide**.
