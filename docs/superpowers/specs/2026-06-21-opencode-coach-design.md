# opencode-coach — Usage-Coaching Sidebar Plugin

**Date:** 2026-06-21
**Status:** Design approved, pending spec review

## Overview

`opencode-coach` is an opencode **TUI plugin** that watches the user's sessions and,
after each turn completes, analyzes the conversation using the user's own configured
model and renders **advice-only** recommendations into a persistent **right-sidebar**
panel.

The goal: help users get more out of opencode and out of agent/subagent workflows by
coaching them on their actual behavior, drawn from their chat history and their
`AGENTS.md` memory file.

### Recommendation categories

1. **Prompting / workflow feedback** — how the user prompts and works (vague requests,
   repeated context re-explanation, etc.).
2. **Agent / subagent usage** — when and how to delegate to agents/subagents.
3. **AGENTS.md improvements** — concrete additions to project memory the user keeps
   re-explaining manually.
4. **opencode feature tips** — surface real opencode capabilities the user isn't using
   (subagents, `/init`, custom commands, model switching, etc.), matched against a
   bundled feature knowledge base.

### Non-goals (YAGNI)

- No automatic file edits. The coach is **advice-only**: it displays suggestions
  (including proposed `AGENTS.md` text to copy), but never writes files or modifies
  the prompt. The user acts manually.
- No cross-session rolling memory in v1. Analysis runs over the **full current session**
  only. (Cross-session pattern memory is a possible future iteration.)
- No server-plugin/toast fallback shipped in v1 (the design targets the sidebar). A
  fallback is only invoked if the version spike fails — see "Key risk".

## Decisions (from brainstorming)

| Decision | Choice |
| --- | --- |
| When to surface | Automatically when the session goes idle (`session.idle`) |
| Where to surface | Persistent right-sidebar panel (TUI plugin slot) |
| Advice types | All four categories above |
| Input window | Full current session (`client.session.messages`) |
| Model | User's configured **main** model (their provider) |
| Actions | Advice-only (no file writes, no prompt edits) |

## Architecture

A **single in-process TUI plugin** built on `@opencode-ai/plugin/tui`. It has everything
needed in one module surface:

- `event` — to hear `session.idle`
- `client` — to read history, call the model, read config
- `kv` / `state` — persistence + reactive state
- `slots` — to render the sidebar

No separate server plugin is required.

### Internal modules (each with one job)

- **`analyzer`** — given a session's messages + the feature knowledge base, produce a
  structured `Recommendation[]`. Owns the LLM call and the prompt. Testable in
  isolation by mocking `client`.
- **`engine`** — orchestration. Listens for `session.idle`, decides whether to (re)run
  (throttle/dedup), calls the analyzer, writes results into reactive state and persists
  to `kv`.
- **`sidebar`** — SolidJS components registered into the `sidebar_content` (and
  `sidebar_title`) slots. Pure view: renders whatever is in state.

## Data flow

```
session.idle event
   -> engine: should we run? (debounce + "new user messages since last run?" check)
   -> client.session.messages({ id }) -> full current session
   -> analyzer: resolve model (config) -> silent LLM call -> parse -> Recommendation[]
   -> engine: dedupe vs already-shown -> write to reactive state (+ persist to kv)
   -> sidebar: SolidJS re-renders the panel
```

## The silent LLM call (verified mechanism)

opencode exposes **no session-free completion endpoint** — every model invocation goes
through a session. To analyze without polluting the user's conversation, the analyzer:

1. **Resolve the model.** `client.config.get().model` is a `"provider/model"` string;
   split on `/` into `{ providerID, modelID }`. Fallback: `client.config.providers()`
   returns `{ providers, default }` where `default` maps providerID -> default modelID.
   This satisfies the "use the same provider as the user's config" requirement.
2. **Create a child session** so it stays out of the TUI session list:
   `client.session.create({ body: { parentID: userSessionID, title: "coach-analysis" } })`.
   (Child sessions — those with a `parentID` — are kept out of the picker.)
