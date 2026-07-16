/**
 * index.ts — opencode-coach TUI plugin entry point
 *
 * Exports a named `tui` export as required by TuiPluginModule.
 * (See SPIKE.md §1: module must have `tui: TuiPlugin`, no default required.)
 *
 * Wiring:
 * - Reads CoachConfig from plugin `options` (2nd param) and api.tuiConfig.
 * - Creates a SolidJS signal for recommendations.
 * - Builds the engine with adapter-wrapped client.
 * - Subscribes to session.idle via api.event.on().
 * - Registers sidebar_title and sidebar_content slots.
 * - Registers cleanup via api.lifecycle.onDispose().
 *
 * Type-gap note: TuiSlotPlugin is Omit<SolidPlugin<...>, "id"> from @opentui/solid,
 * which is not in node_modules. We cast the slot plugin object with `as TuiSlotPlugin`
 * after satisfying the structural shape. This is the narrowest possible cast — it only
 * covers the slot registration call and does not weaken any real logic.
 */

import type { TuiPlugin, TuiSlotPlugin } from "@opencode-ai/plugin/tui"
import { createSignal } from "solid-js"
import type { JSX } from "solid-js"
import { createEngine } from "./engine"
import { analyze } from "./analyzer"
import { DEFAULT_CONFIG, type CoachConfig, type Recommendation } from "./types"
import type { PluginOptions } from "@opencode-ai/plugin"
import { toAnalyzerClient, fetchPromptMessages } from "./adapter"
import { CoachSidebar } from "./sidebar"

// ---------------------------------------------------------------------------
// Config resolution
// ---------------------------------------------------------------------------
function readConfig(options: PluginOptions | undefined): CoachConfig {
  // Start with defaults, then overlay any keys present in plugin options.
  // Plugin options are passed as the second argument to the TuiPlugin fn.
  // api.tuiConfig holds TUI-level config (theme, binds, etc.) but not plugin-
  // specific keys, so we read coach-specific keys from options only.
  const cfg: CoachConfig = { ...DEFAULT_CONFIG }
  if (!options) return cfg
  if (typeof options["enabled"] === "boolean") cfg.enabled = options["enabled"]
  if (Array.isArray(options["categories"])) cfg.categories = options["categories"] as CoachConfig["categories"]
  if (typeof options["maxItems"] === "number") cfg.maxItems = options["maxItems"]
  if (typeof options["model"] === "string") cfg.model = options["model"]
  return cfg
}

// ---------------------------------------------------------------------------
// TUI plugin export (named `tui` per SPIKE.md §1)
// ---------------------------------------------------------------------------
export const tui: TuiPlugin = async (api, options, _meta) => {
  const getConfig = () => readConfig(options)

  // Reactive signal — set by the engine when new recommendations arrive
  const [recs, setRecs] = createSignal([] as Recommendation[])

  // Build the engine using the adapter-wrapped client
  const engine = createEngine({
    getConfig,
    getMessages: (sessionID) => fetchPromptMessages(api.client, sessionID),
    analyze: (parentSessionID, messages) =>
      analyze(toAnalyzerClient(api.client), parentSessionID, messages, getConfig()),
    setRecommendations: (r) => setRecs(r),
    log: (m) => {
      try {
        void api.client.app.log({
          service: "opencode-coach",
          level: "warn",
          message: m,
        })
      } catch {
        /* ignore logging failures */
      }
    },
  })

  // Subscribe to session.idle — api.event.on() returns an unsubscribe fn (SPIKE.md §3)
  //
  // Child-session guard (2026-07-15): multi-agent tools (dynflow, native
  // subagents) spawn child sessions that each emit session.idle on
  // completion — an idle STORM. Coaching only follows the MAIN conversation,
  // and every uncoached idle previously spawned a fresh analysis session
  // (create+prompt+delete), which on slow storage (NFS home) produced
  // intermittent `Failed query: insert into "part"` errors. Skip any session
  // that has a parentID; api.state.session.get is a synchronous state lookup
  // (tui.d.ts TuiState.session.get), fail-open when the session is unknown.
  const unsub = api.event.on("session.idle", (event) => {
    const sid = event.properties.sessionID
    try {
      if (api.state.session.get(sid)?.parentID) return
    } catch { /* fail-open: unknown lookup problems must not disable coaching */ }
    void engine.onIdle(sid)
  })

  // Register cleanup — api.lifecycle.onDispose() is confirmed in tui.d.ts lines 412-415
  api.lifecycle.onDispose(unsub)

  // ---------------------------------------------------------------------------
  // Slot registration
  //
  // Real API shape, confirmed against opencode v1.17.9 source and the
  // opencode-plugin-tps reference: register({ order, slots: { <slot>(ctx, props) } }).
  // Each slot is its own render fn keyed by slot name — NOT a single render that
  // switches on props.name. TuiSlotPlugin is Omit<SolidPlugin<...>, "id"> from
  // @opentui/solid; we build the object structurally and cast (the only type-gap cast).
  // ---------------------------------------------------------------------------
  api.slots.register({
    order: 200,
    slots: {
      sidebar_title: (_ctx: unknown, _props: { session_id: string; title: string }) =>
        (<text bold>Coach</text>) as unknown as JSX.Element,
      sidebar_content: (_ctx: unknown, _props: { session_id: string }) =>
        (<CoachSidebar recs={recs} />) as unknown as JSX.Element,
    },
  } as unknown as TuiSlotPlugin)
}
