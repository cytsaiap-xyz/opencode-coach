# opencode-coach Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an opencode TUI plugin that, after each session goes idle, analyzes the full current session with the user's configured model and renders advice-only usage recommendations into a persistent right-sidebar panel.

**Architecture:** A single in-process TUI plugin (`@opencode-ai/plugin/tui`). It listens for `session.idle` on the event bus, reads the session via `client.session.messages`, runs a silent LLM analysis in a throwaway child session, dedupes the results, and renders them through SolidJS components registered into the `sidebar_content`/`sidebar_title` slots. All pure logic (parse, prompt, dedup, model resolution, message extraction) is isolated from the TUI API and unit-tested; the TUI-coupled view and entry wiring are built last and verified manually.

**Tech Stack:** TypeScript (ES modules), Bun runtime + `bun test`, `@opencode-ai/plugin` and `@opencode-ai/plugin/tui`, `@opencode-ai/sdk` (v1 client surface), SolidJS (provided by the opencode TUI runtime via `@opentui/solid`).

## Global Constraints

- **Language/modules:** TypeScript, ES modules (`"type": "module"`). No CommonJS.
- **Runtime/test:** Bun. Tests use `import { test, expect } from "bun:test"`.
- **opencode version floor:** TUI slot/sidebar API requires opencode ~v1.17+. Task 1 is a spike gate that confirms this before any TUI code is written.
- **Advice-only:** The plugin MUST NOT write files or modify the user's prompt. It only renders suggestions.
- **Never disrupt the user:** All analysis is wrapped so failures are logged (`client.app.log`) and never surfaced or thrown into the user's session. The throwaway analysis session is always deleted.
- **User's provider:** Analysis MUST use the model from the user's opencode config (`config.model`, format `"provider/model"`), falling back to `config.providers().default`. A plugin-config `model` override may supersede it.
- **SDK surface:** Code against the **v1** client the plugin is handed. It has **no** `format`/JSON-schema param on `session.prompt`; structured output is achieved by prompting for JSON and parsing defensively.
- **SDK result shape:** SDK calls resolve to `{ data: ... }`. e.g. `(await client.session.prompt(...)).data.parts`.
- **Categories (exact strings):** `"prompting" | "agents" | "memory" | "feature"`.

---

### Task 1: Project scaffold + TUI API version spike

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `test/smoke.test.ts`
- Create: `docs/superpowers/SPIKE.md`

**Interfaces:**
- Consumes: nothing.
- Produces: a working `bun test` setup for all later tasks, and a go/no-go decision recorded in `SPIKE.md` with the pinned `@opencode-ai/plugin/tui` slot-registration signature that Tasks 10 uses.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "opencode-coach",
  "version": "0.1.0",
  "type": "module",
  "description": "opencode usage-coaching sidebar plugin",
  "exports": { ".": "./src/index.ts" },
  "dependencies": {
    "@opencode-ai/plugin": "latest",
    "@opencode-ai/sdk": "latest"
  },
  "devDependencies": {
    "typescript": "^5",
    "solid-js": "^1"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "jsx": "preserve",
    "jsxImportSource": "solid-js",
    "types": ["bun-types"],
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src", "test"]
}
```

- [ ] **Step 3: Install deps**

Run: `bun install`
Expected: dependencies resolve; `node_modules/@opencode-ai/plugin` exists.

- [ ] **Step 4: Write a smoke test**

```ts
// test/smoke.test.ts
import { test, expect } from "bun:test"

test("bun test runs", () => {
  expect(1 + 1).toBe(2)
})
```

- [ ] **Step 5: Run the smoke test**

Run: `bun test test/smoke.test.ts`
Expected: PASS (1 test).

- [ ] **Step 6: Run the version/API spike**

Determine the installed opencode version and whether the TUI slot API exists.

Run: `opencode --version` (record it).
Run: `bun -e "import('@opencode-ai/plugin/tui').then(m => console.log(Object.keys(m))).catch(e => console.log('NO TUI EXPORT:', e.message))"`

Inspect the type definitions to pin the exact API:
Run: `cat node_modules/@opencode-ai/plugin/dist/tui.d.ts 2>/dev/null || find node_modules/@opencode-ai/plugin -name '*.d.ts' | xargs grep -l TuiHostSlotMap`

Record in `docs/superpowers/SPIKE.md`:
- opencode version.
- Whether `@opencode-ai/plugin/tui` resolves.
- The verbatim `TuiPlugin` type signature and how `api.slots.register(...)` is called (the `slots` object keys, the `sidebar_content`/`sidebar_title` render-function signature `(ctx, props) => JSX`, and the `props.session_id` field).
- How opencode discovers/loads a TUI plugin (file location, default vs named export).

- [ ] **Step 7: Decision gate (record in SPIKE.md)**

- If `@opencode-ai/plugin/tui` resolves **and** exposes `sidebar_content`: proceed with this plan as written. Update Task 10's code to match the pinned signature.
- If it does **not** resolve (version too old): STOP and report to the user. Tasks 2–9 (the pure core) are still valid, but Task 10 must be replaced with the toast + `/coach`-command fallback (server plugin) from the design's "Key risk" section. Do not invent a sidebar that the installed version cannot render.

- [ ] **Step 8: Commit**

```bash
git add package.json tsconfig.json test/smoke.test.ts docs/superpowers/SPIKE.md bun.lockb
git commit -m "chore: scaffold opencode-coach + TUI API spike"
```

---

### Task 2: Types and feature knowledge base

**Files:**
- Create: `src/types.ts`
- Create: `src/features.ts`
- Test: `test/features.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `type Category = "prompting" | "agents" | "memory" | "feature"`
  - `interface Recommendation { id: string; category: Category; title: string; detail: string; evidence?: string }`
  - `interface CoachConfig { enabled: boolean; categories: Category[]; maxItems: number; model?: string }`
  - `const DEFAULT_CONFIG: CoachConfig`
  - `interface Feature { id: string; name: string; summary: string; cue: string }`
  - `const FEATURES: Feature[]`

