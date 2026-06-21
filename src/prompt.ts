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
