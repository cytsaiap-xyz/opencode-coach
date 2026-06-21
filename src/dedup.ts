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
