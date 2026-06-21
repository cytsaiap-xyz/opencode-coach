// test/adapter.test.ts
// TDD: RED → GREEN for the adapter that bridges real v2 OpencodeClient to AnalyzerClient.
import { test, expect } from "bun:test"
import { toAnalyzerClient, fetchPromptMessages } from "../src/adapter"
import { resolveModel } from "../src/model"

// ---------------------------------------------------------------------------
// Fake v2 client — records flat-arg calls, returns { data } like the real SDK
// ---------------------------------------------------------------------------
function makeFakeV2Client(overrides: {
  configGet?: () => Promise<{ data: any; error: undefined; request: any; response: any }>
  configProviders?: () => Promise<{ data: any; error: undefined; request: any; response: any }>
  sessionCreate?: (params: any) => Promise<{ data: any; error: undefined; request: any; response: any }>
  sessionPrompt?: (params: any) => Promise<{ data: any; error: undefined; request: any; response: any }>
  sessionDelete?: (params: any) => Promise<{ data: any; error: undefined; request: any; response: any }>
  sessionMessages?: (params: any) => Promise<{ data: any; error: undefined; request: any; response: any }>
} = {}) {
  const calls: {
    configGet?: any
    configProviders?: any
    sessionCreate?: any
    sessionPrompt?: any
    sessionDelete?: any
    sessionMessages?: any
  } = {}

  const client = {
    config: {
      get: async (...args: any[]) => {
        calls.configGet = args
        if (overrides.configGet) return overrides.configGet()
        return { data: { model: "anthropic/claude-3-5-sonnet-20241022" }, error: undefined, request: {}, response: {} }
      },
      providers: async (...args: any[]) => {
        calls.configProviders = args
        if (overrides.configProviders) return overrides.configProviders()
        return { data: { providers: [], default: { anthropic: "claude-3-5-sonnet-20241022" } }, error: undefined, request: {}, response: {} }
      },
    },
    session: {
      create: async (params: any) => {
        calls.sessionCreate = params
        if (overrides.sessionCreate) return overrides.sessionCreate(params)
        return { data: { id: "new-session-id", title: params.title ?? "" }, error: undefined, request: {}, response: {} }
      },
      prompt: async (params: any) => {
        calls.sessionPrompt = params
        if (overrides.sessionPrompt) return overrides.sessionPrompt(params)
        return {
          data: {
            info: { role: "assistant" },
            parts: [{ type: "text", text: '[{"category":"prompting","title":"T","detail":"D"}]' }],
          },
          error: undefined,
          request: {},
          response: {},
        }
      },
      delete: async (params: any) => {
        calls.sessionDelete = params
        if (overrides.sessionDelete) return overrides.sessionDelete(params)
        return { data: true, error: undefined, request: {}, response: {} }
      },
      messages: async (params: any) => {
        calls.sessionMessages = params
        return {
          data: [
            { info: { role: "user" }, parts: [{ type: "text", text: "hello" }] },
            { info: { role: "assistant" }, parts: [{ type: "text", text: "world" }] },
          ],
          error: undefined,
          request: {},
          response: {},
        }
      },
    },
  }

  return { client: client as any, calls }
}

// ---------------------------------------------------------------------------
// config.get() — surfaces model so resolveModel works
// ---------------------------------------------------------------------------
test("adapter config.get() returns { data: { model } } from v2 flat response", async () => {
  const { client } = makeFakeV2Client()
  const analyzer = toAnalyzerClient(client)
  const result = await analyzer.config.get()
  expect(result).toEqual({ data: { model: "anthropic/claude-3-5-sonnet-20241022" } })
})

test("adapter config.get() returns { data: undefined } when v2 returns no data", async () => {
  const { client } = makeFakeV2Client({
    configGet: async () => ({ data: undefined, error: undefined, request: {}, response: {} }),
  })
  const analyzer = toAnalyzerClient(client)
  const result = await analyzer.config.get()
  expect(result.data).toBeUndefined()
})

test("resolveModel uses adapter config.get() model string", async () => {
  const { client } = makeFakeV2Client()
  const analyzer = toAnalyzerClient(client)
  const model = await resolveModel(analyzer)
  expect(model).toEqual({ providerID: "anthropic", modelID: "claude-3-5-sonnet-20241022" })
})

// ---------------------------------------------------------------------------
// config.providers() — maps to { data: { default } }
// ---------------------------------------------------------------------------
test("adapter config.providers() returns { data: { default } } from v2 flat response", async () => {
  const { client } = makeFakeV2Client()
  const analyzer = toAnalyzerClient(client)
  const result = await analyzer.config.providers()
  expect(result.data?.default).toEqual({ anthropic: "claude-3-5-sonnet-20241022" })
})

test("resolveModel falls back to providers().data.default when config has no model", async () => {
  const { client } = makeFakeV2Client({
    configGet: async () => ({ data: {}, error: undefined, request: {}, response: {} }),
    configProviders: async () => ({
      data: { providers: [], default: { openai: "gpt-4o" } },
      error: undefined,
      request: {},
      response: {},
    }),
  })
  const analyzer = toAnalyzerClient(client)
  const model = await resolveModel(analyzer)
  expect(model).toEqual({ providerID: "openai", modelID: "gpt-4o" })
})

