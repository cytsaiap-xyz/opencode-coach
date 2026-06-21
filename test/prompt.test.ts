import { test, expect } from "bun:test"
import { buildSystemPrompt, buildUserPrompt } from "../src/prompt"
import { FEATURES } from "../src/features"

test("system prompt lists requested categories and feature names", () => {
  const sys = buildSystemPrompt(["feature", "memory"], FEATURES)
  expect(sys).toContain("feature")
  expect(sys).toContain("memory")
  expect(sys).toContain("/init")
  expect(sys.toLowerCase()).toContain("json")
})

test("user prompt renders the transcript with roles", () => {
  const out = buildUserPrompt([
    { role: "user", text: "fix the bug" },
    { role: "assistant", text: "done" },
  ])
  expect(out).toContain("USER: fix the bug")
  expect(out).toContain("ASSISTANT: done")
})
