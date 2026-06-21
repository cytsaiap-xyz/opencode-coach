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

      const incoming = await deps.analyze(sessionID, messages)
      const merged = mergeRecommendations(current, incoming, seen, config.maxItems)
      seen = merged.seen
      current = merged.next
      deps.setRecommendations(current)
      lastUserCount.set(sessionID, userCount)
    } catch (e) {
      deps.log?.(`opencode-coach: analysis failed: ${String(e)}`)
    } finally {
      running = false
    }
  }

  return { onIdle }
}
