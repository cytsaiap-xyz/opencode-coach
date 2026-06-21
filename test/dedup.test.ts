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
