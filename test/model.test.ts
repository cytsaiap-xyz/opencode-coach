import { test, expect } from "bun:test"
import { parseModelString, resolveModel } from "../src/model"

test("parseModelString splits provider/model", () => {
  expect(parseModelString("anthropic/claude-3")).toEqual({ providerID: "anthropic", modelID: "claude-3" })
})

test("parseModelString rejects malformed input", () => {
  expect(parseModelString(undefined)).toBeNull()
  expect(parseModelString("noslash")).toBeNull()
  expect(parseModelString("/leading")).toBeNull()
  expect(parseModelString("trailing/")).toBeNull()
})

test("resolveModel prefers override, then config, then providers default", async () => {
  const client = {
    config: {
      get: async () => ({ data: { model: "openai/gpt-x" } }),
      providers: async () => ({ data: { default: { google: "gemini-y" } } }),
    },
  }
  expect(await resolveModel(client, "anthropic/claude-3")).toEqual({ providerID: "anthropic", modelID: "claude-3" })
  expect(await resolveModel(client)).toEqual({ providerID: "openai", modelID: "gpt-x" })

  const noConfig = {
    config: {
      get: async () => ({ data: {} }),
      providers: async () => ({ data: { default: { google: "gemini-y" } } }),
    },
  }
  expect(await resolveModel(noConfig)).toEqual({ providerID: "google", modelID: "gemini-y" })
})

test("resolveModel returns null when nothing is configured", async () => {
  const client = {
    config: { get: async () => ({ data: {} }), providers: async () => ({ data: {} }) },
  }
  expect(await resolveModel(client)).toBeNull()
})
