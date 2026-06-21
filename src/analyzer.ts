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
  const model = await resolveModel(client as any, config.model)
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
