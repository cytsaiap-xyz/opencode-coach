// test/analyzer.test.ts
import { test, expect } from "bun:test"
import { analyze } from "../src/analyzer"
import { DEFAULT_CONFIG } from "../src/types"

function fakeClient(responseText: string, calls: any) {
  return {
    config: {
      get: async () => ({ data: { model: "anthropic/claude-3" } }),
      providers: async () => ({ data: {} }),
    },
    session: {
      create: async (opts: any) => {
        calls.created = opts
        return { data: { id: "throwaway-1" } }
      },
      prompt: async (opts: any) => {
        calls.prompt = opts
        return { data: { parts: [{ type: "text", text: responseText }] } }
      },
      delete: async (opts: any) => {
        calls.deleted = opts.path.id
        return {}
      },
    },
  }
}

test("creates child session, calls model, parses, deletes", async () => {
  const calls: any = {}
  const text = JSON.stringify([{ category: "prompting", title: "Be specific", detail: "x" }])
  const out = await analyze(fakeClient(text, calls), "user-session", [{ role: "user", text: "hi" }], DEFAULT_CONFIG)

  expect(out.length).toBe(1)
  expect(calls.created.body.parentID).toBe("user-session")
  expect(calls.prompt.body.model).toEqual({ providerID: "anthropic", modelID: "claude-3" })
  expect(calls.prompt.body.noReply).toBeUndefined()
  expect(calls.deleted).toBe("throwaway-1")
})

test("deletes session even when prompt throws", async () => {
  const calls: any = {}
  const client: any = {
    config: { get: async () => ({ data: { model: "a/b" } }), providers: async () => ({ data: {} }) },
    session: {
      create: async () => ({ data: { id: "tw" } }),
      prompt: async () => { throw new Error("boom") },
      delete: async (opts: any) => { calls.deleted = opts.path.id },
    },
  }
  const out = await analyze(client, "s", [{ role: "user", text: "hi" }], DEFAULT_CONFIG)
  expect(out).toEqual([])
  expect(calls.deleted).toBe("tw")
})

test("returns [] when no model resolves (no session created)", async () => {
  const calls: any = {}
  const client: any = {
    config: { get: async () => ({ data: {} }), providers: async () => ({ data: {} }) },
    session: { create: async () => { calls.created = true; return { data: { id: "x" } } }, prompt: async () => ({ data: { parts: [] } }), delete: async () => {} },
  }
  const out = await analyze(client, "s", [{ role: "user", text: "hi" }], DEFAULT_CONFIG)
  expect(out).toEqual([])
  expect(calls.created).toBeUndefined()
})

test("filters out categories not in config and caps to maxItems", async () => {
  const calls: any = {}
  const text = JSON.stringify([
    { category: "prompting", title: "a", detail: "x" },
    { category: "feature", title: "b", detail: "x" },
    { category: "memory", title: "c", detail: "x" },
  ])
  const cfg = { ...DEFAULT_CONFIG, categories: ["prompting", "memory"] as any, maxItems: 1 }
  const out = await analyze(fakeClient(text, calls), "s", [{ role: "user", text: "hi" }], cfg)
  expect(out.length).toBe(1)
  expect(["prompting", "memory"]).toContain(out[0].category)
})
