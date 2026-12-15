# Changelog

All notable changes to this extension are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.9.1] - 2026-12-15

### Changed

- The default routing models carry the `AllTokens: ` prefix in the picker
  (`AllTokens: Auto Router`, `AllTokens: Auto Code`, `AllTokens: Pareto Code
  Router`, `AllTokens: Free Models Router`), so the provider's own entries are
  distinguishable from catalog models and built-in Copilot ones at a glance.
  Existing `models.json` entries with the old default names are renamed once on
  activation; a custom rename and catalog names are left untouched.

## [0.9.0] - 2026-12-13

### Added

- Concrete models that advertise `reasoning_effort` now get the **Thinking level**
  selector too: Low / Medium / High / Max, with **High** as the default. The level is
  forwarded as the `reasoning_effort` request parameter, and it is real — on
  `z-ai/glm-5.3-flash` the same question costs 156 completion tokens at `low` and 538
  at `max`. The capability is read from the catalog's `supported_parameters` and
  written into `models.json` on the first refresh, so models saved by an older
  version gain the selector without being re-added.
- The `none` item is not offered: the harness renders that value with its own label
  (in Russian it reads "Нет") and ignores `enumItemLabels`, so leaving it out of the
  list is the only way to remove it. A session still holding `none` from an earlier
  build sends no parameter.

### Fixed

- The panel level is no longer turned into `metadata.objective` for a concrete
  model. Only a routing model can act on an objective, so the conversion now happens
  there only; previously picking a level on a concrete model would have sent a
  meaningless `objective` with the request.

## [0.8.0] - 2026-12-12

### Added

- Background helper requests are routed to the cheap end of the catalogue. Copilot
  Chat issues many requests of its own — chat titles, commit messages, branch names,
  rename suggestions, the todo tracker, progress messages, prompt categorisation and
  settings resolution — and they used to be answered by the strong model picked for
  the conversation. The provider now recognises them from their system prompt and
  sends `metadata.objective` accordingly, which only routing models (`alltokens/*`)
  can act on. New setting `alltokens.utilityRequests`: `cheapest` (default),
  `fastest`, `off`.
- The request log reports prompt-cache reuse:
  `stream finished model=… finish=stop completion_tokens=… prompt_tokens=… cached=… (N%)`,
  so a stable prefix billed at the lower cached rate is visible.

### Changed

- The README is now an index. Features, routing, installation, commands and
  settings, troubleshooting, and development moved to `docs/` in both languages
  (`*.en.md` / `*.ru.md`), each with a language switch back to the README. The
  Marketplace page stays readable instead of unfolding a 300-line manual.
- The catalog `description` is no longer stored with a model. It was never shown
  after descriptions were dropped from the picker, so it only bloated `models.json`
  (one paragraph per entry). New entries no longer carry it, `models.json` is
  cleaned of the field on every read and write, and a list saved by an earlier
  version is rewritten without it on activation.
- The model list moved out of `settings.json` into the extension's own
  `models.json` under `globalStorageUri`. The list is state that the Add/Remove
  commands rewrite on every change, so it no longer pollutes user settings, is not
  synchronised between machines, and cannot be broken by a hand-edited
  `settings.json`. The file is versioned (`{"version": 1, "models": [...]}`) and
  written atomically (temp file + rename).
- A pre-existing `alltokens.models` setting is imported into the file on the first
  activation and then removed from settings, so the file is the single source of
  truth. A fresh install gets the routing models written out, which makes "no
  models" an explicit empty list. The file is watched, so adding a model in one
  window refreshes the picker in the others.

### Fixed

- `provideTokenCount` no longer counts tool calls, tool results and images as zero
  tokens. The host sizes the context indicator and decides when to compact from that
  number, so a part counting as zero made the conversation look smaller than it was
  and the prompt kept growing until the API refused it. Images now carry a fixed
  weight, because byte size says nothing about visual tokens.
- A `402` from AllTokens now reads as a payment problem instead of a wall of JSON.
  AllTokens answers a paid model on a key without funds with HTTP 402 and a
  generic `{"error":{"code":400,"type":"invalid_request"}}` body, which made the
  failure look like a malformed request. The status now leads the message, the
  free fallback (`alltokens/free`) is named, and the platform text is kept as a
  parenthetical footnote. Other error bodies are rendered as `type: message`
  instead of raw JSON.

### Added

- The API key source and a `sha256` fingerprint are logged on every resolution, and
  a mismatch between the extension host environment and the Windows user
  environment is reported once. A key changed with `setx` stays invisible to a
  running VS Code, because the extension host inherits the environment of the
  process that launched it — including after a window reload.

### Added

