# opencode-coach

An opencode TUI plugin that coaches you on using opencode and agents more
effectively. After each turn, it analyzes the current session with your own
configured model and shows advice-only tips in the right sidebar.

## How it works

When the session goes idle after each exchange, opencode-coach:

1. Reads the current session transcript (user + assistant messages).
2. Creates a short-lived child session and calls your configured model with a
   system prompt that defines the four coaching categories.
3. Parses the JSON response, deduplicates against previously seen tips, and
   updates the sidebar in place.
4. Deletes the throwaway child session. Your conversation is never interrupted.

## Categories

| Category | What it covers |
| --- | --- |
| **Prompting** | How you phrase and structure requests |
| **Agents** | When and how to delegate to subagents |
| **AGENTS.md** | Project memory you keep re-explaining |
| **Feature** | opencode features you are not using |

## Install

Copy or symlink this directory into:

- **Global:** `~/.config/opencode/plugin/opencode-coach`
- **Project:** `.opencode/plugin/opencode-coach`

Then restart opencode. The plugin is automatically activated when opencode
detects the `tui` export.

## Config

Pass options via the opencode config `plugin` array:

```jsonc
// opencode.json or ~/.config/opencode/config.json
{
  "plugin": [
    ["./path/to/opencode-coach", {
      "enabled": true,
      "categories": ["prompting", "agents", "memory", "feature"],
      "maxItems": 5,
      "model": "anthropic/claude-3-5-sonnet-20241022"
    }]
  ]
}
```

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | Master on/off switch |
| `categories` | `string[]` | all four | Which advice categories to include |
| `maxItems` | `number` | `5` | Maximum tips shown in the panel |
| `model` | `string` | your main configured model | Override the analysis model (`"provider/model"`) |

If `model` is omitted, opencode-coach uses the model configured in your
opencode config (the same model you chat with).

## Requirements

- opencode **~v1.17+** (the TUI plugin/slot API was introduced in 1.17)
- `@opencode-ai/plugin` 1.17.9 (pinned in package.json)
- `@opencode-ai/sdk` 1.17.9 (pinned in package.json)

## Development

```bash
bun install
bun test          # unit tests (45 tests, ~40 ms)
bunx tsc --noEmit # type check
```
