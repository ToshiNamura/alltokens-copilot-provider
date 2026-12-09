# Использование в чате

1. Откройте **Chat** (`Ctrl+Alt+I`).
2. В списке моделей выберите модель из группы **AllTokens**.
3. Отправьте запрос.

Модели с поддержкой инструментов работают и в agent mode. Бесплатные модели
(с суффиксом `:free`) тарифицируются по нулю; платные требуют положительного
баланса AllTokens — иначе API вернёт `HTTP 402 Insufficient balance`.

Если запрос упал, откройте **AllTokens: Показать логи**: в канале `AllTokens`
видно URL, HTTP-статус и тело ответа.

Настройки: `alltokens.baseUrl`, `alltokens.models`, `alltokens.requestTimeoutMs`,
`alltokens.apiKey`.