- **AllTokens: Open Models File** opens the extension's `models.json` in the editor
  (creating it from the current list when it was deleted by hand), so the stored
  list can be inspected or corrected without hunting for the global storage folder.

## [0.7.2] - 2026-12-09

### Fixed

- The routing selector is published under the `reasoningEffort` key. The Copilot
  harness only renders configuration knobs it knows (`reasoningEffort`, context
  size) and ignores arbitrary property names, so `objective` appeared in the local
  agent host but not in the Copilot environment. The selected level is mapped back
  to a `metadata.objective` value when the request is sent.
- The model tooltip is a plain Markdown string again; a `MarkdownString` object is
  not what the host types allow and could abort the model card.

### Changed

- The selector values are now the reasoning levels the Copilot harness accepts
  (`low`, `medium`, `high`, `max`), mapped to AllTokens objectives:
  `low → cheapest`, `medium → fastest`, `high → balanced`, `max → reliable`.
  The harness filters `supportedReasoningEfforts` against that fixed list, so the
  custom names were dropped and the panel never appeared in the Copilot
  environment. The panel is titled **Thinking level** and the items are labelled
  `Low` / `Medium` / `High` / `Max`, the same wording Copilot uses for its own
  models, so the control no longer reads as a vendor-specific option.
- The selector is now compact: title "Thinking level", and "As configured" is gone
  from the panel (the command still offers it to clear the value).
- The catalog description is no longer shown for any model: the picker keeps one
  line (`1.0M ctx · tools`, or `2.0M ctx · auto-routing` for routers) and the price
  card, which is unchanged.
- The router entry shows a one-line description (`2.0M ctx · auto-routing`)
  instead of the long catalog paragraph.
- Concrete models publish no tooltip at all. The model card renders the tooltip as
  the description block (`this._options.description ?? n.tooltip`), so any tooltip
  text reappeared as a description; the router keeps one line with its context and
  output limits, without repeating the routing objective the panel already shows.

### Added

- **AllTokens: Set Thinking Level** command, which also works where the panel
  is not rendered: it writes `alltokens.metadata.objective` and leaves the other
  routing keys untouched.
- The provider logs `Publishing N model(s), M with a configuration schema` on
  every refresh, so a missing panel can be told apart from a host-side limitation.

### Known limitation

- The model card and its price are only rendered by the local picker. The Copilot
  environment receives `id`, `provider`, `name`, the token limits and
  `supportsVision` from a BYOK provider, so neither the tooltip nor the price card
  reaches it, and prices are not shown there.

## [0.7.0] - 2026-12-09

### Fixed

- The model picker no longer shows duplicates. Short aliases were published as
  extra entries in 0.4.4–0.6.0; VS Code only honours `isUserSelectable: false` for
  its own `copilot` provider, so for a third-party vendor every entry is listed
  (`if (t.isDefault) {...} else b.push(...)` in the workbench). Aliases are now
  opt-in through `alltokens.exposeModelAliases` and off by default.

### Added

- `alltokens/auto`, `alltokens/auto-code`, `alltokens/pareto-code` and
  `alltokens/free` are exposed by default: an unset `alltokens.models` falls back
  to them, and an existing configuration receives them once on activation
  (`seedRoutingModels`, tracked in global state so a later removal sticks).
- An explicit empty `alltokens.models` still means "no models".

### Changed

- The objective selector stays on routing models only. Verified against the API:
  a concrete model ignores `metadata` (`openai/gpt-6-luna` with
  `objective: cheapest` still answers from `openai/gpt-6-luna`), so the control
  would have no effect there.

## [0.6.0] - 2026-12-09

### Added

- Routing models (`alltokens/auto`, `alltokens/auto-code`, `alltokens/pareto-code`,
  `alltokens/free`) show an **AllTokens routing** selector in the model panel, the
  same `configurationSchema` mechanism the DeepSeek provider uses for reasoning
  effort: As configured, Cheapest, Fastest, Reliable, Balanced.
- The selected objective applies to the current session only and overrides
  `alltokens.metadata.objective`; "As configured" keeps the setting.
- The value is read from `modelOptions`, `modelConfiguration` or `configuration`,
  so it works across Copilot Chat versions.
- Requests log the chosen objective alongside the model:
  `POST ... max_tokens=auto objective=fastest`.
- `test/models.cjs` covers schema publication, the concrete-model case, the session
  override, `auto` inheritance and an unknown value.

## [0.5.0] - 2026-12-09

### Added

- AllTokens routing parameters from
  https://docs.alltokens.ru/concepts/parameters/: `metadata.objective`
  (`cheapest`, `fastest`, `reliable`, `balanced`), `metadata.allowed_models`,
  `metadata.blocked_models` and `metadata.provider_policy` are now sent with
  every chat request.
