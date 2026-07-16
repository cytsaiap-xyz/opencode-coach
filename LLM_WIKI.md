# opencode-recom LLM Wiki

## 專案概覽
本專案（repo 名 **opencode-coach**）是一個 opencode **TUI plugin**：每輪對話結束、session 進入 idle 後，用使用者自己設定的模型分析當前 session transcript，在右側 sidebar 顯示「純建議」的使用教練 tips，分四類（Prompting / Agents / AGENTS.md 專案記憶 / Feature 未用功能）。分析走短命 child session，結束即刪除，不干擾主對話。給 opencode 使用者提升 agent 使用效率。狀態：v0.1.0，功能完成，45 個單元測試全綠，附一鍵 install.sh。

## 技術棧
- **TypeScript + Bun**（測試 `bun test`、Bun 載入時即時 transpile TSX）
- **@opencode-ai/plugin 1.17.9** 與 **@opencode-ai/sdk 1.17.9**（版本鎖定，TUI slot API 需 opencode ~v1.17+）
- **@opentui/solid + solid-js**（sidebar UI，JSX）

## 目錄結構
- `src/` — 全部原始碼（12 個檔案）
- `test/` — 單元測試（與 src 模組一一對應 + smoke/integration test）
- `docs/superpowers/` — 開發過程文件（superpowers workflow 產物）
- `install.sh` — 一鍵安裝到 `~/.config/opencode/`

## 架構與核心模組
資料流：session idle 事件 → `engine.ts`（主流程協調）→ `messages.ts`（讀 session transcript）→ `prompt.ts`（組 coaching system prompt）→ `model.ts`（解析要用哪個模型；預設用使用者主要設定的模型）→ 建立 child session 呼叫模型 → `parse.ts`（解析 JSON 回應）→ `dedup.ts`（與已出現 tips 去重，id 穩定性有 test 保證）→ `sidebar.tsx`（更新面板）→ 刪除 child session。
- `src/adapter.ts` — 對 opencode v2 SDK 的適配層
- `src/analyzer.ts` — session 分析邏輯
- `src/features.ts` — Feature 類建議（偵測未使用的 opencode 功能）
- `src/types.ts` — 共用型別

## 入口點
- Plugin 入口：`/Users/steventsai/Documents/Claude_Project/opencode-recom/src/index.tsx`（package.json `exports`；安裝後由 loader 檔 `~/.config/opencode/plugins/opencode-coach.ts` default-export `{ id, tui }` 載入）
- 安裝腳本：`/Users/steventsai/Documents/Claude_Project/opencode-recom/install.sh`

## 常用指令
```bash
bun install        # 安裝依賴
bun test           # 45 tests，約 40 ms
bunx tsc --noEmit  # type check
./install.sh       # 安裝到 ~/.config/opencode/（可重複執行，merge 不覆蓋其他 plugin）
```
沒有 build 步驟 — TSX 由 Bun 在 opencode 載入時即時 transpile（與 opencode-HWtrack 需要 bundle 的 server plugin 不同）。

## 開發慣例
- `src/` 模組與 `test/` 測試一一對應（TDD，superpowers workflow）
- Commit message 用 conventional commits（feat/fix/test/chore）
- 設定透過 `tui.json` plugin entry 的第二個元素傳入（`enabled`、`categories`、`maxItems`、`model`）
- SDK 版本**鎖 1.17.9**，升級前先確認 TUI slot API 相容

## 已知陷阱與注意事項
- **TUI plugin ≠ server plugin**：註冊在 `~/.config/opencode/tui.json`（不是 `opencode.json`）；舊的「symlink 到 plugin/ 目錄」做法載不進 TUI plugin
- Loader 檔必須 **default-export `{ id, tui }`** — opencode loader 讀 `defaultExport.tui`（正確形狀見 commit `5600610`）
- plugins 目錄需要 `{ "jsx": "preserve", "jsxImportSource": "@opentui/solid" }` 的 tsconfig，否則 Bun 用 React JSX 導致 `Could not resolve "react/jsx-dev-runtime"`
- `@opentui/solid` 沒有內建在 opencode binary，必須在 plugins 目錄 `bun add @opentui/solid solid-js @opencode-ai/sdk`
- 改完設定或程式碼要**完全關閉並重啟 opencode**，且要跑完一輪對話讓 session idle，tips 才會出現
- 分析用的是使用者自己的模型 → 每輪多一次模型呼叫的成本；`model` config 可指定較便宜的模型
- **session.idle 會被 multi-agent 工具風暴化**（933d34d 修復，2026-07-16）：dynflow／原生 subagent 的每個 child session 完成都發 `session.idle`；修復前 coach 對每個 idle 都開一次性分析 session（create+prompt+delete），慢儲存（NFS home）上高頻寫入偶發 `Failed query: insert into "part"`，症狀掛在幾十個各不相同的 sessionID 上、且只在 multi-agent 工具執行時發生。→ `index.tsx` 的 idle handler 用 `api.state.session.get(sid)?.parentID` 過濾 child session（同步查詢、fail-open）；任何新的 idle-triggered 功能都必須沿用這個 guard。

## 相關專案
- **opencode-HWtrack**（`../opencode-HWtrack`，repo 名 opencode-hwtracker）：姊妹專案，共用同一套 TUI sidebar 技術（@opentui/solid、tui.json 註冊、install.sh merge 手法）；HWtrack 偵測硬體瓶頸，本專案給使用教練建議。本專案先解決了 TUI plugin 註冊/JSX 的坑，HWtrack 的 sidebar 沿用
- **opencode_plugins**（`../opencode_plugins`）：早期 opencode plugin 實驗場，開發經驗來源，程式碼獨立
- **opencode_test**（`../opencode_test`）：agent 評測框架，無程式碼關聯
- 命名注意：資料夾 `opencode-recom`（recommend）是本機名稱，實際專案/repo 名為 `opencode-coach`
