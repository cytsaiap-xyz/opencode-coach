# Task 10 Report — TUI Sidebar + Plugin Entry

## What was built

### `src/adapter.ts`
Bridges the real v2 `OpencodeClient` (flat-arg SDK) to the `AnalyzerClient`
interface expected by `src/analyzer.ts` (which uses wrapped `body`/`path` shapes).
Also exports `fetchPromptMessages(apiClient, sessionID)` that calls
`apiClient.session.messages`, unwraps `.data`, and maps through `toPromptMessages`.

### `test/adapter.test.ts`
13 unit tests covering every mapping in the adapter — create, prompt, delete,
config.get, config.providers, fetchPromptMessages, and the resolveModel integration.

### `src/sidebar.tsx`
SolidJS component `CoachSidebar` rendering `Recommendation[]` reactively.
Uses `For` + `Show` from solid-js, `box`/`text` as opentui primitives.
Includes a narrow `declare module "solid-js/jsx-runtime"` shim for the
`box`/`text` intrinsic elements (documented below).

### `src/index.tsx`
Named `tui: TuiPlugin` export. Reads `CoachConfig` from plugin `options` (2nd
param). Wires `api.event.on("session.idle", ...)`, registers cleanup via
`api.lifecycle.onDispose(unsub)`, and registers both `sidebar_title` and
`sidebar_content` slots via `api.slots.register()`.

### `README.md`
Install instructions, category table, config table, version requirement ~1.17+.

### `docs/superpowers/VERIFY.md`
8-step manual E2E checklist for the user to run against a real opencode binary.

---

## Adapter decisions

### `system` field handling (the critical decision)
The real v2 `Session2.prompt()` at `sdk.gen.d.ts` line 1109 **does** accept a
native `system?: string` parameter. Therefore the adapter passes `system` directly:

```ts
const res = await apiClient.session.prompt({
  sessionID: id,
  model,
  system,   // ← native SDK field, confirmed at sdk.gen.d.ts:1109
  parts,
})
```

No folding into parts was needed.

### `config.get()` source
`OpencodeClient.config` is `Config2` (sdk.gen.d.ts line 2164). `Config2.get()`
returns `ConfigGetResponses` = `{ 200: Config }` where `Config.model?: string`
(types.gen.d.ts line 1588). The adapter unwraps to `{ data: { model: res.data.model } }`.

### `config.providers()` source
`Config2.providers()` returns `ConfigProvidersResponses` = `{ 200: { providers:
Provider[], default: { [key: string]: string } } }` (types.gen.d.ts lines 4757-4767).
The adapter maps to `{ data: { default: res.data.default } }` to match the
`AnalyzerClient` interface. The `providers` array is not needed by `resolveModel`.

### `session.prompt` response shape
The v2 response is `{ data: { info: AssistantMessage, parts: Part[] } }`.
The AnalyzerClient expects `{ data: { parts: Array<{ type, text? }> } }`.
The adapter maps `Part[]` to `{ type, text? }` to match what `parseRecommendations`
needs (text content extraction).

### `session.create` / `session.delete`
Straightforward flat-arg translation. `Session.id` is always present
(types.gen.d.ts line 65, non-optional).

---

## TDD evidence

Tests were written before the adapter was confirmed working. The test file
defines a full fake v2 client that records flat-arg calls and returns
`{ data }` like the real SDK. All 13 adapter tests pass on first run.

```
bun test test/adapter.test.ts
 13 pass
 0 fail
 24 expect() calls
```

---

## TSC result

```
bunx tsc --noEmit
(exit 0, no output)
```

Zero type errors after installing `bun-types` dev dep (was missing from the
project — only affected `tsc`, not `bun test` which injects its own types).

---

## Type-gap casts (documented)

### 1. `src/sidebar.tsx` — `declare module "solid-js/jsx-runtime"` shim
`@opentui/core` is not in `node_modules`; it is bundled in the opencode binary.
TypeScript does not know about `box` and `text` intrinsic elements.
**Fix:** Narrow `declare module` in `sidebar.tsx` adding only `box`/`text` with
the prop subsets actually used (`flexDirection`, `padding`, `marginBottom`,
`bold`, `dim`). This does not widen `any` on any real logic and does not touch
`tsconfig.json`.

The SolidJS render returns a `JSX.Element` but JSX for opentui primitives would
need the full opentui runtime type. We cast `as unknown as JSX.Element` in two
return sites (well-isolated, no behavior impact).

### 2. `src/index.tsx` — `as unknown as TuiSlotPlugin`
`TuiSlotPlugin` extends `SolidPlugin<TuiSlotMap, TuiSlotContext>` from
`@opentui/solid` which is not installed. The slot plugin object is structurally
correct (has `render(ctx, props)` matching the expected signature), but
TypeScript cannot verify the `SolidPlugin` shape. Cast is narrowed to a single
`as unknown as TuiSlotPlugin` at the `api.slots.register(slotPlugin)` call.

---

## `bun test` result

```
bun test
 45 pass
 0 fail
 101 expect() calls
Ran 45 tests across 10 files. [43.00ms]
```

---

## Files changed

| File | Action |
| --- | --- |
| `src/adapter.ts` | Created |
| `src/sidebar.tsx` | Created |
| `src/index.tsx` | Created (was index.ts — renamed for JSX) |
| `test/adapter.test.ts` | Created |
| `README.md` | Created |
| `docs/superpowers/VERIFY.md` | Created |
| `package.json` | Updated exports to `./src/index.tsx`, added `bun-types` dev dep |

---

## Manual E2E

**Status: PENDING USER VERIFICATION**

The `@opentui/*` runtime is bundled inside the opencode binary and cannot be
exercised in this environment. See `docs/superpowers/VERIFY.md` for the 8-step
checklist the user should run against a real opencode 1.17+ installation.