- `alltokens.metadata` sets routing for all models; `alltokens.models[].metadata`
  overrides it per model. Invalid values are dropped, unknown keys are forwarded.
- The request log now names the model the router actually used:
  `stream finished model=alltokens/auto routed=openai/gpt-5.4-mini via OpenAI`.
- Live-verified against the API: `objective: cheapest` routed to
  `google/gemini-4-hydrogen`, `allowed_models: ["openai/*"]` and
  `blocked_models: ["google/*"]` both routed to `openai/gpt-5.4-mini`.

### Fixed

- CI: `test/models.cjs` no longer needs `ALLTOKENS_API_KEY`, because it sets a
  test key itself. The v0.4.4 workflow failed on the runner without one.

## [0.4.4] - 2026-12-09

### Fixed

- Delegation works again with this provider. 0.4.3 hid `task` and
  `search_code_subagent`, which was an over-correction: subagents do run with
  AllTokens models when the requested id resolves. Verified with `explore` and
  `task` on `alltokens/deepseek/deepseek-v4.1-flash-1017`.
- The real cause of the loop is model resolution: agent definitions ask for short
  ids (`gpt-6-luna`, `deepseek-v4-pro`) while catalog ids are prefixed
  (`openai/gpt-6-luna`). Every configured model is now also published under its
  short id, so those definitions resolve; the API still receives the full id.
- `alltokens.subagentTools` defaults to `allow` again; `hide` stays as a safety
  net for definitions that ask for an id that does not exist anywhere.

### Added

- `alltokens.modelAliases`: extra ids mapped to a configured model, e.g.
  `{"deepseek-v4-pro": "deepseek/deepseek-v4-pro-0813"}`.
- Aliases are published as non-selectable entries, so the picker stays clean and
  requests for an alias are routed to the full catalog id.
- `test/models.cjs` covers alias publication, alias-to-API-id routing and explicit
  aliases from the setting.

## [0.4.3] - 2026-12-09

### Fixed

- The agent no longer loops on subagent tools. `task`, `search_code_subagent` and
  other subagent launchers require a model hosted by GitHub; with a BYOK model the
  service answers `400 The requested model is not supported` (or `403 forbidden`)
  and the agent kept retrying the same call — 22 retries in one session. These
  tools are now left out of the tool list by default.

### Added

- `alltokens.subagentTools` (`hide` by default, `allow` to forward everything).
- A one-time log line names the hidden tools and the setting to change.
- `test/models.cjs` covers tool filtering, including a list reduced to subagent
  launchers only.

## [0.4.2] - 2026-12-09

### Fixed

- Long answers are no longer cut silently. `alltokens.requestTimeoutMs` was a
  total budget for the whole stream, so a model generating for more than three
  minutes (the default) was aborted mid-answer. It is now an inactivity timeout
  that every chunk re-arms; verified against a 97-second, 35k-token stream with a
  5-second budget.
- Errors that OpenAI-compatible providers send inside the SSE stream are surfaced
  instead of ending the answer without a message.
- The abort path now always produces an actionable error: timed-out requests name
  the idle gap and the setting to raise.

### Added

- Every request logs `stream finished model=... finish=... completion_tokens=...`,
  so a stopped session can be diagnosed from **AllTokens: Show Logs**.
- A request cancelled by the host (window reload, Stop button, failed Copilot
  token) is logged as `Request cancelled by the host`.
- `test/client.cjs` covers the inactivity timeout, a stalled stream and an
  in-stream provider error.

## [0.4.1] - 2026-12-09

### Fixed

- Answers no longer stop at 32 000 tokens. The catalog never reports a completion
  limit, and the extension used to substitute a hard-coded `maxOutputTokens: 32000`,
  which was sent as `max_tokens` in every request. Models such as Claude therefore
  were cut off mid-answer.

### Added

- `alltokens.maxOutputTokens` setting: `0` (default) sends no `max_tokens` at all
  and lets the model decide; a positive value caps output for every model.
- A per-model `alltokens.models[].maxOutputTokens` value still wins and is the only
  way to cap a single model.
- The model picker now derives its output budget from the context window instead of
  a fixed 32k, and marks it as automatic in the tooltip.
- The log warns with an actionable hint when a response ends with
  `finish_reason: length`.

### Changed

- "Add Model" stores no output limit when the catalog does not provide one.
- A one-time migration drops the legacy `maxOutputTokens: 32000` value left by
  earlier versions (skipped when `alltokens.maxOutputTokens` is set).
- New `test/migration.cjs`; `test/models.cjs` and `test/client.cjs` cover limit
  resolution and the omitted `max_tokens` field.
- READMEs point to the published extension
  (`toshinamura.alltokens-copilot-provider`): Marketplace installation is now the
  primary path, source builds are secondary, and Marketplace version/install
  badges replace the static version badge.
