# Troubleshooting

[English](troubleshooting.en.md) | [Русский](troubleshooting.ru.md) · [Back to README](../README.md)

Start with **AllTokens: Show Logs** — it records the request URL, the HTTP status,
the response body, the model the router actually used and the token usage.

| Symptom | What to check |
|---|---|
| `HTTP 401 Invalid API key` | The key is missing or wrong — run **AllTokens: Set API Key**, or check `ALLTOKENS_API_KEY`. See [key handling](features.en.md#key-handling) for the resolution order. |
| `HTTP 402 Insufficient balance` | Paid models need a positive AllTokens balance; `:free` models work at zero cost. AllTokens sometimes labels this body `invalid_request` — the status is the cause, not the text. |
| A new `ALLTOKENS_API_KEY` has no effect | Quit and start VS Code again: the extension host keeps the environment of the shell that launched VS Code, and a window reload reuses it. The log then warns that the running value differs from the Windows user environment, with both keys shown as `sha256` fingerprints. |
| `BYOK models are disabled by policy` | This comes from the Copilot agent host, not from the extension: VS Code disables BYOK when it cannot fetch a Copilot token (the log shows `CAPI models request failed: 403 forbidden`). Sign out of GitHub in VS Code and sign in again, or check the Copilot plan. |
| Model is missing from the picker | The list may be empty — add a model with **AllTokens: Add Model**, or open `models.json` with **AllTokens: Open Models File**. |
| Price is missing | The catalog did not return it; run **AllTokens: Refresh Models**. The Copilot environment never shows prices, because a BYOK provider only forwards the model name and limits. |
| Answer stops mid-sentence at a round number | An output limit is configured: set `alltokens.maxOutputTokens` to `0` (default) and remove `maxOutputTokens` from the model entry in `models.json`. The extension then sends no `max_tokens` and the model decides. |
| The answer stops with no error | The log ends each request with `stream finished ... finish=... completion_tokens=...`. `finish=length` means a limit was hit, a timeout names the idle gap, and an in-stream provider error is reported instead of being dropped. |
| The agent repeats the same tool call forever | The requested model id does not resolve. Agent definitions use short ids (`gpt-6-luna`) while the catalog id is prefixed (`openai/gpt-6-luna`); each configured model is therefore also published under its short id. If a definition asks for a different name, add it to `alltokens.modelAliases`, or set `alltokens.subagentTools` to `hide`. |
| Requests suddenly bill more | Check `alltokens.utilityRequests`: with `off` Copilot's own helper requests (titles, commit messages, progress messages) use the strong model again. |
