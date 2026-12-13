# AllTokens routing parameters

[English](routing.en.md) | [Русский](routing.ru.md) · [Back to README](../README.md)

Models such as `alltokens/auto`, `alltokens/auto-code`, `alltokens/pareto-code` and
`alltokens/free` are routing models: they pick a concrete model per request. They
are exposed by default, so a fresh install already has the thinking-level selector.
The [AllTokens parameter reference](https://docs.alltokens.ru/concepts/parameters/)
exposes that choice through a `metadata` object, which the extension forwards as-is:

```jsonc
// settings.json
"alltokens.metadata": {
	"objective": "cheapest",              // cheapest | fastest | reliable | balanced
	"allowed_models": ["openai/*"],        // whitelist the router may pick from
	"blocked_models": ["google/*"],        // blacklist
	"provider_policy": { }                 // passed to AllTokens unchanged
}
```

- A per-model `metadata` object in `models.json` overrides the global one field by
  field, so one entry can use `fastest` while the rest stay on `cheapest`.
- Routing models also show a **Thinking level** selector in the model panel (the
  same `reasoningEffort` mechanism Copilot uses): **Low**, **Medium**, **High**,
  **Max**. The choice applies to the current session only; without it the router
  uses `alltokens.metadata`. The levels map to AllTokens objectives:
  `low → cheapest`, `medium → fastest`, `high → balanced`, `max → reliable`.
- The same selector is published for a concrete model that advertises
  `reasoning_effort`, but there the level becomes the API parameter instead of an
  objective — see [Thinking level for reasoning models](features.en.md#thinking-level-for-reasoning-models).
- **AllTokens: Set Thinking Level** changes the same value from the Command
  Palette, for hosts that do not render a per-model panel for third-party vendors.
  It writes `alltokens.metadata.objective` and leaves the other keys untouched.
- The model card of a routing model shows `auto-routing`; concrete models show no
  description, only the context/tools line and the price card.
- The selector is published only for routing models: AllTokens accepts `metadata`
  on a concrete model but does not route it (verified: `openai/gpt-6-luna` with
  `objective: cheapest` still answers from `openai/gpt-6-luna`), so a control there
  would be a placebo.
- Invalid values (an unknown `objective`, empty lists, a non-object
  `provider_policy`) are dropped instead of being sent.
- Unknown keys are forwarded, so new platform options work without a release.
- Copilot's own helper requests are answered by the cheap end of the router; see
  [Spending less on the same work](features.en.md#spending-less-on-the-same-work)
  and `alltokens.utilityRequests`.
- Every request logs the model the router actually used:
  `stream finished model=alltokens/auto routed=openai/gpt-5.4-mini via OpenAI finish=stop`.