3. **Prompt it:**
   `client.session.prompt({ path: { id }, body: { model, noReply: true, system, parts: [{ type: "text", text }] } })`.
   In the v1 SDK this **awaits and returns** `{ info: AssistantMessage, parts: Part[] }`.
4. **Extract text** from the `type: "text"` parts.
5. **Delete** the throwaway session: `client.session.delete({ path: { id } })` (always,
   in a `finally`).

### Structured output

The plugin's handed `client` is the **v1 SDK surface**, which has **no `format`/JSON-schema
parameter** on `session.prompt`. Therefore the analyzer **prompts for a strict JSON shape
and parses defensively**:

- Tolerate Markdown code fences around the JSON.
- Validate each entry's fields; drop malformed entries.
- On unparseable output, yield zero recommendations (never crash).

(The `@opencode-ai/sdk/v2` client does expose `format: { type: "json_schema", schema }`,
but using it would require constructing a v2 client against `input.serverUrl` and a
server new enough to honor it. Deferred — defensive parsing on v1 is simpler and
robust.)

## Recommendation model

```ts
type Recommendation = {
  id: string            // stable hash of category + normalized title -> dedup key
  category: "prompting" | "agents" | "memory" | "feature"
  title: string         // one-line sidebar headline
  detail: string        // short explanation, shown expanded
  evidence?: string     // optional: what in the session triggered it
}
```

For `feature` recommendations the analyzer is given a small **bundled opencode feature
knowledge base** (a static list: subagents, `/init`, custom commands, model switching,
AGENTS.md, instructions globs, etc.) so it recommends real features rather than
hallucinating.

## Noise control (defaults — it runs every idle)

- **Debounce** rapid idle events; only analyze when there is at least one new **user**
  message since the last run.
- **Dedupe** by `id` against recently shown recommendations (persisted in `kv`) so the
  same tip does not reappear every turn.
- **Cap** the panel to the top N (default 5) freshest recommendations; older ones age
  out.

## Configuration

Read from opencode config (`client.config.get()`), namespaced under the plugin; all
optional with sensible defaults:

| Key | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | Master on/off |
| `categories` | all four | Which advice categories to show |
| `maxItems` | `5` | Max recommendations in the panel |
| `model` | user's main model | Override the analysis model |

## Error handling

Coaching must never disrupt real work:

- Every analysis runs in `try/catch`; failures are logged via `client.app.log` and never
  surfaced to the user.
- The throwaway child session is always cleaned up in a `finally`.
- A malformed LLM response yields zero recommendations, not a crash.
- If the TUI slot API is unavailable (old opencode version), the plugin **no-ops
  gracefully**.

## Testing strategy

- **`analyzer`** — unit-tested with fixture sessions and a mocked `client`; assert the
  parsed `Recommendation[]`.
- **`engine`** — tested for throttle/dedup logic against synthetic idle sequences.
- **Defensive parsing** — tested against messy LLM outputs (code fences, extra prose,
  partial/invalid JSON).
- **Sidebar rendering** — manual end-to-end against a real opencode install (SolidJS-in-
  TUI is impractical to unit-test).

## Key risk / first implementation checkpoint

The TUI slot/sidebar API (`@opencode-ai/plugin/tui`, `sidebar_content` slot) appeared in
opencode **~v1.17+**. The locally installed `@opencode-ai/sdk` was observed at **v1.2.21**,
which predates it. This version gap is the single biggest risk.

**Implementation step one is a spike:** confirm the user's opencode version exposes
`@opencode-ai/plugin/tui` with the `sidebar_content` slot. If it does not, decide then:

- upgrade opencode, or
- fall back to the stable **toast + `/coach` command** surface (server plugin):
  short toast nudge on idle, full detail pulled on demand.

## Open questions for implementation

- Exact distribution: project-local (`.opencode/plugin/`) vs global
  (`~/.config/opencode/plugin/`) vs npm package. Default assumption: developed as a
  standalone repo, installable both ways.
- Precise SolidJS slot registration signature — to be pinned against the installed
  `@opencode-ai/plugin/tui` types during the spike.
