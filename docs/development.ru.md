# Разработка и публикация

[English](development.en.md) | [Русский](development.ru.md) · [К README](../README.ru.md)

## Разработка

```powershell
npm ci                        # TypeScript, @types/vscode и vsce
npm run compile               # tsc -> out/
npm run watch                 # пересборка при изменении
npm test                      # сборка + headless-тесты
npm run package               # сборка + vsce -> dist/*.vsix
node test/run.cjs             # живой API: карточки, стриминг, tool calling, 402
python tools/make-branding.py # перегенерировать иконку и баннер
```

`npm test` запускает `test/models.cjs`, `test/commands.cjs`, `test/localize.cjs`,
`test/key-resolution.cjs`, `test/client.cjs`, `test/migration.cjs` и
`test/model-store.cjs` на собранном дереве `out/`. `test/run.cjs` требует
`ALLTOKENS_API_KEY` и сеть, поэтому в обычный прогон не входит.

Структура репозитория:

```
src/                    исходники TypeScript (consts, config, auth, i18n, client/, provider/, runtime/)
out/                    собранное расширение, генерируется tsc и не коммитится
resources/              иконка и страницы гайда (en + ru)
docs/                   баннер, документация по возможностям и неполадкам (en + ru)
test/                   headless-тесты с подставным модулем vscode
tsconfig.json           параметры компилятора
vscode.proposed...d.ts  локальные типы для thinking- и data-частей ответа
```

## Публикация

Расширение публикуется в Visual Studio Marketplace под издателем `toshinamura`:
https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider

Разовая настройка:

1. Создайте издателя `toshinamura` на https://marketplace.visualstudio.com/manage
   (ID должен совпадать с `publisher` в `package.json`; идентификатор расширения
   будет `toshinamura.alltokens-copilot-provider`).
2. Создайте Personal Access Token в Azure DevOps со scope **Marketplace → Manage**
   и организацией **All accessible organizations**, затем сохраните его в
   `VSCE_PAT`.

Публикация:

```powershell
$env:VSCE_PAT = '<токен>'
npx vsce login toshinamura     # один раз на машине
npm run publish                # соберёт и опубликует версию из package.json

# или загрузка готового пакета
npx vsce publish --packagePath dist/alltokens-copilot-provider-0.8.0.vsix
```

Опубликованную версию нельзя заменить: перед каждой загрузкой поднимайте `version`
и обновляйте `CHANGELOG.md`. Чек-лист релиза: поднять версию, обновить
`CHANGELOG.md`, прогнать `npm test`, выполнить `npm run package`, поставить тег,
приложить VSIX к GitHub-релизу и загрузить тот же VSIX в Marketplace.
