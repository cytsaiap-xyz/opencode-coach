import { test, expect } from "bun:test"
import { toPromptMessages } from "../src/messages"

test("extracts text parts for user and assistant", () => {
  const raw = [
    { info: { role: "user" }, parts: [{ type: "text", text: "hello" }, { type: "file", text: undefined }] },
    { info: { role: "assistant" }, parts: [{ type: "text", text: "world" }] },
  ]
  expect(toPromptMessages(raw)).toEqual([
    { role: "user", text: "hello" },
    { role: "assistant", text: "world" },
  ])
})

test("skips non-conversational roles and empty messages", () => {
  const raw = [
    { info: { role: "system" }, parts: [{ type: "text", text: "x" }] },
    { info: { role: "user" }, parts: [{ type: "tool", text: undefined }] },
    { info: { role: "user" }, parts: [{ type: "text", text: "keep" }] },
  ]
  expect(toPromptMessages(raw)).toEqual([{ role: "user", text: "keep" }])
})
