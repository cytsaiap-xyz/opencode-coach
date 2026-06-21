/**
 * adapter.ts
 *
 * Bridges the real v2 OpencodeClient (flat-arg SDK) to the AnalyzerClient
 * interface expected by src/analyzer.ts (which uses wrapped body/path shapes).
 *
 * Key decisions:
 *
 * 1. config.get(): Maps api.client.config.get() -> { data?: { model?: string } }.
 *    The v2 Config type has model?: string at the top level. Source: sdk types.gen.d.ts
 *    line 1588 (`model?: string`). The real return is { data: Config | undefined, ... }.
 *
 * 2. config.providers(): Maps api.client.config.providers() ->
 *    { data?: { default?: Record<string, string> } }. The v2 ConfigProvidersResponses
 *    200 type has `default: { [key: string]: string }` (types.gen.d.ts line 4762-4765).
 *
 * 3. session.create({ body: { parentID, title } }) -> api.client.session.create({ parentID, title })
 *    Returns { data: { id } }. Session.id is always present (types.gen.d.ts line 65).
 *
 * 4. session.prompt({ path: { id }, body: { model, system, parts } })
 *    The real v2 session.prompt DOES accept a `system` field directly (sdk.gen.d.ts line 1109).
 *    DECISION: Pass system as the native `system` parameter (not folded into parts).
 *    The response has `{ data: { info: AssistantMessage, parts: Part[] } }`.
 *    We map parts to the simpler shape the analyzer expects: { type, text? }.
 *
 * 5. session.delete({ path: { id } }) -> api.client.session.delete({ sessionID: id })
 *
 * 6. fetchPromptMessages: Calls api.client.session.messages({ sessionID }), unwraps .data,
 *    passes through toPromptMessages (which expects Array<{ info: { role? }, parts: { type, text? }[] }>).
 */

import type { OpencodeClient } from "@opencode-ai/sdk/v2"
import type { AnalyzerClient } from "./analyzer"
import type { PromptMessage } from "./prompt"
import { toPromptMessages } from "./messages"

export function toAnalyzerClient(apiClient: OpencodeClient): AnalyzerClient {
  return {
    config: {
      async get() {
        const res = await apiClient.config.get()
        return { data: res.data ? { model: res.data.model } : undefined }
      },
      async providers() {
        const res = await apiClient.config.providers()
        return {
          data: res.data
            ? { default: (res.data as { default?: Record<string, string> }).default }
            : undefined,
        }
      },
    },
    session: {
      async create(opts) {
        const { parentID, title } = opts.body
        const res = await apiClient.session.create({ parentID, title })
        // Session always has id (types.gen.d.ts line 65)
        return { data: { id: (res.data as { id: string }).id } }
      },
      async prompt(opts) {
        const { id } = opts.path
        const { model, system, parts } = opts.body
        const res = await apiClient.session.prompt({
          sessionID: id,
          model,
          // system is natively supported in v2 SDK (sdk.gen.d.ts line 1109)
          system,
          parts,
        })
        // Map response parts to the simplified shape the analyzer expects
        const rawParts = ((res.data as { parts?: Array<{ type: string; text?: string }> })?.parts ?? [])
        return { data: { parts: rawParts.map((p) => ({ type: p.type, text: p.text })) } }
      },
      async delete(opts) {
        const { id } = opts.path
        await apiClient.session.delete({ sessionID: id })
        return {}
      },
    },
  }
}

export async function fetchPromptMessages(
  apiClient: OpencodeClient,
  sessionID: string,
): Promise<PromptMessage[]> {
  const res = await apiClient.session.messages({ sessionID })
  const raw = (res.data ?? []) as Array<{
    info: { role?: string }
    parts: Array<{ type: string; text?: string }>
  }>
  return toPromptMessages(raw)
}
