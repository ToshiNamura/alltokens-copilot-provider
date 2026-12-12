import vscode from 'vscode';

/**
 * Runtime localization for the AllTokens provider.
 *
 * The manifest strings live in `package.nls.json` / `package.nls.ru.json`; this
 * table covers messages created at runtime (notifications, pickers, warnings).
 * Unsupported display languages fall back to English.
 */

type Locale = 'en' | 'ru';

type Messages = Record<string, string>;

const MESSAGES: Record<Locale, Messages> = {
	en: {
		keyMissing: 'AllTokens API key is not configured. Run "AllTokens: Set API Key" or set ALLTOKENS_API_KEY.',
		keyRequiredDetail: 'API key required',
		keyWarning: 'API key is not configured. Run "AllTokens: Set API Key" or set ALLTOKENS_API_KEY.',
		keyPromptTitle: 'AllTokens: Set API Key',
		keyPrompt: 'Paste the AllTokens API key. It is stored in VS Code SecretStorage.',
		keyPromptEmpty: 'API key must not be empty',
		keySaved: 'AllTokens: API key saved.',
		keyRemoved: 'AllTokens: API key removed from SecretStorage. Environment variable, if set, is still used.',
		keyStaleEnv: 'The running VS Code still uses an older ALLTOKENS_API_KEY from its own environment (sha256 {0}), while the Windows user environment holds a different key (sha256 {1}). Quit and start VS Code again to apply the new key; a window reload keeps the old one.',
		addTitle: 'AllTokens: Add Model',
		addPlaceholder: 'Search models by id, name, or capability (tools, vision)',
		addNoKey: 'AllTokens: API key is not configured. Run "AllTokens: Set API Key" first.',
		catalogFailed: 'AllTokens: cannot load the model catalog — {0}',
		catalogEmpty: 'AllTokens: the catalog returned no models.',
		modelAlready: 'AllTokens: model {0} is already configured.',
		modelAdded: 'AllTokens: model {0} added.',
		removeTitle: 'AllTokens: Remove Model',
		removePlaceholder: 'Select one or more models to remove',
		noModels: 'AllTokens: no models are configured. Add one with "AllTokens: Add Model".',
		removedCount: 'AllTokens: removed {0} model(s).',
		refreshDone: 'AllTokens: model list refreshed.',
		testNoKey: 'AllTokens: API key is not configured.',
		testHttp: 'AllTokens: HTTP {0} — {1}',
		testOk: 'AllTokens: OK, {0} models available via {1}.',
		testFailed: 'AllTokens: connection failed — {0}',
		modelsFileUnavailable: 'AllTokens: the model file is not available: the extension has no storage folder.',
		modelsFileOpenFailed: 'AllTokens: the model file could not be opened — {0}',
		ctx: 'ctx',
		tools: 'tools',
		noTools: 'no tools',
		vision: 'vision',
		text: 'text',
		tipContext: 'Context',
		tipOutput: 'Output',
		tipTools: 'Tools',
		tipVision: 'Vision',
		tipEndpoint: 'Endpoint',
		autoOutput: 'auto, up to the model limit',
		aliasDetail: 'alias',
		'objective.title': 'Thinking level',
		'objective.auto': 'As configured',
		'objective.auto.desc': 'Use the objective from alltokens.metadata',
		'objective.cheapest': 'Low',
		'objective.cheapest.desc': 'Cheapest model that can handle the request',
		'objective.fastest': 'Medium',
		'objective.fastest.desc': 'Model with the lowest latency',
		'objective.reliable': 'Max',
		'objective.reliable.desc': 'Model with the most stable availability',
		'objective.balanced': 'High',
		'objective.balanced.desc': 'Balance of price, speed and reliability',
		routingDetail: 'auto-routing',
		'objective.pickTitle': 'AllTokens thinking level',
		'objective.pickPlaceholder': 'Routing models pick a model by this level; concrete models ignore it',
		'objective.set': 'AllTokens thinking level: {0}.',
		yes: 'yes',
		no: 'no',
		pricingTitle: 'Catalog price (per 1M tokens)',
		inputLabel: 'Input',
		outputLabel: 'Output',
		priceUnit: '₽/1M',
		errorHttp401: 'Check the API key: run "AllTokens: Set API Key" or set ALLTOKENS_API_KEY.',
		errorHttp402: 'Insufficient AllTokens balance for this model. Free models work at zero cost, for example `alltokens/free`.',
		errorHttpPlatform: 'platform said: {0}',
		errorHttp429: 'Rate limit or quota exceeded. Try again later.',
		errorHttpServer: 'The AllTokens API returned a server error. Check the logs and retry.',
		errorOutputLimit: 'The response hit an output limit. Raise "AllTokens: Max Output Tokens" or clear it to let the model decide.',
		errorTimeout: 'The model sent nothing for the whole timeout. Check the connection or raise "alltokens.requestTimeoutMs".',
	},
	ru: {
		keyMissing: 'API-ключ AllTokens не настроен. Выполните «AllTokens: Задать API-ключ» или задайте ALLTOKENS_API_KEY.',
		keyRequiredDetail: 'Нужен API-ключ',
		keyWarning: 'API-ключ не настроен. Выполните «AllTokens: Задать API-ключ» или задайте ALLTOKENS_API_KEY.',
		keyPromptTitle: 'AllTokens: Задать API-ключ',
		keyPrompt: 'Вставьте API-ключ AllTokens. Он будет сохранён в SecretStorage VS Code.',
		keyPromptEmpty: 'API-ключ не может быть пустым',
		keySaved: 'AllTokens: API-ключ сохранён.',
		keyRemoved: 'AllTokens: API-ключ удалён из SecretStorage. Переменная окружения, если задана, продолжит использоваться.',
		keyStaleEnv: 'Запущенный VS Code всё ещё использует старый ALLTOKENS_API_KEY из своего окружения (sha256 {0}), а в пользовательской переменной Windows уже другой ключ (sha256 {1}). Полностью закройте и запустите VS Code заново — перезагрузка окна оставит старый ключ.',
		addTitle: 'AllTokens: Добавить модель',
		addPlaceholder: 'Поиск модели по id, названию или возможностям (tools, vision)',
		addNoKey: 'AllTokens: API-ключ не настроен. Сначала выполните «AllTokens: Задать API-ключ».',
		catalogFailed: 'AllTokens: не удалось загрузить каталог моделей — {0}',
		catalogEmpty: 'AllTokens: каталог не вернул ни одной модели.',
		modelAlready: 'AllTokens: модель {0} уже добавлена.',
		modelAdded: 'AllTokens: модель {0} добавлена.',
		removeTitle: 'AllTokens: Удалить модель',
		removePlaceholder: 'Выберите одну или несколько моделей для удаления',
		noModels: 'AllTokens: модели не настроены. Добавьте их командой «AllTokens: Добавить модель».',
		removedCount: 'AllTokens: удалено моделей: {0}.',
		refreshDone: 'AllTokens: список моделей обновлён.',
		testNoKey: 'AllTokens: API-ключ не настроен.',
		testHttp: 'AllTokens: HTTP {0} — {1}',
		testOk: 'AllTokens: OK, доступно моделей: {0} ({1}).',
		testFailed: 'AllTokens: не удалось подключиться — {0}',
		modelsFileUnavailable: 'AllTokens: файл моделей недоступен — у расширения нет папки хранилища.',
		modelsFileOpenFailed: 'AllTokens: не удалось открыть файл моделей — {0}',
		ctx: 'контекст',
		tools: 'инструменты',
		noTools: 'без инструментов',
		vision: 'изображения',
		text: 'текст',
		tipContext: 'Контекст',
		tipOutput: 'Выход',
		tipTools: 'Инструменты',
		tipVision: 'Изображения',
		tipEndpoint: 'Эндпоинт',
		autoOutput: 'авто, до лимита модели',
		aliasDetail: 'алиас',
		'objective.title': 'Уровень размышления',
		'objective.auto': 'Как в настройках',
		'objective.auto.desc': 'Использовать objective из alltokens.metadata',
		'objective.cheapest': 'Низкий',
		'objective.cheapest.desc': 'Самая дешёвая подходящая модель',
		'objective.fastest': 'Средний',
		'objective.fastest.desc': 'Модель с минимальной задержкой',
		'objective.reliable': 'Максимальный',
		'objective.reliable.desc': 'Самая стабильная доступность',
		'objective.balanced': 'Высокий',
		'objective.balanced.desc': 'Баланс цены, скорости и надёжности',
		routingDetail: 'авто-выбор',
		'objective.pickTitle': 'Уровень размышления AllTokens',
		'objective.pickPlaceholder': 'Routing-модели выбирают модель по этому уровню; конкретные модели его игнорируют',
		'objective.set': 'Уровень размышления AllTokens: {0}.',
		yes: 'да',
		no: 'нет',
		pricingTitle: 'Цена по каталогу (за 1M токенов)',
		inputLabel: 'Вход',
		outputLabel: 'Выход',
		priceUnit: '₽/1M',
		errorHttp401: 'Проверьте API-ключ: выполните «AllTokens: Задать API-ключ» или задайте ALLTOKENS_API_KEY.',
		errorHttp402: 'Недостаточно средств на балансе AllTokens для этой модели. Бесплатные модели работают без оплаты, например `alltokens/free`.',
		errorHttpPlatform: 'платформа сообщила: {0}',
		errorHttp429: 'Превышен лимит запросов. Повторите попытку позже.',
		errorHttpServer: 'Сервер AllTokens вернул ошибку. Проверьте журнал и повторите попытку.',
		errorOutputLimit: 'Ответ уперся в лимит вывода. Увеличьте «AllTokens: Max Output Tokens» или очистите его, чтобы лимит определяла модель.',
		errorTimeout: 'Модель не присылала данных дольше таймаута. Проверьте соединение или увеличьте `alltokens.requestTimeoutMs`.',
	},
};

export function currentLocale(): Locale {
	const environment = vscode.env as { language?: string } | undefined;
	const language = environment && typeof environment.language === 'string'
		? environment.language.toLowerCase()
		: 'en';
	return language.startsWith('ru') ? 'ru' : 'en';
}

export function t(key: string, ...args: readonly unknown[]): string {
	const table = MESSAGES[currentLocale()] ?? MESSAGES.en;
	const template = table[key] ?? MESSAGES.en[key] ?? key;
	return template.replace(/\{(\d+)\}/g, (match, index: string) => {
		const value = args[Number(index)];
		return value !== undefined ? String(value) : match;
	});
}
