<p align="center">
  <img src="docs/banner.png" alt="AllTokens Copilot Provider" width="880">
</p>

<h1 align="center">AllTokens Copilot Provider</h1>

<p align="center">
  <img src="https://img.shields.io/badge/VS%20Code-%5E1.104-007ACC?style=for-the-badge&logo=visualstudiocode&logoColor=white" alt="VS Code" />
  <a href="https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider"><img src="https://img.shields.io/visual-studio-marketplace/v/toshinamura.alltokens-copilot-provider?style=for-the-badge&label=marketplace" alt="Версия в Marketplace" /></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider"><img src="https://img.shields.io/visual-studio-marketplace/i/toshinamura.alltokens-copilot-provider?style=for-the-badge" alt="Установки" /></a>
  <img src="https://img.shields.io/badge/license-MIT-0070F3?style=for-the-badge" alt="Лицензия" />
</p>

<p align="center">
  <a href="https://github.com/ToshiNamura/alltokens-copilot-provider/blob/main/README.md">English</a> |
  Русский
</p>

**Выбирайте модели AllTokens прямо в списке моделей Copilot Chat — и сохраняйте всё, что уже умеет Copilot.**

Никакой новой боковой панели и нового чата. Добавьте нужные модели из живого
каталога AllTokens, и они появятся рядом со встроенными — со стримингом, вызовом
инструментов и agent mode.

## Зачем это расширение

- **Copilot остаётся Copilot.** Расширение регистрирует провайдера моделей через
  публичный `LanguageModelChatProvider` API; интерфейс чата, агенты, инструменты
  и инструкции не меняются.
- **Модели выбираете вы.** Ничего не зашито: добавляйте и удаляйте модели из
  живого каталога AllTokens (470+ моделей), список в пикере обновится.
- **Понятные карточки моделей.** В локальном пикере видно сводку контекста и
  возможностей, цену за 1M токенов, а у routing-моделей — переключатель
  маршрутизации.
- **Ваш ключ — ваш счёт.** Ключ не пишется в `settings.json`: он берётся из
  переменной окружения, пользовательской переменной Windows или SecretStorage.

## Возможности

### Модели из живого каталога

**AllTokens: Добавить модель** загружает `GET {baseUrl}/models`, даёт поиск по id,
названию и возможностям и сохраняет модель с реальным контекстом, лимитом вывода,
флагами tools/vision и ценой. **AllTokens: Удалить модель** убирает одну или
несколько моделей — пустой список тоже допустим.

Список — это состояние расширения, поэтому он хранится в его собственном файле, а
не в `settings.json`:

| ОС | Путь |
|---|---|
| Windows | `%APPDATA%\Code\User\globalStorage\toshinamura.alltokens-copilot-provider\models.json` |
| macOS | `~/Library/Application Support/Code/User/globalStorage/toshinamura.alltokens-copilot-provider/models.json` |
| Linux | `~/.config/Code/User/globalStorage/toshinamura.alltokens-copilot-provider/models.json` |

Файл версионирован (`{"version": 1, "models": [...]}`), записывается атомарно
(временный файл + переименование) и отслеживается всеми окнами: модель, добавленная
в одном окне, появляется в пикере остальных. Повреждённое содержимое чинится
следующей записью; прежняя настройка `alltokens.models` импортируется один раз и
затем удаляется. В записи остаются id, название, лимиты, флаги возможностей и
цена — описание из каталога не сохраняется, потому что оно нигде не выводится.
Команда **AllTokens: Открыть файл моделей** открывает файл в редакторе (и создаёт
его, если файл удалили вручную).

### Информативные карточки в пикере

Отображение сделано по образцу провайдера DeepSeek:

- `detail` — одна строка: `контекст · инструменты` (у роутеров — `контекст · авто-выбор`);
- `tooltip` — лимиты контекста и вывода. У конкретных моделей его нет: карточка
  показывает tooltip как блок описания, а описание из каталога не выводится;
- `infoText.pricing` — цена входа и выхода за 1M токенов, если каталог её отдаёт.
  В среду Copilot от BYOK-провайдера приходят только название и лимиты, поэтому
  цена видна только в локальном пикере;
- значок предупреждения и «Нужен API-ключ», пока ключ не настроен.

