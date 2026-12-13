# Features

[English](features.en.md) | [Русский](features.ru.md) · [Back to README](../README.md)

## Models from the live catalog

**AllTokens: Add Model** downloads `GET {baseUrl}/models`, lets you search by id,
name or capability, and stores the model with its real context window, output
limit, tool/vision flags and price. **AllTokens: Remove Model** removes one or
several at once — an empty list is a valid state.

The list is extension state, so it lives in the extension's own file rather than in
`settings.json`:

| OS | Path |
|---|---|
| Windows | `%APPDATA%\Code\User\globalStorage\toshinamura.alltokens-copilot-provider\models.json` |
| macOS | `~/Library/Application Support/Code/User/globalStorage/toshinamura.alltokens-copilot-provider/models.json` |
| Linux | `~/.config/Code/User/globalStorage/toshinamura.alltokens-copilot-provider/models.json` |

The file is versioned (`{"version": 1, "models": [...]}`), written atomically
(temp file + rename) and watched by every window, so adding a model in one window
refreshes the picker in the others. An unexpected JSON value is repaired by the
next write; the previous `alltokens.models` setting is imported once and then
removed. An entry keeps its id, name, limits, capability flags and price — the
catalog description is not stored, because it is never displayed.
**AllTokens: Open Models File** opens the file in the editor (and creates it when
it was deleted by hand).

## Informative picker entries

The picker and its tooltip are built like the DeepSeek provider's entries:

- `detail` — one line: `context · tools` (or `context · auto-routing` for routers);
- `tooltip` — context and output limits. Concrete models publish none, because the
  card renders the tooltip as its description block; the catalog description is not
  shown;
- `infoText.pricing` — input/output price per 1M tokens when the catalog provides it.
  The Copilot environment receives only the name and limits from a BYOK provider, so
  the price is visible in the local picker only;
- warning icon and "API key required" when no key is configured.

## Spending less on the same work

Two things keep a conversation from burning tokens it does not need:

- **Helper requests go cheap.** Copilot Chat asks the model for a chat title, a
  commit message, a branch name, rename suggestions, a todo list, progress messages,
  prompt categorisation and settings lookup. Those are formatting jobs, so the
  provider recognises them by their system prompt and sends
  `metadata.objective: cheapest` — the router then answers with the cheapest model
  that fits instead of the strong one you picked for the conversation. Only routing
  models can act on it (a concrete model ignores `metadata`); set
  `alltokens.utilityRequests` to `fastest` or `off` to change it.
- **The context indicator counts every part.** Tool calls, tool results and images
  contribute to `provideTokenCount`, so the host knows how full the window really is
  instead of growing the prompt until the API refuses it. Images carry a fixed
  weight, because byte size says nothing about visual tokens.

The log shows what each turn cost:
`stream finished model=alltokens/auto routed=openai/gpt-5.4-mini finish=stop completion_tokens=812 prompt_tokens=15420 cached=12000 (78%)`.
A high `cached` share means the stable prefix is being billed at the cheaper cached
rate; a low one usually means the system prompt changes between turns.

## Thinking level for reasoning models

211 of the 468 catalog models advertise `reasoning_effort`, and they get the same
**Thinking level** selector in the model panel: **Low**, **Medium**, **High**,
**Max**. The chosen level is forwarded as the `reasoning_effort` request parameter,
which genuinely changes how much the model thinks — on `z-ai/glm-5.3-flash` the same
question costs 156 completion tokens at `low` and 538 at `max`.

- **High** is the default, matching what Copilot uses for its own models.
- The capability comes from the catalog's `supported_parameters`; it is written into
  `models.json` on the first refresh, so a model saved by an older version gains the
  selector without being re-added.
- A model without the capability never receives the parameter, even if a host sends
  a level.
- A routing model uses the same selector differently: there the level picks a
  routing objective instead, see [routing parameters](routing.en.md).

## Streaming, thinking and tools

Responses are streamed over SSE: text deltas, `reasoning_content` thinking parts,
tool calls and tool results, plus token usage so the context indicator stays
accurate. Tool calling is passed through, so agent mode works.

## Key handling

1. `ALLTOKENS_API_KEY` in the extension host environment;
2. `ALLTOKENS_API_KEY` in the Windows user environment (`HKCU\Environment`) —
   picked up without restarting VS Code;
3. VS Code SecretStorage (**AllTokens: Set API Key**);
4. `alltokens.apiKey` setting (automation fallback).

## Localized UI

English and Russian (`package.nls.json` / `package.nls.ru.json`), including
commands, settings and walkthrough pages. Unsupported display languages fall back
to English.
