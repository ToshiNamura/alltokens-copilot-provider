# API-ключ AllTokens

Провайдер ищет ключ в таком порядке:

1. переменная окружения `ALLTOKENS_API_KEY`;
2. пользовательская переменная Windows (`HKCU\Environment`) — подхватывается без перезапуска VS Code;
3. SecretStorage VS Code — этот шаг;
4. настройка `alltokens.apiKey` (резервный вариант).

[Задать API-ключ](command:alltokens.setApiKey)

Ключ создаётся в личном кабинете: <https://alltokens.ru/dashboard>.

Проверить, что ключ и сеть в порядке, можно командой **AllTokens: Test Connection** —
она запрашивает каталог моделей и показывает их количество.
