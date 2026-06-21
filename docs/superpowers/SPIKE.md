# TUI Plugin API Spike — opencode-coach

## Versions

- opencode CLI: **1.17.9** (`opencode --version`)
- `@opencode-ai/plugin`: **1.17.9** (pinned in package.json)
- `@opencode-ai/sdk`: **1.17.9** (pinned in package.json)

## TUI export resolution

`@opencode-ai/plugin/tui` **resolves** — `dist/tui.d.ts` and `dist/tui.js` both exist.

Runtime dynamic import (`bun -e "import('@opencode-ai/plugin/tui')..."`) throws
`Cannot find module '@opentui/keymap/extras'` because `@opentui/*` packages are
peer/runtime deps bundled inside the opencode binary, not installed in consumer
`node_modules`. This is expected and does not affect plugin authoring: we use the
types only; the runtime is provided by opencode when it loads the plugin.

## Decision: PROCEED with sidebar plan

`dist/tui.d.ts` exposes `TuiHostSlotMap` with `sidebar_content`, `sidebar_title`,
and `sidebar_footer` slots. All five API points below are confirmed. Proceeding
with the full sidebar plan as written.

---

## 1. `TuiPlugin` type — module shape and loading

```ts
// From dist/tui.d.ts lines 504-509

export type TuiPlugin = (api: TuiPluginApi, options: PluginOptions | undefined, meta: TuiPluginMeta) => Promise<void>;

export type TuiPluginModule = {
  id?: string;
  tui: TuiPlugin;
  server?: never;
};
```

**Loading/discovery:** A TUI plugin module must export a named `tui` export
(cannot also export `server`). There is no mandatory default export — the
`id` field is optional. The module is registered in the opencode config under
the `plugin` array (same as server plugins, but opencode selects the `tui` vs
`server` branch based on which export key is present).

Example export from our `src/index.ts`:

```ts
export const tui: TuiPlugin = async (api, options, meta) => {
  // register slots, subscribe events, etc.
};
```

---

## 2. `api.slots.register(...)` — full call shape

```ts
// From dist/tui.d.ts lines 396-405

type SlotCore<Slots extends Record<string, object> = {}> = SolidPlugin<TuiSlotMap<Slots>, TuiSlotContext>;

export type TuiSlotPlugin<Slots extends Record<string, object> = {}> = Omit<SlotCore<Slots>, "id"> & {
  id?: never;
};

export type TuiSlots = {
  register: {
    (plugin: TuiSlotPlugin): string;
    <Slots extends Record<string, object>>(plugin: TuiSlotPlugin<Slots>): string;
  };
};
```

`api.slots.register(plugin)` accepts a `TuiSlotPlugin` object (a SolidJS plugin
object without `id`) and returns a `string` (the assigned plugin id).

The `TuiSlotPlugin` is a SolidJS plugin (`SolidPlugin<TuiSlotMap, TuiSlotContext>`)
from `@opentui/solid`. Based on the type structure, a slot plugin looks like:

```ts
api.slots.register({
  render(ctx: TuiSlotContext, props: TuiSlotProps<"sidebar_content">): JSX.Element {
    // ctx.theme — TuiTheme
    // props.session_id — string
    // props.name — "sidebar_content"
    return <MyCoachSidebar sessionId={props.session_id} theme={ctx.theme} />;
  },
  // Additional slots can be named differently; the plugin handles all slots
  // it was registered for by matching props.name.
});
```

### `TuiHostSlotMap` — all slot keys and their prop shapes

```ts
// From dist/tui.d.ts lines 354-392 (verbatim)

export type TuiHostSlotMap = {
  app: {};
  app_bottom: {};
  home_logo: {};
  home_prompt: {
    ref?: (ref: TuiPromptRef | undefined) => void;
  };
  home_prompt_right: {};
  session_prompt: {
    session_id: string;
    visible?: boolean;
    disabled?: boolean;
    on_submit?: () => void;
    ref?: (ref: TuiPromptRef | undefined) => void;
  };
  session_prompt_right: {
    session_id: string;
  };
  home_bottom: {};
  home_footer: {};
  sidebar_title: {
    session_id: string;
    title: string;
    share_url?: string;
  };
  sidebar_content: {
    session_id: string;
  };
  sidebar_footer: {
    session_id: string;
  };
};
```

**Key findings for Task 10:**
- `sidebar_content` props: `{ session_id: string }` — the session id field is `session_id` (snake_case).
- `sidebar_title` props: `{ session_id: string; title: string; share_url?: string }`.
- `sidebar_footer` props: `{ session_id: string }`.
- Context passed to every render: `TuiSlotContext = { theme: TuiTheme }`.

---

## 3. Event-subscription API — `api.event` and `session.idle` payload