### Меньше расходов на ту же работу

Две вещи не дают беседе тратить токены, которые ей не нужны:

- **Служебные запросы идут по дешёвому краю.** Copilot Chat отдельно просит
  заголовок чата, сообщение коммита, имя ветви, подсказки переименования, список
  задач, сообщения о прогрессе, категоризацию промптов и подбор настроек. Это
  оформительские задачи, поэтому провайдер узнаёт их по системному промпту и
  отправляет `metadata.objective: cheapest` — роутер отвечает самой дешёвой
  подходящей моделью вместо сильной, выбранной для беседы. Действует только на
  routing-модели (конкретная модель игнорирует `metadata`); изменить поведение
  можно настройкой `alltokens.utilityRequests` (`fastest` или `off`).
- **Индикатор контекста считает все части.** Вызовы инструментов, их результаты и
  изображения учитываются в `provideTokenCount`, поэтому хост знает реальную
  заполненность окна, а не наращивает промпт до отказа API. У изображения
  фиксированный вес: размер в байтах ничего не говорит о числе визуальных токенов.

В журнале видно, сколько стоил каждый ход:
`stream finished model=alltokens/auto routed=openai/gpt-5.4-mini finish=stop completion_tokens=812 prompt_tokens=15420 cached=12000 (78%)`.
Большая доля `cached` означает, что стабильный префикс оплачивается по льготному
тарифу; низкая — что системный промпт меняется между ходами.

### Стриминг, размышления и инструменты

Ответы приходят по SSE: текстовые дельты, thinking-части из `reasoning_content`,
вызовы инструментов и результаты, плюс расход токенов для индикатора контекста.
Tool calling передаётся как есть, поэтому работает agent mode.

### Работа с ключом

1. `ALLTOKENS_API_KEY` в окружении extension host;
2. `ALLTOKENS_API_KEY` в пользовательской среде Windows (`HKCU\Environment`) —
   подхватывается без перезапуска VS Code;
3. SecretStorage VS Code (**AllTokens: Задать API-ключ**);
4. настройка `alltokens.apiKey` (резервный вариант для автоматизации).

### Локализация

Английский и русский (`package.nls.json` / `package.nls.ru.json`), включая
команды, настройки и страницы гайда. Для остальных языков интерфейса — английский.

### Параметры маршрутизации AllTokens

