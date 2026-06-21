import { test, expect } from "bun:test"
import { FEATURES } from "../src/features"
import { DEFAULT_CONFIG } from "../src/types"

test("FEATURES are well-formed and unique", () => {
  expect(FEATURES.length).toBeGreaterThan(3)
  const ids = new Set(FEATURES.map((f) => f.id))
  expect(ids.size).toBe(FEATURES.length)
  for (const f of FEATURES) {
    expect(f.name.length).toBeGreaterThan(0)
    expect(f.summary.length).toBeGreaterThan(0)
    expect(f.cue.length).toBeGreaterThan(0)
  }
})

test("DEFAULT_CONFIG enables all four categories", () => {
  expect(DEFAULT_CONFIG.enabled).toBe(true)
  expect(DEFAULT_CONFIG.categories).toEqual(["prompting", "agents", "memory", "feature"])
  expect(DEFAULT_CONFIG.maxItems).toBe(5)
})