- [ ] **Step 1: Write the failing test**

```ts
// test/features.test.ts
import { test, expect } from "bun:test"
import { FEATURES } from "../src/features"
import { DEFAULT_CONFIG } from "../src/types"

test("FEATURES are well-formed and unique", () => {
  expect(FEATURES.length).toBeGreaterThan(3)
  const ids = new Set(FEATURES.map((f) => f.id))
  expect(ids.size).toBe(FEATURES.length)
  for (const f of FEATURES) {
    expect(f.name.length).toBeGreaterThan(0)
    expect(f.summary.length).toBeGreaterThan(0)
    expect(f.cue.length).toBeGreaterThan(0)
  }
})

test("DEFAULT_CONFIG enables all four categories", () => {
  expect(DEFAULT_CONFIG.enabled).toBe(true)
  expect(DEFAULT_CONFIG.categories).toEqual(["prompting", "agents", "memory", "feature"])
  expect(DEFAULT_CONFIG.maxItems).toBe(5)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/features.test.ts`
Expected: FAIL (cannot find module `../src/features`).

- [ ] **Step 3: Write `src/types.ts`**

```ts
export type Category = "prompting" | "agents" | "memory" | "feature"

export const CATEGORIES: Category[] = ["prompting", "agents", "memory", "feature"]

export interface Recommendation {
  id: string
  category: Category
  title: string
  detail: string
  evidence?: string
}

export interface CoachConfig {
  enabled: boolean
  categories: Category[]
  maxItems: number
  model?: string
}

export const DEFAULT_CONFIG: CoachConfig = {
  enabled: true,
  categories: ["prompting", "agents", "memory", "feature"],
  maxItems: 5,
}
```

- [ ] **Step 4: Write `src/features.ts`**

```ts
export interface Feature {
  id: string
  name: string
  summary: string
  cue: string
}

export const FEATURES: Feature[] = [
  { id: "init", name: "/init", summary: "Generate or update AGENTS.md by scanning the repo.", cue: "There is no AGENTS.md, or the user repeatedly explains project structure." },
  { id: "subagents", name: "Subagents", summary: "Delegate a scoped task to a subagent.", cue: "Large multi-file searches or parallelizable work is being done inline." },
  { id: "commands", name: "Custom commands", summary: "Save reusable prompts as /commands in .opencode/command/.", cue: "The user repeats the same multi-line instruction across turns." },
  { id: "model-switch", name: "Model switching", summary: "Switch models per task with /models.", cue: "A heavy task runs on a small model, or a trivial task on an expensive one." },
  { id: "agents-md", name: "AGENTS.md memory", summary: "Persist project rules and conventions in AGENTS.md.", cue: "The user re-explains conventions, the test command, or style preferences." },
  { id: "instructions", name: "instructions globs", summary: "Load extra rule files via the instructions config key.", cue: "The user has scattered guideline docs not loaded into context." },
]
```

- [ ] **Step 5: Run test to verify it passes**

Run: `bun test test/features.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add src/types.ts src/features.ts test/features.test.ts
git commit -m "feat: add Recommendation/config types and feature knowledge base"
```

---

### Task 3: Dedup helpers

**Files:**
- Create: `src/dedup.ts`
- Test: `test/dedup.test.ts`

**Interfaces:**
- Consumes: `Recommendation` from `src/types.ts`.
- Produces:
  - `recommendationId(category: string, title: string): string` — stable hash; ignores case/whitespace in title.
  - `mergeRecommendations(existing: Recommendation[], incoming: Recommendation[], seen: Set<string>, maxItems: number): { next: Recommendation[]; seen: Set<string> }` — drops incoming whose id is in `seen`, prepends remaining fresh ones, caps to `maxItems`, returns the grown `seen` set.

- [ ] **Step 1: Write the failing test**

```ts
// test/dedup.test.ts
import { test, expect } from "bun:test"
import { recommendationId, mergeRecommendations } from "../src/dedup"
import type { Recommendation } from "../src/types"

function rec(id: string, title: string): Recommendation {
  return { id, category: "prompting", title, detail: "d" }
}

test("recommendationId is stable across case and whitespace", () => {
  const a = recommendationId("prompting", "Be   more Specific")
  const b = recommendationId("prompting", "be more specific")
  expect(a).toBe(b)
})

test("recommendationId differs by category", () => {
  expect(recommendationId("prompting", "x")).not.toBe(recommendationId("memory", "x"))
})

test("mergeRecommendations drops already-seen ids", () => {
  const seen = new Set<string>(["1"])
  const { next, seen: nextSeen } = mergeRecommendations([], [rec("1", "old"), rec("2", "new")], seen, 5)
  expect(next.map((r) => r.id)).toEqual(["2"])
  expect(nextSeen.has("2")).toBe(true)
})

test("mergeRecommendations prepends fresh and caps to maxItems", () => {
  const existing = [rec("a", "a"), rec("b", "b")]
  const { next } = mergeRecommendations(existing, [rec("c", "c")], new Set(), 2)
  expect(next.map((r) => r.id)).toEqual(["c", "a"])
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/dedup.test.ts`
Expected: FAIL (cannot find module `../src/dedup`).

- [ ] **Step 3: Write `src/dedup.ts`**

