#!/usr/bin/env bash
#
# opencode-coach — one-click installer
#
# Installs the opencode-coach TUI plugin into your global opencode config.
# Safe to re-run: it overwrites only opencode-coach's own files and MERGES
# into tui.json / tsconfig.json (never clobbers other plugins).
#
# Run from a cloned repo:   ./install.sh
# Or standalone (clones):   curl -fsSL https://raw.githubusercontent.com/cytsaiap-xyz/opencode-coach/master/install.sh | bash
#
set -euo pipefail

PLUGIN_ID="opencode-coach"
REPO_URL="https://github.com/cytsaiap-xyz/opencode-coach.git"

CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
PLUGINS_DIR="$CONFIG_DIR/plugins"
SRC_DEST="$PLUGINS_DIR/${PLUGIN_ID}-src"
ENTRY="$PLUGINS_DIR/${PLUGIN_ID}.ts"
ENTRY_REL="./plugins/${PLUGIN_ID}.ts"
TSCONFIG="$PLUGINS_DIR/tsconfig.json"
TUI_JSON="$CONFIG_DIR/tui.json"

say() { printf '\033[32m✓\033[0m %s\n' "$1"; }
warn() { printf '\033[33m!\033[0m %s\n' "$1"; }
die() { printf '\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# --- 1. Prerequisite: bun (opencode runs on bun) -----------------------------
command -v bun >/dev/null 2>&1 || die "bun is required (opencode runs on bun). Install it from https://bun.sh"

# --- 2. Locate the plugin source (this repo's src/), else clone --------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || echo "")"
CLEANUP=""
if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/src/index.tsx" ]; then
  SRC="$SCRIPT_DIR/src"
else
  command -v git >/dev/null 2>&1 || die "git is required to fetch the source."
  TMP="$(mktemp -d)"; CLEANUP="$TMP"
  echo "Cloning $REPO_URL ..."
  git clone --depth 1 "$REPO_URL" "$TMP/repo" >/dev/null 2>&1 || die "git clone failed."
  SRC="$TMP/repo/src"
fi
[ -f "$SRC/index.tsx" ] || die "plugin source not found at $SRC"

# --- 3. Copy source ----------------------------------------------------------
mkdir -p "$PLUGINS_DIR"
rm -rf "$SRC_DEST"; mkdir -p "$SRC_DEST"
cp -R "$SRC/." "$SRC_DEST/"
say "copied source -> $SRC_DEST"

# --- 4. Entry file (opencode's loader reads defaultExport.tui) ---------------
cat > "$ENTRY" <<EOF
/**
 * opencode-coach TUI plugin entry.
 * opencode reads defaultExport.tui, so we default-export { id, tui }.
 */
import { tui } from "./${PLUGIN_ID}-src/index"
export default { id: "${PLUGIN_ID}", tui }
EOF
say "wrote entry -> $ENTRY"

# --- 5. tsconfig.json: ensure jsx + @opentui/solid jsxImportSource (merge) ----
TSCONFIG="$TSCONFIG" bun -e '
  const fs = require("fs");
  const f = process.env.TSCONFIG;
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
  cfg.compilerOptions = cfg.compilerOptions || {};
  const co = cfg.compilerOptions;
  co.jsx = "preserve";
  co.jsxImportSource = "@opentui/solid";
  co.module = co.module || "ESNext";
  co.moduleResolution = co.moduleResolution || "bundler";
  co.target = co.target || "ESNext";
  if (co.strict === undefined) co.strict = true;
  if (co.skipLibCheck === undefined) co.skipLibCheck = true;
  fs.writeFileSync(f, JSON.stringify(cfg, null, 2) + "\n");
'
say "ensured jsxImportSource @opentui/solid -> $TSCONFIG"

# --- 6. Install runtime deps (not bundled in the opencode binary) ------------
echo "Installing deps (@opentui/solid, solid-js, @opencode-ai/sdk) ..."
( cd "$PLUGINS_DIR" && bun add @opentui/solid solid-js @opencode-ai/sdk >/dev/null 2>&1 ) \
  || die "bun add failed in $PLUGINS_DIR"
say "installed runtime deps in $PLUGINS_DIR"

# --- 7. Register in tui.json (merge, no duplicates, keep other plugins) ------
TUI_JSON="$TUI_JSON" ENTRY_REL="$ENTRY_REL" bun -e '
  const fs = require("fs");
  const f = process.env.TUI_JSON, entry = process.env.ENTRY_REL;
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
  if (!cfg["$schema"]) cfg["$schema"] = "https://opencode.ai/tui.json";
  const arr = Array.isArray(cfg.plugin) ? cfg.plugin : [];
  const nameOf = (p) => (typeof p === "string" ? p : Array.isArray(p) ? p[0] : undefined);
  if (!arr.some((p) => nameOf(p) === entry)) arr.push(entry);
  cfg.plugin = arr;
  fs.writeFileSync(f, JSON.stringify(cfg, null, 2) + "\n");
'
say "registered in $TUI_JSON"

# --- 8. Cleanup + done -------------------------------------------------------
[ -n "$CLEANUP" ] && rm -rf "$CLEANUP" || true

cat <<'DONE'

opencode-coach installed.

Next:
  1. Fully quit and relaunch opencode (so it reloads plugins from tui.json).
  2. Use a terminal wide enough to show the right sidebar.
  3. Run one turn and let the agent finish — a "Coach" panel appears on idle.

Uninstall: remove ~/.config/opencode/plugins/opencode-coach.ts and
opencode-coach-src/, and delete the "./plugins/opencode-coach.ts" entry from
~/.config/opencode/tui.json.
DONE
