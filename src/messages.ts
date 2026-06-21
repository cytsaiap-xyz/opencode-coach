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
