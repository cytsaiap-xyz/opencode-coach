import { test, expect } from "bun:test"
import { parseRecommendations } from "../src/parse"

test("parses a clean JSON array", () => {
  const raw = JSON.stringify([
    { category: "prompting", title: "Be specific", detail: "Add detail." },
  ])
  const out = parseRecommendations(raw)
  expect(out.length).toBe(1)
  expect(out[0].category).toBe("prompting")
  expect(out[0].id.length).toBeGreaterThan(0)
})

test("strips markdown code fences", () => {
  const raw = "Here you go:\n```json\n[{\"category\":\"memory\",\"title\":\"Add test cmd\",\"detail\":\"x\"}]\n```\nThanks!"
  const out = parseRecommendations(raw)
  expect(out.length).toBe(1)
  expect(out[0].category).toBe("memory")
})

test("accepts a wrapper object with a recommendations array", () => {
  const raw = JSON.stringify({ recommendations: [{ category: "feature", title: "Try /init", detail: "x" }] })
  expect(parseRecommendations(raw).length).toBe(1)
})

test("drops entries with unknown category or missing fields", () => {
  const raw = JSON.stringify([
    { category: "bogus", title: "x", detail: "y" },
    { category: "agents", title: "", detail: "y" },
    { category: "agents", title: "ok", detail: "y" },
  ])
  const out = parseRecommendations(raw)
  expect(out.map((r) => r.title)).toEqual(["ok"])
})

test("returns [] on non-JSON garbage", () => {
  expect(parseRecommendations("no json here")).toEqual([])
  expect(parseRecommendations("")).toEqual([])
  expect(parseRecommendations("[unterminated")).toEqual([])
})

test("captures optional evidence", () => {
  const raw = JSON.stringify([{ category: "prompting", title: "t", detail: "d", evidence: "turn 3" }])
  expect(parseRecommendations(raw)[0].evidence).toBe("turn 3")
})
