/**
 * sidebar.tsx
 *
 * SolidJS component for the Coach sidebar panel.
 *
 * JSX element names (box / text) and style props are @opentui/core primitives.
 * @opentui/* is NOT in node_modules — it is bundled inside the opencode binary
 * and injected at plugin-load time. We use `declare module` shims below so that
 * TypeScript accepts the JSX elements without widening to `any` or disabling strict.
 *
 * Type-gap note: The shim attributes (flexDirection, marginBottom, bold, dim, padding)
 * match the observed prop names in opencode's builtin sidebar feature-plugins.
 * If opencode's actual opentui version uses different names, the runtime will still
 * work because Solid renders by passing props to the renderer directly; only the
 * TypeScript types would need updating.
 */

import { For, Show } from "solid-js"
import type { Accessor, JSX } from "solid-js"
import type { Recommendation } from "./types"

// ---------------------------------------------------------------------------
// @opentui/core shim — teaches TypeScript about the box/text intrinsics.
// This is a NARROW, DOCUMENTED cast; it does NOT disable strict mode or
// affect any real logic. The real types are supplied by the opencode binary.
// ---------------------------------------------------------------------------
declare module "solid-js/jsx-runtime" {
  namespace JSX {
    interface IntrinsicElements {
      box: {
        flexDirection?: "column" | "row"
        padding?: number
        marginBottom?: number
        children?: JSX.Element
      }
      text: {
        bold?: boolean
        dim?: boolean
        children?: JSX.Element | string
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Category display labels
// ---------------------------------------------------------------------------
const LABEL: Record<Recommendation["category"], string> = {
  prompting: "Prompting",
  agents: "Agents",
  memory: "AGENTS.md",
  feature: "Feature",
}

// ---------------------------------------------------------------------------
// CoachSidebar component
// ---------------------------------------------------------------------------
export function CoachSidebar(props: { recs: Accessor<Recommendation[]> }): JSX.Element {
  return (
    <box flexDirection="column" padding={1}>
      <Show
        when={props.recs().length > 0}
        fallback={
          <text>No coaching tips yet. Keep working — tips appear after each turn.</text>
        }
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
  ) as unknown as JSX.Element
}