```ts
import type { Recommendation } from "./types"

export function recommendationId(category: string, title: string): string {
  const norm = `${category}:${title.toLowerCase().replace(/\s+/g, " ").trim()}`
  let h = 5381
  for (let i = 0; i < norm.length; i++) {
    h = ((h << 5) + h + norm.charCodeAt(i)) >>> 0
  }
  return h.toString(36)
}

export function mergeRecommendations(
  existing: Recommendation[],
  incoming: Recommendation[],
  seen: Set<string>,
  maxItems: number,
): { next: Recommendation[]; seen: Set<string> } {
  const fresh = incoming.filter((r) => !seen.has(r.id))
  const nextSeen = new Set(seen)
  for (const r of fresh) nextSeen.add(r.id)
  const next = [...fresh, ...existing].slice(0, maxItems)
  return { next, seen: nextSeen }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/dedup.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/dedup.ts test/dedup.test.ts
git commit -m "feat: add recommendation id hashing and dedup merge"
```

---

### Task 4: Defensive recommendation parser

**Files:**
- Create: `src/parse.ts`
- Test: `test/parse.test.ts`

**Interfaces:**
- Consumes: `Recommendation`, `CATEGORIES` from `src/types.ts`; `recommendationId` from `src/dedup.ts`.
- Produces: `parseRecommendations(raw: string): Recommendation[]` — extracts a JSON array from possibly-fenced, prose-wrapped model output; validates each entry; assigns `id` via `recommendationId`; drops malformed entries; returns `[]` on unparseable input.

- [ ] **Step 1: Write the failing test**

```ts
// test/parse.test.ts
import { test, expect } from "bun:test"
import { parseRecommendations } from "../src/parse"

test("parses a clean JSON array", () => {
  const raw = JSON.stringify([
    { category: "prompting", title: "Be specific", detail: "Add detail." },
  ])
  const out = parseRecommendations(raw)
  expect(out.length).toBe(1)
  expect(out[0].category).toBe("prompting")
  expect(out[0].id.length).toBeGreaterThan(0)
})

test("strips markdown code fences", () => {
  const raw = "Here you go:\n```json\n[{\"category\":\"memory\",\"title\":\"Add test cmd\",\"detail\":\"x\"}]\n```\nThanks!"
  const out = parseRecommendations(raw)
  expect(out.length).toBe(1)
  expect(out[0].category).toBe("memory")
})

test("accepts a wrapper object with a recommendations array", () => {
  const raw = JSON.stringify({ recommendations: [{ category: "feature", title: "Try /init", detail: "x" }] })
  expect(parseRecommendations(raw).length).toBe(1)
})

test("drops entries with unknown category or missing fields", () => {
  const raw = JSON.stringify([
    { category: "bogus", title: "x", detail: "y" },
    { category: "agents", title: "", detail: "y" },
    { category: "agents", title: "ok", detail: "y" },
  ])
  const out = parseRecommendations(raw)
  expect(out.map((r) => r.title)).toEqual(["ok"])
})

test("returns [] on non-JSON garbage", () => {
  expect(parseRecommendations("no json here")).toEqual([])
  expect(parseRecommendations("")).toEqual([])
  expect(parseRecommendations("[unterminated")).toEqual([])
})