- Relative README links were replaced with absolute GitHub URLs so the language
  switch and banner resolve on the Marketplace page.

## [0.4.0] - 2026-12-09

### Changed

- The extension is now TypeScript: sources live in `src/` and are compiled to
  `out/` with `tsc` (`npm run compile`). The hand-written `out/extension.js` is
  gone and `out/` is a build artifact that is no longer committed.
- Publisher changed from `local` to `toshinamura`, so the extension can be
  published to the Marketplace as `toshinamura.alltokens-copilot-provider`;
  added `npm run publish` and a publishing section to both READMEs.
- Code is split into layers: `consts`, `types`, `config`, `auth`, `i18n`,
  `logger`, `client/` (HTTP, catalog, errors), `provider/` (models, conversion,
  streaming, tokens) and `runtime/` (lifecycle, commands, registration).
- Packaging moved from `build.ps1` to `@vscode/vsce` (`npm run package`); the
  manual `extension.vsixmanifest` and `[Content_Types].xml` files are removed.
- Tests run against the compiled modules instead of the internal `__test` export;
  `npm test` compiles first and also runs `test/key-resolution.cjs`.

### Added

- `alltokens.requestHeaders` setting for proxy and routing headers; it applies to
  both chat and catalog requests.
- Actionable hints for HTTP 401/402/429/5xx errors.
- The model picker refreshes when the API key changes in another VS Code window.
- Token estimation calibrated from reported `usage`, so the context indicator
  tracks the model more closely.
- `test/client.cjs` covering request headers, catalog mapping, SSE parsing and
  HTTP errors.

## [0.3.3] - 2026-12-09

### Added

- Rich model picker entries, modelled on the DeepSeek V4 provider: the catalog
  description as `detail`, a Markdown `tooltip` with context/output limits,
  tools, vision and endpoint, and `infoText.pricing` with the per-1M input and
  output price when the catalog provides it.
- Background catalog metadata refresh (5-minute cache) so already configured
  models get descriptions and prices without being re-added.
- `README.ru.md` and a README layout with badges, language switch and a
  troubleshooting table.

### Changed

- **AllTokens: Add Model** stores the catalog description and prices alongside
  the model.

## [0.3.2] - 2026-12-09

### Changed

- Logo is now transparent: the mark is drawn without a tile, both as the
  extension icon and inside the repository banner.
- Banner text replaced with "470+ models" and "Unofficial VS Code Extension".

### Added

- English and Russian localization: `package.nls.json`, `package.nls.ru.json`,
  Russian walkthrough pages (`*.nls.ru.md`) and localized runtime messages.

### Fixed

- Banner typography: all lines are baseline-aligned, the separator is a circle
  centred on the x-height, and the mark is centred against the text block.

## [0.3.1] - 2026-12-09

### Changed

- Icon and banner restyled to the AllTokens brand: the "A" mark from the
  AllTokens logo, `#0070F3` / `#00A5EF` palette, deep navy `#020618` background
  and Geist-like typography instead of the C/C++ badge look.
- `galleryBanner` colour updated to the brand navy.

## [0.3.0] - 2026-12-09

### Added

- Badge-style icon in the visual language of the Microsoft C/C++ extension
  (dark ring, purple caps, white band) — `resources/icon.png`.
- Repository banner (`docs/banner.png`) and a branding generator
  (`tools/make-branding.py`).
- Repository metadata (`repository`, `bugs`, `homepage`, `galleryBanner`) and a
  GitHub Actions workflow that builds the `.vsix` artifact.
- `CHANGELOG.md`, `.gitignore`, `.vscodeignore`, `dist/` packaging.

### Changed

- `build.ps1` now writes the package to `dist/` instead of the parent folder.
- README rewritten around the banner, installation, commands and settings.

## [0.2.0] - 2026-12-09

### Added

- **AllTokens: Add Model** — search the live AllTokens catalog by id, name and
  capability, then store the model with its real context and output limits.
- **AllTokens: Remove Model** — multi-select removal.
- **AllTokens: Open Guide** — a three-step walkthrough (API key, add model,
  use in chat) with markdown pages under `resources/walkthrough`.
- Command icons and per-command user feedback.

### Changed

- No models are configured by default; `alltokens.models` starts empty.
- New coin-style application icon.

## [0.1.0] - 2026-12-09

### Added

- Initial `alltokens` language model provider: model list, streaming chat
  completions, thinking parts, token usage, tool calling and tool results.
- API key resolution: environment, `HKCU\Environment`, SecretStorage, setting.
- Commands: Set/Clear API Key, Refresh Models, Test Connection, Show Logs.
- Headless tests with a stubbed `vscode` module.
