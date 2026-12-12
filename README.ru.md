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
- **Расходы под контролем.** Служебные запросы самого Copilot (заголовки,
  сообщения коммитов, сообщения о прогрессе) уходят на дешёвый край каталога, а
  индикатор контекста считает все части, поэтому промпт перестаёт расти до отказа
  API.
- **Ваш ключ — ваш счёт.** Ключ не пишется в `settings.json`: он берётся из
  переменной окружения, пользовательской переменной Windows или SecretStorage.

## Установка

Установите из [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=toshinamura.alltokens-copilot-provider),
либо выполните:

```powershell
code --install-extension toshinamura.alltokens-copilot-provider
```

Затем:

1. **AllTokens: Задать API-ключ** — или задайте `ALLTOKENS_API_KEY`.
2. **AllTokens: Добавить модель** — например, `meta/muse-ember-1.1:free`.
3. Откройте **Chat** и выберите модель в группе **AllTokens**.

## Документация

| Документ | Что внутри |
|---|---|
| [Возможности](docs/features.ru.md) | Живой каталог, файл `models.json`, карточки в пикере, экономия токенов, стриминг, работа с ключом, локализация. |
| [Параметры маршрутизации](docs/routing.ru.md) | `metadata` для роутеров `alltokens/*`: `objective`, фильтры моделей, переключатель уровня размышления. |
| [Установка и быстрый старт](docs/install.ru.md) | Установка из Marketplace и из исходников, первый запуск. |
| [Команды и настройки](docs/settings.ru.md) | Все команды и все настройки `alltokens.*`. |
| [Если что-то не работает](docs/troubleshooting.ru.md) | 401/402, `BYOK models are disabled by policy`, устаревший ключ, обрывы ответа, зацикленные агенты. |
| [Разработка и публикация](docs/development.ru.md) | Сборочные скрипты, тесты, структура репозитория, шаги релиза в Marketplace. |
| [История изменений](CHANGELOG.md) | Список изменений по версиям. |

## Отказ от ответственности

Это неофициальное расширение. Оно не связано с AllTokens и GitHub, не
поддерживается и не спонсируется ими. Названия моделей и цены принадлежат их
владельцам.

## Лицензия

[MIT](LICENSE)