test("captures optional evidence", () => {
  const raw = JSON.stringify([{ category: "prompting", title: "t", detail: "d", evidence: "turn 3" }])
  expect(parseRecommendations(raw)[0].evidence).toBe("turn 3")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/parse.test.ts`
Expected: FAIL (cannot find module `../src/parse`).

- [ ] **Step 3: Write `src/parse.ts`**

```ts
import type { Recommendation, Category } from "./types"
import { CATEGORIES } from "./types"
import { recommendationId } from "./dedup"

export function parseRecommendations(raw: string): Recommendation[] {
  const json = extractJson(raw)
  if (!json) return []
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return []
  }
  const arr = Array.isArray(data)
    ? data
    : (data as { recommendations?: unknown })?.recommendations
  if (!Array.isArray(arr)) return []
  const out: Recommendation[] = []
  for (const item of arr) {
    const rec = coerce(item)
    if (rec) out.push(rec)
  }
  return out
}

function extractJson(raw: string): string | null {
  if (!raw) return null
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fence ? fence[1] : raw
  const start = body.search(/[\[{]/)
  if (start === -1) return null
  const open = body[start]
  const close = open === "[" ? "]" : "}"
  const end = body.lastIndexOf(close)
  if (end <= start) return null
  return body.slice(start, end + 1)
}

function coerce(item: unknown): Recommendation | null {
  if (!item || typeof item !== "object") return null
  const o = item as Record<string, unknown>
  const category = o.category as Category
  if (!CATEGORIES.includes(category)) return null
  const title = typeof o.title === "string" ? o.title.trim() : ""
  const detail = typeof o.detail === "string" ? o.detail.trim() : ""
  if (!title || !detail) return null
  const evidence = typeof o.evidence === "string" && o.evidence.trim() ? o.evidence.trim() : undefined
  return { id: recommendationId(category, title), category, title, detail, evidence }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/parse.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/parse.ts test/parse.test.ts
git commit -m "feat: add defensive recommendation parser"
```

---

### Task 5: Prompt builders

**Files:**
- Create: `src/prompt.ts`
- Test: `test/prompt.test.ts`

**Interfaces:**
- Consumes: `Feature` from `src/features.ts`; `Category` from `src/types.ts`.
- Produces:
  - `interface PromptMessage { role: "user" | "assistant"; text: string }`
  - `buildSystemPrompt(categories: Category[], features: Feature[]): string`
  - `buildUserPrompt(messages: PromptMessage[]): string`

- [ ] **Step 1: Write the failing test**

```ts
// test/prompt.test.ts
import { test, expect } from "bun:test"
import { buildSystemPrompt, buildUserPrompt } from "../src/prompt"
import { FEATURES } from "../src/features"

test("system prompt lists requested categories and feature names", () => {
  const sys = buildSystemPrompt(["feature", "memory"], FEATURES)
  expect(sys).toContain("feature")
  expect(sys).toContain("memory")
  expect(sys).toContain("/init")
  expect(sys.toLowerCase()).toContain("json")
})

test("user prompt renders the transcript with roles", () => {
  const out = buildUserPrompt([
    { role: "user", text: "fix the bug" },
    { role: "assistant", text: "done" },
  ])
  expect(out).toContain("USER: fix the bug")
  expect(out).toContain("ASSISTANT: done")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/prompt.test.ts`
Expected: FAIL (cannot find module `../src/prompt`).

- [ ] **Step 3: Write `src/prompt.ts`**

```ts
import type { Feature } from "./features"
import type { Category } from "./types"

export interface PromptMessage {
  role: "user" | "assistant"
  text: string
}

export function buildSystemPrompt(categories: Category[], features: Feature[]): string {
  const featureList = features
    .map((f) => `- ${f.name}: ${f.summary} (suggest when: ${f.cue})`)
    .join("\n")
  return [
    "You are a usage coach for opencode, an AI coding agent.",
    "Analyze the conversation transcript and produce concrete, specific recommendations",
    "that help the user work more effectively.",
    "",
    "Only use these categories: " + categories.join(", ") + ".",
    "Category meanings:",
    "- prompting: how the user phrases requests and structures their work.",
    "- agents: when and how to delegate to subagents.",
    "- memory: concrete additions to AGENTS.md the user keeps re-explaining.",
    "- feature: opencode features the user is not using. Only from this list:",
    featureList,
    "",
    "Rules:",
    "- Base every recommendation on evidence in the transcript.",
    "- Be specific and actionable. No generic advice.",
    "- If nothing is worth saying, return an empty array.",
    "",
    "Respond with ONLY a JSON array (no prose) of objects with this exact shape:",
    '{"category": <one category>, "title": <short headline>, "detail": <1-2 sentences>, "evidence": <what in the transcript triggered it>}',
  ].join("\n")
}

export function buildUserPrompt(messages: PromptMessage[]): string {
  const transcript = messages
    .map((m) => `${m.role.toUpperCase()}: ${m.text}`)
    .join("\n\n")
  return `Conversation transcript:\n\n${transcript}`
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/prompt.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/prompt.ts test/prompt.test.ts
git commit -m "feat: add analysis prompt builders"
```

---

### Task 6: Model resolution

**Files:**
- Create: `src/model.ts`
- Test: `test/model.test.ts`

**Interfaces:**
- Consumes: nothing from the project.
- Produces:
  - `interface ModelRef { providerID: string; modelID: string }`
  - `interface ConfigClient { config: { get(): Promise<{ data?: { model?: string } }>; providers(): Promise<{ data?: { default?: Record<string, string> } }> } }`
  - `parseModelString(s: string | undefined): ModelRef | null`
  - `resolveModel(client: ConfigClient, override?: string): Promise<ModelRef | null>` — override → `config.model` → first entry of `config.providers().default` → `null`.

- [ ] **Step 1: Write the failing test**

```ts
// test/model.test.ts
import { test, expect } from "bun:test"
import { parseModelString, resolveModel } from "../src/model"

test("parseModelString splits provider/model", () => {
  expect(parseModelString("anthropic/claude-3")).toEqual({ providerID: "anthropic", modelID: "claude-3" })
})

test("parseModelString rejects malformed input", () => {
  expect(parseModelString(undefined)).toBeNull()
  expect(parseModelString("noslash")).toBeNull()
  expect(parseModelString("/leading")).toBeNull()
  expect(parseModelString("trailing/")).toBeNull()
})

test("resolveModel prefers override, then config, then providers default", async () => {
  const client = {
    config: {
      get: async () => ({ data: { model: "openai/gpt-x" } }),
      providers: async () => ({ data: { default: { google: "gemini-y" } } }),
    },
  }
  expect(await resolveModel(client, "anthropic/claude-3")).toEqual({ providerID: "anthropic", modelID: "claude-3" })
  expect(await resolveModel(client)).toEqual({ providerID: "openai", modelID: "gpt-x" })

  const noConfig = {
    config: {
      get: async () => ({ data: {} }),
      providers: async () => ({ data: { default: { google: "gemini-y" } } }),
    },
  }
  expect(await resolveModel(noConfig)).toEqual({ providerID: "google", modelID: "gemini-y" })
})

test("resolveModel returns null when nothing is configured", async () => {
  const client = {
    config: { get: async () => ({ data: {} }), providers: async () => ({ data: {} }) },
  }
  expect(await resolveModel(client)).toBeNull()
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/model.test.ts`
Expected: FAIL (cannot find module `../src/model`).

- [ ] **Step 3: Write `src/model.ts`**

```ts
export interface ModelRef {
  providerID: string
  modelID: string
}

export interface ConfigClient {
  config: {
    get(): Promise<{ data?: { model?: string } }>
    providers(): Promise<{ data?: { default?: Record<string, string> } }>
  }
}

export function parseModelString(s: string | undefined): ModelRef | null {
  if (!s || typeof s !== "string") return null
  const idx = s.indexOf("/")
  if (idx <= 0 || idx === s.length - 1) return null
  return { providerID: s.slice(0, idx), modelID: s.slice(idx + 1) }
}

export async function resolveModel(client: ConfigClient, override?: string): Promise<ModelRef | null> {
  const fromOverride = parseModelString(override)
  if (fromOverride) return fromOverride
  const cfg = await client.config.get()
  const fromCfg = parseModelString(cfg?.data?.model)
  if (fromCfg) return fromCfg
  const provs = await client.config.providers()
  const def = provs?.data?.default
  if (def) {
    const entries = Object.entries(def)
    if (entries.length > 0) {
      const [providerID, modelID] = entries[0]
      if (providerID && modelID) return { providerID, modelID }
    }
  }
  return null
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/model.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/model.ts test/model.test.ts
git commit -m "feat: resolve analysis model from user config"
```

---

### Task 7: Message extraction

**Files:**
- Create: `src/messages.ts`
- Test: `test/messages.test.ts`

**Interfaces:**
- Consumes: `PromptMessage` from `src/prompt.ts`.
- Produces: `toPromptMessages(raw: Array<{ info: { role?: string }; parts: Array<{ type: string; text?: string }> }>): PromptMessage[]` — keeps only `user`/`assistant` entries, joins their text parts, drops empty.

- [ ] **Step 1: Write the failing test**

```ts
// test/messages.test.ts
import { test, expect } from "bun:test"
import { toPromptMessages } from "../src/messages"

test("extracts text parts for user and assistant", () => {
  const raw = [
    { info: { role: "user" }, parts: [{ type: "text", text: "hello" }, { type: "file", text: undefined }] },
    { info: { role: "assistant" }, parts: [{ type: "text", text: "world" }] },
  ]
  expect(toPromptMessages(raw)).toEqual([
    { role: "user", text: "hello" },
    { role: "assistant", text: "world" },
  ])
})

test("skips non-conversational roles and empty messages", () => {
  const raw = [
    { info: { role: "system" }, parts: [{ type: "text", text: "x" }] },
    { info: { role: "user" }, parts: [{ type: "tool", text: undefined }] },
    { info: { role: "user" }, parts: [{ type: "text", text: "keep" }] },
  ]
  expect(toPromptMessages(raw)).toEqual([{ role: "user", text: "keep" }])
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/messages.test.ts`
Expected: FAIL (cannot find module `../src/messages`).

- [ ] **Step 3: Write `src/messages.ts`**

```ts
import type { PromptMessage } from "./prompt"

interface RawEntry {
  info: { role?: string }
  parts: Array<{ type: string; text?: string }>
}

export function toPromptMessages(raw: RawEntry[]): PromptMessage[] {
  const out: PromptMessage[] = []
  for (const entry of raw ?? []) {
    const role = entry.info?.role
    if (role !== "user" && role !== "assistant") continue
    const text = (entry.parts ?? [])
      .filter((p) => p.type === "text" && typeof p.text === "string")
      .map((p) => p.text as string)
      .join("\n")
      .trim()
    if (text) out.push({ role, text })
  }
  return out
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/messages.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/messages.ts test/messages.test.ts
git commit -m "feat: extract prompt messages from session history"
```

---

### Task 8: Analyzer (silent LLM call)

**Files:**
- Create: `src/analyzer.ts`
- Test: `test/analyzer.test.ts`

**Interfaces:**
- Consumes: `CoachConfig`, `Recommendation` from `src/types.ts`; `FEATURES`; `buildSystemPrompt`/`buildUserPrompt`/`PromptMessage`; `resolveModel`; `parseRecommendations`.
- Produces:
  - `interface AnalyzerClient` (the minimal `config` + `session.create/prompt/delete` surface).
  - `analyze(client: AnalyzerClient, parentSessionID: string, messages: PromptMessage[], config: CoachConfig): Promise<Recommendation[]>` — resolves model, creates a child session, prompts it (no `noReply` — we want the reply), extracts text, parses, filters to configured categories, caps to `maxItems`, and **always deletes** the child session.

> **Note (refines the spec):** the design's silent-call snippet showed `noReply: true`; that flag suppresses generation and is wrong here. The analysis call must let the model reply, so `noReply` is omitted.

- [ ] **Step 1: Write the failing test**

```ts
// test/analyzer.test.ts
import { test, expect } from "bun:test"
import { analyze } from "../src/analyzer"
import { DEFAULT_CONFIG } from "../src/types"

function fakeClient(responseText: string, calls: any) {
  return {
    config: {
      get: async () => ({ data: { model: "anthropic/claude-3" } }),
      providers: async () => ({ data: {} }),
    },
    session: {
      create: async (opts: any) => {
        calls.created = opts
        return { data: { id: "throwaway-1" } }
      },
      prompt: async (opts: any) => {
        calls.prompt = opts
        return { data: { parts: [{ type: "text", text: responseText }] } }
      },
      delete: async (opts: any) => {
        calls.deleted = opts.path.id
        return {}
      },
    },
  }
}

test("creates child session, calls model, parses, deletes", async () => {
  const calls: any = {}
  const text = JSON.stringify([{ category: "prompting", title: "Be specific", detail: "x" }])
  const out = await analyze(fakeClient(text, calls), "user-session", [{ role: "user", text: "hi" }], DEFAULT_CONFIG)

  expect(out.length).toBe(1)
  expect(calls.created.body.parentID).toBe("user-session")
  expect(calls.prompt.body.model).toEqual({ providerID: "anthropic", modelID: "claude-3" })
  expect(calls.prompt.body.noReply).toBeUndefined()
  expect(calls.deleted).toBe("throwaway-1")
})

test("deletes session even when prompt throws", async () => {
  const calls: any = {}
  const client: any = {
    config: { get: async () => ({ data: { model: "a/b" } }), providers: async () => ({ data: {} }) },
    session: {
      create: async () => ({ data: { id: "tw" } }),
      prompt: async () => { throw new Error("boom") },
      delete: async (opts: any) => { calls.deleted = opts.path.id },
    },
  }
  const out = await analyze(client, "s", [{ role: "user", text: "hi" }], DEFAULT_CONFIG)
  expect(out).toEqual([])
  expect(calls.deleted).toBe("tw")
})

test("returns [] when no model resolves (no session created)", async () => {
  const calls: any = {}
  const client: any = {
    config: { get: async () => ({ data: {} }), providers: async () => ({ data: {} }) },
    session: { create: async () => { calls.created = true; return { data: { id: "x" } } }, prompt: async () => ({ data: { parts: [] } }), delete: async () => {} },
  }
  const out = await analyze(client, "s", [{ role: "user", text: "hi" }], DEFAULT_CONFIG)
  expect(out).toEqual([])
  expect(calls.created).toBeUndefined()
})

test("filters out categories not in config and caps to maxItems", async () => {
  const calls: any = {}
  const text = JSON.stringify([
    { category: "prompting", title: "a", detail: "x" },
    { category: "feature", title: "b", detail: "x" },
    { category: "memory", title: "c", detail: "x" },
  ])
  const cfg = { ...DEFAULT_CONFIG, categories: ["prompting", "memory"] as any, maxItems: 1 }
  const out = await analyze(fakeClient(text, calls), "s", [{ role: "user", text: "hi" }], cfg)
  expect(out.length).toBe(1)
  expect(["prompting", "memory"]).toContain(out[0].category)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/analyzer.test.ts`
Expected: FAIL (cannot find module `../src/analyzer`).

- [ ] **Step 3: Write `src/analyzer.ts`**

```ts
import type { Recommendation, CoachConfig } from "./types"
import { FEATURES } from "./features"
import { buildSystemPrompt, buildUserPrompt, type PromptMessage } from "./prompt"
import { resolveModel } from "./model"
import { parseRecommendations } from "./parse"

export interface AnalyzerClient {
  config: {
    get(): Promise<{ data?: { model?: string } }>
    providers(): Promise<{ data?: { default?: Record<string, string> } }>
  }
  session: {
    create(opts: { body: { parentID?: string; title?: string } }): Promise<{ data: { id: string } }>
    prompt(opts: {
      path: { id: string }
      body: {
        model: { providerID: string; modelID: string }
        system: string
        parts: Array<{ type: "text"; text: string }>
      }
    }): Promise<{ data: { parts: Array<{ type: string; text?: string }> } }>
    delete(opts: { path: { id: string } }): Promise<unknown>
  }
}

export async function analyze(
  client: AnalyzerClient,
  parentSessionID: string,
  messages: PromptMessage[],
  config: CoachConfig,
): Promise<Recommendation[]> {
  const model = await resolveModel(client.config, config.model)
  if (!model) return []

  const system = buildSystemPrompt(config.categories, FEATURES)
  const user = buildUserPrompt(messages)

  let sessionID: string | undefined
  try {
    const created = await client.session.create({ body: { parentID: parentSessionID, title: "coach-analysis" } })
    sessionID = created.data.id
    const res = await client.session.prompt({
      path: { id: sessionID },
      body: { model, system, parts: [{ type: "text", text: user }] },
    })
    const text = (res.data.parts ?? [])
      .filter((p) => p.type === "text")
      .map((p) => p.text ?? "")
      .join("")
    return parseRecommendations(text)
      .filter((r) => config.categories.includes(r.category))
      .slice(0, config.maxItems)
  } catch {
    return []
  } finally {
    if (sessionID) {
      try {
        await client.session.delete({ path: { id: sessionID } })
      } catch {
        /* ignore cleanup failure */
      }
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/analyzer.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/analyzer.ts test/analyzer.test.ts
git commit -m "feat: add silent-LLM analyzer with throwaway child session"
```

---

### Task 9: Engine (idle orchestration, throttle, dedup)

**Files:**
- Create: `src/engine.ts`
- Test: `test/engine.test.ts`

**Interfaces:**
- Consumes: `Recommendation`, `CoachConfig` from `src/types.ts`; `mergeRecommendations`; `PromptMessage`.
- Produces:
  - `interface EngineDeps { analyze: (parentSessionID: string, messages: PromptMessage[]) => Promise<Recommendation[]>; getMessages: (sessionID: string) => Promise<PromptMessage[]>; getConfig: () => CoachConfig; setRecommendations: (recs: Recommendation[]) => void; log?: (msg: string) => void }`
  - `createEngine(deps: EngineDeps): { onIdle: (sessionID: string) => Promise<void> }`
  - Behavior: skips when `!config.enabled`; skips re-entrant runs; skips when no new **user** message since the last run for that session; on success merges+dedupes and calls `setRecommendations`; never throws (logs instead).

- [ ] **Step 1: Write the failing test**

```ts
// test/engine.test.ts
import { test, expect } from "bun:test"
import { createEngine } from "../src/engine"
import { DEFAULT_CONFIG } from "../src/types"
import type { Recommendation } from "../src/types"

function rec(title: string): Recommendation {
  return { id: title, category: "prompting", title, detail: "d" }
}

test("runs analysis and publishes recommendations on first idle", async () => {
  let published: Recommendation[] = []
  const engine = createEngine({
    analyze: async () => [rec("a")],
    getMessages: async () => [{ role: "user", text: "hi" }],
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: (r) => { published = r },
  })
  await engine.onIdle("s1")
  expect(published.map((r) => r.title)).toEqual(["a"])
})

test("skips when disabled", async () => {
  let called = false
  const engine = createEngine({
    analyze: async () => { called = true; return [] },
    getMessages: async () => [{ role: "user", text: "hi" }],
    getConfig: () => ({ ...DEFAULT_CONFIG, enabled: false }),
    setRecommendations: () => {},
  })
  await engine.onIdle("s1")
  expect(called).toBe(false)
})

test("skips re-run when no new user message", async () => {
  let runs = 0
  let msgs = [{ role: "user" as const, text: "hi" }]
  const engine = createEngine({
    analyze: async () => { runs++; return [rec("a")] },
    getMessages: async () => msgs,
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: () => {},
  })
  await engine.onIdle("s1")
  await engine.onIdle("s1")          // same message count -> skip
  expect(runs).toBe(1)
  msgs = [{ role: "user", text: "hi" }, { role: "user", text: "again" }]
  await engine.onIdle("s1")          // new user message -> run
  expect(runs).toBe(2)
})

test("dedupes already-shown recommendations across runs", async () => {
  let published: Recommendation[] = []
  let msgs = [{ role: "user" as const, text: "1" }]
  const engine = createEngine({
    analyze: async () => [rec("dup"), rec("fresh")],
    getMessages: async () => msgs,
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: (r) => { published = r },
  })
  await engine.onIdle("s1")
  msgs = [{ role: "user", text: "1" }, { role: "user", text: "2" }]
  await engine.onIdle("s1")
  // "dup" and "fresh" already seen in run 1; run 2 adds nothing new
  expect(published.map((r) => r.title).sort()).toEqual(["dup", "fresh"])
})

test("never throws when analyze rejects; logs instead", async () => {
  let logged = ""
  const engine = createEngine({
    analyze: async () => { throw new Error("nope") },
    getMessages: async () => [{ role: "user", text: "hi" }],
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: () => {},
    log: (m) => { logged = m },
  })
  await engine.onIdle("s1")
  expect(logged).toContain("nope")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/engine.test.ts`
Expected: FAIL (cannot find module `../src/engine`).

- [ ] **Step 3: Write `src/engine.ts`**

```ts
import type { Recommendation, CoachConfig } from "./types"
import { mergeRecommendations } from "./dedup"
import type { PromptMessage } from "./prompt"

export interface EngineDeps {
  analyze: (parentSessionID: string, messages: PromptMessage[]) => Promise<Recommendation[]>
  getMessages: (sessionID: string) => Promise<PromptMessage[]>
  getConfig: () => CoachConfig
  setRecommendations: (recs: Recommendation[]) => void
  log?: (msg: string) => void
}

export function createEngine(deps: EngineDeps) {
  let seen = new Set<string>()
  let current: Recommendation[] = []
  const lastUserCount = new Map<string, number>()
  let running = false

  async function onIdle(sessionID: string): Promise<void> {
    const config = deps.getConfig()
    if (!config.enabled) return
    if (running) return
    running = true
    try {
      const messages = await deps.getMessages(sessionID)
      const userCount = messages.filter((m) => m.role === "user").length
      const prev = lastUserCount.get(sessionID) ?? 0
      if (userCount <= prev) return
      lastUserCount.set(sessionID, userCount)

      const incoming = await deps.analyze(sessionID, messages)
      const merged = mergeRecommendations(current, incoming, seen, config.maxItems)
      seen = merged.seen
      current = merged.next
      deps.setRecommendations(current)
    } catch (e) {
      deps.log?.(`opencode-coach: analysis failed: ${String(e)}`)
    } finally {
      running = false
    }
  }

  return { onIdle }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/engine.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Run the full suite**

Run: `bun test`
Expected: PASS (all tasks 2–9 green).

- [ ] **Step 6: Commit**

```bash
git add src/engine.ts test/engine.test.ts
git commit -m "feat: add idle-driven engine with throttle and dedup"
```

---

### Task 10: TUI sidebar view + plugin entry (integration)

> **Depends on the Task 1 spike.** The exact import path, plugin export shape, and `api.slots.register` signature MUST match what `SPIKE.md` recorded. The code below uses the researched shape; adjust property/method names to the pinned signature before running. This task is verified manually (SolidJS-in-TUI is not unit-tested).

**Files:**
- Create: `src/sidebar.tsx`
- Create: `src/index.ts`
- Create: `README.md`

**Interfaces:**
- Consumes: `createEngine`/`EngineDeps`; `analyze`; `toPromptMessages`; `DEFAULT_CONFIG`/`CoachConfig`/`Recommendation`.
- Produces: the default TUI-plugin export opencode loads. Wires the event bus (`session.idle`) to `engine.onIdle`, supplies a reactive signal of `Recommendation[]`, and registers `CoachSidebar` into the `sidebar_content` slot (and a title into `sidebar_title`).

- [ ] **Step 1: Write `src/sidebar.tsx`**

```tsx
import { For, Show } from "solid-js"
import type { Accessor } from "solid-js"
import type { Recommendation } from "./types"

const LABEL: Record<Recommendation["category"], string> = {
  prompting: "Prompting",
  agents: "Agents",
  memory: "AGENTS.md",
  feature: "Feature",
}

export function CoachSidebar(props: { recs: Accessor<Recommendation[]> }) {
  return (
    <box flexDirection="column" padding={1}>
      <Show
        when={props.recs().length > 0}
        fallback={<text>No coaching tips yet. Keep working — tips appear after each turn.</text>}
      >
        <For each={props.recs()}>
          {(r) => (
            <box flexDirection="column" marginBottom={1}>
              <text bold>{`[${LABEL[r.category]}] ${r.title}`}</text>
              <text>{r.detail}</text>
              <Show when={r.evidence}>
                <text dim>{`why: ${r.evidence}`}</text>
              </Show>
            </box>
          )}
        </For>
      </Show>
    </box>
  )
}
```

> The JSX element names (`box`/`text`) and style props are opentui primitives; confirm the exact element/prop names from `SPIKE.md` (the builtin sidebar feature-plugins are the reference) and adjust.

- [ ] **Step 2: Write `src/index.ts`**

```ts
import type { TuiPlugin } from "@opencode-ai/plugin/tui"
import { createSignal } from "solid-js"
import { createEngine } from "./engine"
import { analyze } from "./analyzer"
import { toPromptMessages } from "./messages"
import { DEFAULT_CONFIG, type CoachConfig, type Recommendation } from "./types"
import { CoachSidebar } from "./sidebar"

export const CoachPlugin: TuiPlugin = async (api) => {
  const [recs, setRecs] = createSignal<Recommendation[]>([])

  const readConfig = (): CoachConfig => {
    // Merge plugin-specific config out of opencode config if present; else defaults.
    // Pin the exact accessor from SPIKE.md (e.g. api.tuiConfig / api.client.config.get()).
    return DEFAULT_CONFIG
  }

  const engine = createEngine({
    getConfig: readConfig,
    getMessages: async (sessionID) => {
      const res = await api.client.session.messages({ path: { id: sessionID } })
      return toPromptMessages(res.data ?? [])
    },
    analyze: (parentSessionID, messages) =>
      analyze(api.client as any, parentSessionID, messages, readConfig()),
    setRecommendations: (r) => setRecs(r),
    log: (m) => api.client.app.log({ body: { service: "opencode-coach", level: "warn", message: m } }),
  })

  api.event.subscribe?.((evt: { type: string; properties?: { sessionID?: string } }) => {
    if (evt.type === "session.idle" && evt.properties?.sessionID) {
      void engine.onIdle(evt.properties.sessionID)
    }
  })

  api.slots.register({
    order: 200,
    slots: {
      sidebar_title: () => <text bold>Coach</text>,
      sidebar_content: () => <CoachSidebar recs={recs} />,
    },
  })
}

export default CoachPlugin
```

> Pin these against `SPIKE.md`: the event-subscription call (`api.event.subscribe` vs `api.event.on`), the `session.idle` payload field holding the session id, the `api.slots.register` shape, and the config accessor. The `analyze`/`engine`/`toPromptMessages` calls are stable (already tested).

- [ ] **Step 3: Type-check**

Run: `bunx tsc --noEmit`
Expected: no type errors (after pinning signatures to SPIKE.md). Fix mismatches against the real `@opencode-ai/plugin/tui` types.

- [ ] **Step 4: Write `README.md`**

````markdown
# opencode-coach

An opencode TUI plugin that coaches you on using opencode and agents more
effectively. After each turn, it analyzes the current session with your own
configured model and shows advice-only tips in the right sidebar.

## Categories

- **Prompting** — how you phrase and structure requests
- **Agents** — when to delegate to subagents
- **AGENTS.md** — project memory you keep re-explaining
- **Feature** — opencode features you aren't using

## Install

Copy or symlink this directory into `~/.config/opencode/plugin/opencode-coach`
(global) or `.opencode/plugin/opencode-coach` (project), then restart opencode.

## Config (opencode config)

| Key | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | Master on/off |
| `categories` | all four | Which advice categories to show |
| `maxItems` | `5` | Max tips in the panel |
| `model` | your main model | Override the analysis model |

Requires opencode with the TUI plugin/slot API (~v1.17+).
````

- [ ] **Step 5: Manual end-to-end verification**

Install per README into a test opencode setup, restart opencode, and:
1. Open a session and complete one real turn.
2. Confirm the sidebar shows a "Coach" section after the session goes idle.
3. Confirm tips render and do not reappear identically every turn.
4. Confirm no throwaway "coach-analysis" session appears in the session picker.
5. Confirm the user's conversation is never interrupted by analysis.

Record the result in `SPIKE.md` (or a new `docs/superpowers/VERIFY.md`).

- [ ] **Step 6: Commit**

```bash
git add src/sidebar.tsx src/index.ts README.md docs/superpowers/
git commit -m "feat: add TUI sidebar view and plugin entry wiring"
```

---

## Self-Review

**Spec coverage:**
- Automatic on `session.idle` → Task 9 (engine) + Task 10 (event wiring). ✓
- Right-sidebar surface → Task 10 (`sidebar_content`/`sidebar_title`). ✓
- Four advice categories → Task 2 (types) + Task 5 (prompt) + Task 4 (parse validates them). ✓
- Full current session input → Task 7 (messages) + Task 10 (`session.messages`). ✓
- User's configured main model → Task 6 (resolveModel) + Task 8 (analyzer passes `model`). ✓
- Advice-only (no writes) → no file-write code anywhere; README + constraints state it. ✓
- Silent child-session call → Task 8. ✓ (with the `noReply` correction noted)
- Defensive JSON parsing on v1 client → Task 4. ✓
- Noise control (debounce/dedupe/cap) → Task 3 + Task 9. ✓
- Config (enabled/categories/maxItems/model) → Task 2 (shape) + Task 10 (accessor, pinned to spike). ✓
- Error handling never disrupts user → Task 8 (try/finally) + Task 9 (catch+log). ✓
- Version risk gate → Task 1 spike. ✓
- Feature knowledge base → Task 2. ✓

**Placeholder scan:** No "TBD/TODO" in executable steps. The only deferred items are the spike-pinned TUI signatures in Task 10, which is correct: those signatures genuinely cannot be fabricated and the spike's job is to supply them. Every pure-logic task has complete, runnable code and tests.

**Type consistency:** `Recommendation`/`Category`/`CoachConfig` are defined once in Task 2 and consumed unchanged. `PromptMessage` defined in Task 5, reused in 7/8/9. `ModelRef` from Task 6 used in Task 8's `prompt` body. `mergeRecommendations` signature identical in Tasks 3 and 9. `analyze` signature identical in Tasks 8 and 10. ✓