// ---------------------------------------------------------------------------
// session.create — translates wrapped shape to flat v2 args
// ---------------------------------------------------------------------------
test("adapter session.create passes parentID and title as flat args", async () => {
  const { client, calls } = makeFakeV2Client()
  const analyzer = toAnalyzerClient(client)
  const result = await analyzer.session.create({ body: { parentID: "parent-1", title: "coach-analysis" } })

  // The real v2 client must receive flat args
  expect(calls.sessionCreate).toEqual({ parentID: "parent-1", title: "coach-analysis" })
  // Adapter wraps the result in { data: { id } }
  expect(result).toEqual({ data: { id: "new-session-id" } })
})

test("adapter session.create with no title passes undefined title", async () => {
  const { client, calls } = makeFakeV2Client()
  const analyzer = toAnalyzerClient(client)
  await analyzer.session.create({ body: { parentID: "p" } })
  expect(calls.sessionCreate.parentID).toBe("p")
  expect(calls.sessionCreate.title).toBeUndefined()
})

// ---------------------------------------------------------------------------
// session.prompt — translates wrapped shape to flat v2 args, system passed natively
// ---------------------------------------------------------------------------
test("adapter session.prompt passes sessionID, model, system, parts as flat args", async () => {
  const { client, calls } = makeFakeV2Client()
  const analyzer = toAnalyzerClient(client)

  const model = { providerID: "anthropic", modelID: "claude-3-5-sonnet-20241022" }
  const system = "You are a coach"
  const parts = [{ type: "text" as const, text: "hello" }]

  await analyzer.session.prompt({
    path: { id: "sess-abc" },
    body: { model, system, parts },
  })

  // Real v2 client receives flat args with sessionID (not wrapped in path)
  expect(calls.sessionPrompt.sessionID).toBe("sess-abc")
  expect(calls.sessionPrompt.model).toEqual(model)
  // system is passed natively — NOT folded into parts (v2 SDK supports it directly)
  expect(calls.sessionPrompt.system).toBe("You are a coach")
  expect(calls.sessionPrompt.parts).toEqual(parts)
})

test("adapter session.prompt returns { data: { parts } } with mapped parts", async () => {
  const { client } = makeFakeV2Client({
    sessionPrompt: async () => ({
      data: {
        info: { role: "assistant" },
        parts: [
          { id: "p1", sessionID: "s", messageID: "m", type: "text", text: "hi" },
          { id: "p2", sessionID: "s", messageID: "m", type: "reasoning", text: "thinking" },
        ],
      },
      error: undefined,
      request: {},
      response: {},
    }),
  })
  const analyzer = toAnalyzerClient(client)
  const result = await analyzer.session.prompt({
    path: { id: "s" },
    body: { model: { providerID: "a", modelID: "b" }, system: "sys", parts: [] },
  })

  expect(result.data.parts).toHaveLength(2)
  expect(result.data.parts[0]).toEqual({ type: "text", text: "hi" })
  expect(result.data.parts[1]).toEqual({ type: "reasoning", text: "thinking" })
})

// ---------------------------------------------------------------------------
// session.delete — translates { path: { id } } to { sessionID: id }
// ---------------------------------------------------------------------------
test("adapter session.delete sends sessionID as flat arg", async () => {
  const { client, calls } = makeFakeV2Client()
  const analyzer = toAnalyzerClient(client)
  await analyzer.session.delete({ path: { id: "to-delete" } })
  expect(calls.sessionDelete).toEqual({ sessionID: "to-delete" })
})

// ---------------------------------------------------------------------------
// fetchPromptMessages — calls messages and maps through toPromptMessages
// ---------------------------------------------------------------------------
test("fetchPromptMessages calls session.messages with flat sessionID arg", async () => {
  const { client, calls } = makeFakeV2Client()
  const { fetchPromptMessages } = await import("../src/adapter")
  await fetchPromptMessages(client, "my-session")
  expect(calls.sessionMessages).toEqual({ sessionID: "my-session" })
})

test("fetchPromptMessages maps raw messages to PromptMessage[]", async () => {
  const { client } = makeFakeV2Client()
  const { fetchPromptMessages } = await import("../src/adapter")
  const result = await fetchPromptMessages(client, "my-session")
  expect(result).toHaveLength(2)
  expect(result[0]).toEqual({ role: "user", text: "hello" })
  expect(result[1]).toEqual({ role: "assistant", text: "world" })
})

test("fetchPromptMessages filters out non-user/assistant roles", async () => {
  const { client } = makeFakeV2Client({
    sessionMessages: async () => ({
      data: [
        { info: { role: "user" }, parts: [{ type: "text", text: "hello" }] },
        { info: { role: "system" }, parts: [{ type: "text", text: "ignored" }] },
        { info: { role: "assistant" }, parts: [{ type: "text", text: "world" }] },
        { info: {}, parts: [{ type: "text", text: "also ignored" }] },
      ],
      error: undefined,
      request: {},
      response: {},
    }),
  } as any)
  const { fetchPromptMessages } = await import("../src/adapter")
  const result = await fetchPromptMessages(client, "sess")
  expect(result).toHaveLength(2)
  expect(result[0].role).toBe("user")
  expect(result[1].role).toBe("assistant")
})
