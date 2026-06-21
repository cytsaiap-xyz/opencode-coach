export interface Feature {
  id: string
  name: string
  summary: string
  cue: string
}

export const FEATURES: Feature[] = [
  { id: "init", name: "/init", summary: "Generate or update AGENTS.md by scanning the repo.", cue: "There is no AGENTS.md, or the user repeatedly explains project structure." },
  { id: "subagents", name: "Subagents", summary: "Delegate a scoped task to a subagent.", cue: "Large multi-file searches or parallelizable work is being done inline." },
  { id: "commands", name: "Custom commands", summary: "Save reusable prompts as /commands in .opencode/command/.", cue: "The user repeats the same multi-line instruction across turns." },
  { id: "model-switch", name: "Model switching", summary: "Switch models per task with /models.", cue: "A heavy task runs on a small model, or a trivial task on an expensive one." },
  { id: "agents-md", name: "AGENTS.md memory", summary: "Persist project rules and conventions in AGENTS.md.", cue: "The user re-explains conventions, the test command, or style preferences." },
  { id: "instructions", name: "instructions globs", summary: "Load extra rule files via the instructions config key.", cue: "The user has scattered guideline docs not loaded into context." },
]
