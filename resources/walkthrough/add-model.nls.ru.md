# Добавление модели

Команда **AllTokens: Добавить модель** загружает живой каталог AllTokens и открывает
поиск по id, названию и возможностям (tools, vision).

[Добавить модель](command:alltokens.addModel)

- поиск идёт по id (`qwen/qwen4-max`), названию и описанию;
- у каждой строки видно контекст, поддержку инструментов и vision;
- повторно добавить ту же модель нельзя;
- выбранная модель сохраняется в настройке `alltokens.models` и сразу появляется в пикере.

Убрать модель: **AllTokens: Удалить модель** (можно выбрать несколько сразу).

```json
"alltokens.models": [
	{
		"id": "meta/muse-ember-1.1:free",
		"name": "Muse Ember (free)",
		"contextWindow": 1048576,
		"maxOutputTokens": 32000,
		"toolCalling": true,
		"vision": true
	}
]
```
