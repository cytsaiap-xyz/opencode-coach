// test/engine.test.ts
import { test, expect } from "bun:test"
import { createEngine } from "../src/engine"
import { DEFAULT_CONFIG } from "../src/types"
import type { Recommendation } from "../src/types"

function rec(title: string): Recommendation {
  return { id: title, category: "prompting", title, detail: "d" }
}

test("runs analysis and publishes recommendations on first idle", async () => {
  let published: Recommendation[] = []
  const engine = createEngine({
    analyze: async () => [rec("a")],
    getMessages: async () => [{ role: "user", text: "hi" }],
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: (r) => { published = r },
  })
  await engine.onIdle("s1")
  expect(published.map((r) => r.title)).toEqual(["a"])
})

test("skips when disabled", async () => {
  let called = false
  const engine = createEngine({
    analyze: async () => { called = true; return [] },
    getMessages: async () => [{ role: "user", text: "hi" }],
    getConfig: () => ({ ...DEFAULT_CONFIG, enabled: false }),
    setRecommendations: () => {},
  })
  await engine.onIdle("s1")
  expect(called).toBe(false)
})

test("skips re-run when no new user message", async () => {
  let runs = 0
  let msgs = [{ role: "user" as const, text: "hi" }]
  const engine = createEngine({
    analyze: async () => { runs++; return [rec("a")] },
    getMessages: async () => msgs,
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: () => {},
  })
  await engine.onIdle("s1")
  await engine.onIdle("s1")          // same message count -> skip
  expect(runs).toBe(1)
  msgs = [{ role: "user", text: "hi" }, { role: "user", text: "again" }]
  await engine.onIdle("s1")          // new user message -> run
  expect(runs).toBe(2)
})

test("dedupes already-shown recommendations across runs", async () => {
  let published: Recommendation[] = []
  let msgs = [{ role: "user" as const, text: "1" }]
  const engine = createEngine({
    analyze: async () => [rec("dup"), rec("fresh")],
    getMessages: async () => msgs,
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: (r) => { published = r },
  })
  await engine.onIdle("s1")
  msgs = [{ role: "user", text: "1" }, { role: "user", text: "2" }]
  await engine.onIdle("s1")
  // "dup" and "fresh" already seen in run 1; run 2 adds nothing new
  expect(published.map((r) => r.title).sort()).toEqual(["dup", "fresh"])
})

test("never throws when analyze rejects; logs instead", async () => {
  let logged = ""
  const engine = createEngine({
    analyze: async () => { throw new Error("nope") },
    getMessages: async () => [{ role: "user", text: "hi" }],
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: () => {},
    log: (m) => { logged = m },
  })
  await engine.onIdle("s1")
  expect(logged).toContain("nope")
})

test("failed run does not consume the message count", async () => {
  let runs = 0
  let shouldThrow = true
  const engine = createEngine({
    analyze: async () => {
      runs++
      if (shouldThrow) throw new Error("analyze failed")
      return [rec("a")]
    },
    getMessages: async () => [{ role: "user", text: "hi" }],
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: () => {},
    log: () => {},
  })
  // First call: analyze throws, counter should NOT advance
  await engine.onIdle("s1")
  expect(runs).toBe(1)

  // Make analyze succeed without changing message count
  shouldThrow = false
  // Second call: same message count, but first run failed, so should retry
  await engine.onIdle("s1")
  expect(runs).toBe(2)
})

test("concurrent re-entrancy guard prevents duplicate analysis", async () => {
  let runs = 0
  const engine = createEngine({
    analyze: async () => {
      runs++
      await Promise.resolve()
      return [rec("a")]
    },
    getMessages: async () => [{ role: "user", text: "hi" }],
    getConfig: () => DEFAULT_CONFIG,
    setRecommendations: () => {},
  })
  // Fire two concurrent onIdle calls
  await Promise.all([engine.onIdle("s1"), engine.onIdle("s1")])
  // Second call should hit the running guard, so analyze only called once
  expect(runs).toBe(1)
})