```ts
// From dist/tui.d.ts lines 406-410

export type TuiEventBus = {
  on: <Type extends Event["type"]>(
    type: Type,
    handler: (event: Extract<Event, { type: Type }>) => void
  ) => () => void;
};
```

**API is `api.event.on(type, handler)`**, not `.subscribe`. Returns an unsubscribe
function (`() => void`).

The `Event` union imported from `@opencode-ai/sdk/v2` includes `EventSessionIdle`:

```ts
// From node_modules/@opencode-ai/sdk/dist/gen/types.gen.d.ts lines 413-418

export type EventSessionIdle = {
  type: "session.idle";
  properties: {
    sessionID: string;
  };
};
```

**Session id field on `session.idle` event:** `event.properties.sessionID` (camelCase).

Usage in our plugin:

```ts
const unsub = api.event.on("session.idle", (event) => {
  const sessionId = event.properties.sessionID;
  // trigger coach analysis for sessionId
});
api.lifecycle.onDispose(unsub);
```

---

## 4. Config accessor — `api.tuiConfig`

```ts
// From dist/tui.d.ts lines 330-335 and 487

type TuiConfigView = Pick<PluginConfig, "$schema" | "theme" | "plugin"> &
  NonNullable<PluginConfig["tui"]> & {
    leader_timeout: number;
    attention: TuiAttentionConfigView;
    plugin_enabled?: Record<string, boolean>;
    keybinds: TuiBindingLookupView;
  };

// On TuiPluginApi:
readonly tuiConfig: Frozen<TuiConfigView>;
```

The config accessor is **`api.tuiConfig`** (not `api.client.config.get()`).
It is a frozen (deep-readonly) view of the TUI config.

For the plugin's own options, they are passed as the second argument to the
`TuiPlugin` function: `options: PluginOptions | undefined` where
`PluginOptions = Record<string, unknown>`.

If raw SDK config access is needed:
`api.state.config` — type `SdkConfig` (from `@opencode-ai/sdk/v2`).

---

## 5. `api.client` — relevant session/app methods

`api.client` is typed as `OpencodeClient` (from `@opencode-ai/sdk/v2`).

```ts
// OpencodeClient shape (sdk v2/gen/sdk.gen.d.ts):
class OpencodeClient {
  get app(): App;       // api.client.app
  get session(): Session2;  // api.client.session
  // ... many other namespaces
}
```

### `api.client.app.log` — write server log

```ts
api.client.app.log({
  service?: string;
  level?: "debug" | "info" | "error" | "warn";
  message?: string;
  extra?: { [key: string]: unknown };
});
```

### `api.client.session.messages` — list messages

```ts
api.client.session.messages({
  sessionID: string;
  limit?: number;
  before?: string;
});
// Returns: RequestResult<SessionMessagesResponses, ...>
```

### `api.client.session.prompt` — send message / create prompt

```ts
api.client.session.prompt({
  sessionID: string;
  messageID?: string;
  model?: { providerID: string; modelID: string };
  agent?: string;
  parts?: Array<TextPartInput | FilePartInput | AgentPartInput | SubtaskPartInput>;
  // ...
});
```

### `api.client.session.create` — create new session

```ts
api.client.session.create({
  parentID?: string;
  title?: string;
  agent?: string;
  // ...
});
```

### `api.client.session.delete` (actual method: `deleteSession` or via Session2)

From `sdk.gen.d.ts` line 1009-1018:
```ts
// Session2 (api.client.session):
delete<ThrowOnError extends boolean = false>(parameters: {
  sessionID: string;
  directory?: string;
  workspace?: string;
}): RequestResult<...>;
```

---

## Differences from Task 10 plan's assumed shapes

The following deviations were found that Task 10 must be corrected to match:

1. **`session_id` vs `sessionID`:** Slot props use **snake_case** `session_id`
   (e.g. `props.session_id`), while SDK event payloads and API parameters use
   **camelCase** `sessionID`. Task 10 must not conflate these.

2. **`api.event.on` not `.subscribe`:** The event bus method is `.on(type, handler)`
   returning an unsubscribe `() => void`. If Task 10 used `.subscribe`, correct it.

3. **`api.tuiConfig` not `api.client.config.get()`:** TUI config is a synchronous
   frozen accessor `api.tuiConfig`, not an async client call. Plugin options come
   as the second `TuiPlugin` function parameter.

4. **`api.client.session` is `Session2`** (the v2 SDK namespace), not the v1
   `Session` class. Method names are `.messages()`, `.prompt()`, `.create()`, `.delete()`.
   The `app.log` is at `api.client.app.log(...)`.

5. **Runtime import of `@opencode-ai/plugin/tui` fails in `bun -e`** because
   `@opentui/keymap/extras` is not in our `node_modules`. This is not a blocker —
   `skipLibCheck: true` in tsconfig means type-checking works; the runtime is
   supplied by opencode itself when it loads the plugin.
