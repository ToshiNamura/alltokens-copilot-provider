# Установка и быстрый старт

[English](install.en.md) | [Русский](install.ru.md) · [К README](../README.ru.md)

## Из Marketplace

Установите из [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider):
откройте **Extensions** (`Ctrl+Shift+X`), найдите **AllTokens Copilot Provider** и
нажмите **Install**, либо выполните:

```powershell
code --install-extension toshinamura.alltokens-copilot-provider
```

## Из исходников

```powershell
npm ci
npm run package
code --install-extension dist/alltokens-copilot-provider-0.8.0.vsix --force
```

Для сборки нужен Node.js 22 или новее. После установки локального VSIX
перезагрузите окно (`Developer: Reload Window`): локальная сборка не подписана,
поэтому VS Code может попросить подтвердить издателя.

## Быстрый старт

1. **AllTokens: Задать API-ключ** — или задайте `ALLTOKENS_API_KEY`.
2. **AllTokens: Добавить модель** — например, `meta/muse-ember-1.1:free`.
3. Откройте **Chat** и выберите модель в группе **AllTokens**.

То же самое есть в гайде: **AllTokens: Открыть руководство**.
