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
