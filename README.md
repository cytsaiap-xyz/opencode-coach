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

## Install — one-click (recommended)

```bash
curl -fsSL https://raw.githubusercontent.com/cytsaiap-xyz/opencode-coach/master/install.sh | bash
```

Or from a clone:

```bash
git clone https://github.com/cytsaiap-xyz/opencode-coach.git
cd opencode-coach && ./install.sh
```

The script copies the source into `~/.config/opencode/plugins/`, writes the
entry and `tsconfig.json`, installs the runtime deps
(`@opentui/solid`, `solid-js`, `@opencode-ai/sdk`), and registers the plugin in
`~/.config/opencode/tui.json` — **merging**, so your other plugins are left
untouched. It is safe to re-run. Then fully quit and relaunch opencode.

## Install — manual (what the script does)

A TUI plugin is **not** a server plugin: it is registered in `tui.json` (not
`opencode.json`), its `.tsx` is transpiled by Bun at load time with the
`@opentui/solid` JSX runtime, and `@opentui/solid` must be installed where the
plugin can resolve it. The steps below reflect what actually works — the older
"symlink into `plugin/`" approach does **not** load TUI plugins.

Using the global plugins dir (`~/.config/opencode/plugins/`):

1. **Copy the source** into `~/.config/opencode/plugins/opencode-coach-src/`
   (the 12 files under `src/`).

2. **Create the entry** `~/.config/opencode/plugins/opencode-coach.ts` —
   it must **default-export `{ id, tui }`** (opencode's loader reads
   `defaultExport.tui`):

   ```ts
   import { tui } from "./opencode-coach-src/index"
   export default { id: "opencode-coach", tui }
   ```

3. **Add a `tsconfig.json`** in `~/.config/opencode/plugins/` so Bun transpiles
   the Solid JSX with the right runtime (without this, Bun defaults to React and
   the plugin fails to load with `Could not resolve "react/jsx-dev-runtime"`):

   ```json
   { "compilerOptions": { "jsx": "preserve", "jsxImportSource": "@opentui/solid" } }
   ```

4. **Install runtime deps** in that dir (`@opentui/solid` is NOT bundled in the
   opencode binary):

   ```bash
   cd ~/.config/opencode/plugins
   bun add @opentui/solid solid-js @opencode-ai/sdk
   ```

5. **Register the plugin** in `~/.config/opencode/tui.json`:

   ```json
   { "$schema": "https://opencode.ai/tui.json", "plugin": ["./plugins/opencode-coach.ts"] }
   ```

6. **Fully quit and relaunch opencode**, then complete one turn so the session
   goes idle — tips appear in the right sidebar.

## Config

Options are passed as the second element of the `tui.json` plugin entry:

```json
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": [
    ["./plugins/opencode-coach.ts", {
      "enabled": true,
      "categories": ["prompting", "agents", "memory", "feature"],
      "maxItems": 5,
      "model": "anthropic/claude-sonnet-4-6"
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
