import { describe, it, expect } from "bun:test"
import { parseRecommendations } from "../src/parse"
import { mergeRecommendations } from "../src/dedup"

// Realistic model output with two recommendations across different categories
const MODEL_OUTPUT = JSON.stringify([
  {
    category: "prompting",
    title: "Use structured output format",
    detail: "Request JSON responses to make parsing reliable and reduce hallucination.",
    evidence: "Session showed repeated text parsing failures.",
  },
  {
    category: "agents",
    title: "Add retry logic to tool calls",
    detail: "Wrap tool invocations in a retry loop with exponential backoff.",
    evidence: "Tool calls failed silently in three separate tasks.",
  },
])

describe("parse -> dedup id stability (integration)", () => {
  it("identical parsed recommendations dedupe by stable id across two runs", () => {
    // Simulate two analyze runs producing the same advice
    const run1 = parseRecommendations(MODEL_OUTPUT)
    const run2 = parseRecommendations(MODEL_OUTPUT)

    expect(run1.length).toBe(2)
    expect(run2.length).toBe(2)

    // Feed run 1 into an empty list
    const { next: next1, seen: seen1 } = mergeRecommendations([], run1, new Set(), 5)
    expect(next1.length).toBe(2)

    // Feed run 2 — same titles, same categories → same ids → nothing new added
    const { next: next2 } = mergeRecommendations(next1, run2, seen1, 5)
    expect(next2.length).toBe(2) // unchanged: run 2 added NOTHING new
  })

  it("a different title in run 2 DOES get added (id-based, not blanket skip)", () => {
    const run1 = parseRecommendations(MODEL_OUTPUT)
    const { next: next1, seen: seen1 } = mergeRecommendations([], run1, new Set(), 5)
    expect(next1.length).toBe(2)

    // Build run 2 with one of the original recs replaced by a brand-new one
    const newOutput = JSON.stringify([
      {
        category: "prompting",
        title: "Use structured output format", // same → dedupe
        detail: "Request JSON responses to make parsing reliable.",
        evidence: "Session showed parsing failures.",
      },
      {
        category: "memory",
        title: "Store frequent context in memory files", // new title + new category
        detail: "Persist repeated context blobs to CLAUDE.md to save tokens.",
      },
    ])
    const run2 = parseRecommendations(newOutput)
    const { next: next2 } = mergeRecommendations(next1, run2, seen1, 5)

    // The new rec should be added; the duplicate should be skipped
    expect(next2.length).toBe(3) // grew by exactly 1
  })
})