Модели `alltokens/auto`, `alltokens/auto-code`, `alltokens/pareto-code` и
`alltokens/free` — routing-модели: они выбирают конкретную модель под запрос. Они
доступны по умолчанию, поэтому переключатель objective виден сразу после установки.
[Справочник параметров AllTokens](https://docs.alltokens.ru/concepts/parameters/)
управляет этим выбором через объект `metadata`, который расширение передаёт как есть:

```jsonc
// settings.json
"alltokens.metadata": {
	"objective": "cheapest",              // cheapest | fastest | reliable | balanced
	"allowed_models": ["openai/*"],        // белый список для роутера
	"blocked_models": ["google/*"],        // чёрный список
	"provider_policy": { }                 // передаётся в AllTokens без изменений
}
```

- `alltokens.models[].metadata` у конкретной модели перекрывает глобальный объект
  по полям: одна запись может работать с `fastest`, остальные — с `cheapest`.
- У routing-моделей в панели модели есть переключатель **Уровень размышления**
  (тот же `reasoningEffort`, которым пользуется Copilot): **Низкий**, **Средний**,
  **Высокий**, **Максимальный**. Выбор действует только в текущей сессии; без него
  роутер берёт значение из `alltokens.metadata`. Уровни соответствуют objective:
  `низкий → cheapest`, `средний → fastest`, `высокий → balanced`,
  `максимальный → reliable`.
- **AllTokens: Задать уровень размышления** меняет то же значение из палитры
  команд — для хостов, которые не рисуют панель конфигурации у сторонних
  провайдеров. Команда пишет `alltokens.metadata.objective`, остальные ключи не
  трогает.
- Карточка routing-модели показывает `авто-выбор`; у конкретных моделей описания
  нет — только строка контекста и инструментов плюс карточка цены.
- Переключатель публикуется только у routing-моделей: AllTokens принимает
  `metadata` у конкретной модели, но не маршрутизирует её (проверено:
  `openai/gpt-6-luna` с `objective: cheapest` всё равно отвечает из
  `openai/gpt-6-luna`), поэтому такой контрол был бы бутафорией.
- Некорректные значения (неизвестный `objective`, пустые списки, `provider_policy`
  не объект) отбрасываются, а не отправляются.
- Неизвестные ключи передаются, поэтому новые параметры платформы работают без
  обновления расширения.
- Каждый запрос пишет в журнал фактически выбранную модель:
  `stream finished model=alltokens/auto routed=openai/gpt-5.4-mini via OpenAI finish=stop`.

## Установка

Установите из [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider):
откройте **Extensions** (`Ctrl+Shift+X`), найдите **AllTokens Copilot Provider** и
нажмите **Install**, либо выполните:

```powershell
code --install-extension toshinamura.alltokens-copilot-provider
```

### Из исходников

```powershell
npm ci
npm run package
code --install-extension dist/alltokens-copilot-provider-0.4.0.vsix --force
```

Для сборки нужен Node.js 22 или новее. После установки локального VSIX
перезагрузите окно (`Developer: Reload Window`): локальная сборка не подписана,
поэтому VS Code может попросить подтвердить издателя.

## Быстрый старт

1. **AllTokens: Задать API-ключ** — или задайте `ALLTOKENS_API_KEY`.
2. **AllTokens: Добавить модель** — например, `meta/muse-ember-1.1:free`.
3. Откройте **Chat** и выберите модель в группе **AllTokens**.

То же самое есть в гайде: **AllTokens: Открыть руководство**.

## Команды

| Команда | Что делает |
|---|---|
| **AllTokens: Добавить модель** | Загружает каталог и добавляет выбранную модель в `alltokens.models`. |
| **AllTokens: Удалить модель** | Удаление нескольких моделей сразу. |
| **AllTokens: Задать API-ключ** | Сохраняет ключ в SecretStorage VS Code. |
| **AllTokens: Удалить API-ключ** | Удаляет сохранённый ключ. |
| **AllTokens: Проверить подключение** | Запрашивает `GET /models` и показывает количество моделей. |
| **AllTokens: Задать уровень размышления** | Выбирает «Низкий», «Средний», «Высокий», «Максимальный» или «как в настройках» и пишет соответствующий `alltokens.metadata.objective`. |
| **AllTokens: Открыть файл моделей** | Открывает `models.json` (собственный список моделей расширения) в редакторе; создаёт файл, если его нет. |
| **AllTokens: Обновить модели** | Перечитывает каталог и обновляет карточки в пикере. |
| **AllTokens: Показать логи** | Открывает канал `AllTokens`. |
| **AllTokens: Открыть руководство** | Открывает гайд. |

## Настройки

| Настройка | По умолчанию | Описание |
|---|---|---|
| `alltokens.baseUrl` | `https://api.alltokens.ru/api/v1` | Базовый URL OpenAI-совместимого API. |
| `alltokens.models` | routing-модели | **Устарело.** Один раз импортируется в `models.json` расширения и удаляется из настроек. Пользуйтесь **AllTokens: Добавить модель** / **AllTokens: Удалить модель** — файл лежит в папке глобального хранилища расширения. |
| `alltokens.requestTimeoutMs` | `180000` | Таймаут бездействия: прерывает запрос, только если модель молчит дольше. Длинные стримы не обрезаются. |
| `alltokens.maxOutputTokens` | `0` | `max_tokens` для всех моделей. `0` — лимит не передаётся, объём ответа определяет модель. |
| `alltokens.subagentTools` | `allow` | `allow` передаёт `task` и `search_code_subagent`, делегирование работает. `hide` убирает их, если определение агента просит несуществующий id модели. |
| `alltokens.modelAliases` | `{}` | Дополнительные id моделей для публикации, сопоставленные с настроенным id, например `{"deepseek-v4-pro": "deepseek/deepseek-v4-pro-0813"}`. |
| `alltokens.exposeModelAliases` | `false` | Публиковать короткий id для каждой модели, чтобы определения агентов вида `gpt-6-luna` резолвились. Выключено по умолчанию: VS Code показывает все записи стороннего провайдера, и алиасы дублировали бы модели в списке. |
| `alltokens.metadata` | `{}` | Метаданные маршрутизации AllTokens для каждого запроса: `objective`, `allowed_models`, `blocked_models`, `provider_policy`. |
| `alltokens.utilityRequests` | `cheapest` | Objective для служебных запросов самого Copilot (заголовки чатов, сообщения коммитов, имена ветвей, подсказки переименования, todo-трекер, сообщения о прогрессе, категоризация промптов). Routing-модели отвечают на них дешёвой частью каталога, а не моделью, выбранной для беседы. `fastest` — приоритет задержки, `off` — оставить настроенный objective. |
| `alltokens.requestHeaders` | `{}` | Дополнительные HTTP-заголовки для запросов чата и каталога (прокси, маршрутизация). |
| `alltokens.apiKey` | `""` | Резервный ключ, если другие источники не заданы. |

## Если что-то не работает

| Симптом | Что проверить |
|---|---|
| `HTTP 401 Invalid API key` | Ключ не задан или неверен — выполните **AllTokens: Задать API-ключ** или проверьте `ALLTOKENS_API_KEY`. |
| `HTTP 402 Insufficient balance` | Платным моделям нужен положительный баланс AllTokens; `:free` работают бесплатно. Иногда AllTokens помечает это тело как `invalid_request` — причину задаёт статус. |
| Новый `ALLTOKENS_API_KEY` не действует | Полностью закройте и запустите VS Code заново: extension host наследует окружение процесса, из которого VS Code запущен, а перезагрузка окна берёт его же. В журнале появится предупреждение, что используемый ключ отличается от пользовательской переменной Windows — оба показаны отпечатками `sha256`. |
| `BYOK models are disabled by policy` | Это сообщение агентного хоста Copilot, а не расширения: VS Code отключает BYOK, если не удалось получить токен Copilot (в журнале — `CAPI models request failed: 403 forbidden`). Выйдите из GitHub в VS Code и войдите снова либо проверьте план Copilot. |
| Модели нет в пикере | Список по умолчанию пуст — добавьте модель командой **AllTokens: Добавить модель**. |
| Нет цены или описания | Каталог их не вернул; выполните **AllTokens: Обновить модели**. |
| Ответ обрывается на круглом числе | Задан лимит вывода: установите `alltokens.maxOutputTokens` в `0` (по умолчанию) и удалите `maxOutputTokens` из записи модели в `alltokens.models`. Тогда `max_tokens` не передаётся и объём ответа определяет модель. |
| Запрос падает | Откройте **AllTokens: Показать логи** — там URL, статус и тело ответа. |
| Ответ обрывается без ошибки | Теперь каждый запрос в журнале завершается строкой `stream finished ... finish=... completion_tokens=...`. `finish=length` — упёрлись в лимит, таймаут назовёт простой, а ошибка провайдера внутри потока больше не теряется. |
| Агент бесконечно повторяет один и тот же вызов | Не резолвится id запрошенной модели. Определения агентов используют короткие id (`gpt-6-luna`), а в каталоге id с префиксом (`openai/gpt-6-luna`), поэтому каждая модель публикуется ещё и под коротким id. Если определение просит другое имя — добавьте его в `alltokens.modelAliases` или поставьте `alltokens.subagentTools` в `hide`. |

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
`test/key-resolution.cjs`, `test/client.cjs` и `test/migration.cjs` на собранном дереве `out/`.
`test/run.cjs` требует `ALLTOKENS_API_KEY` и сеть, поэтому в обычный прогон не входит.

Структура репозитория:

```
src/                    исходники TypeScript (consts, config, auth, i18n, client/, provider/, runtime/)
out/                    собранное расширение, генерируется tsc и не коммитится
resources/              иконка и страницы гайда (en + ru)
docs/                   баннер репозитория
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
npx vsce publish --packagePath dist/alltokens-copilot-provider-0.4.0.vsix
```

Опубликованную версию нельзя заменить: перед каждой загрузкой поднимайте `version`
и обновляйте `CHANGELOG.md`.

## Отказ от ответственности

Это неофициальное расширение. Оно не связано с AllTokens и GitHub, не
поддерживается и не спонсируется ими. Названия моделей и цены принадлежат их
владельцам.

## Лицензия

[MIT](LICENSE)
