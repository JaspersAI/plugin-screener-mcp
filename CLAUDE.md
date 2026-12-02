# CLAUDE.md

The `screener-mcp` plugin (`6.0.0`) for Jaspers Terminal, written against `@jaspers-ai/sdk` (`0.7.0`) with zero runtime dependencies. It connects to the Jaspers Screener BFF over Research Core at `https://screener-api.jsprai.com/mcp`.

## Commands

Node 24.

- `npm install` (or `npm ci`)
- `npm run typecheck`: `tsc --noEmit`
- `npm test`: `node --test '*.test.ts'`
- `npm run package`: builds `build/screener-mcp-<version>.zip`

## Style

Square corners (`border-radius: 0`), 1px `var(--jaspers-border, #e5e5e5)` hairlines, theme CSS variables (`--jaspers-background`, `--jaspers-foreground`, `--jaspers-muted-foreground`, `--jaspers-primary`) with light fallbacks and dark-mode overrides under `@media (prefers-color-scheme: dark)`, and a 13px `tabular-nums` table.

## Architecture

- **`plugin.tsx`**: Declares plugin id `screener-mcp`, OAuth connection `jaspers` (`https://screener-api.jsprai.com/mcp`) exposing the 14 Screener BFF MCP tools (`screen_skills`, `screen_session`, `screen_guide`, `screen_events`, `screen_preview`, `screen_inspect_step`, `screen_edit`, `screen_prepare`, `screen_run`, `screen_run_status`, `screen_results`, `screen_cancel`, `screen_retry`, `screen_citation`), thin MCP sources (`ttlMs: 0` for stateful/live calls, `300_000` for `skills` and `citation`), `StateSchema`, `OutputSchema`, and view `screener-mcp/screener`. `guide` and `events` are internal: only the view starts a Guide turn, so the orchestrator drives it through `state.prompt`.
- **`screener.ts` and `screener.test.ts`**: Pure TypeScript domain models, `parseRunResult` (handles both Terminal `dataset` and `text` MCP payloads), typed decoders for all BFF responses, `inferColumns`, `columnLabel`, `formatCell` (USD, percentage points, ratio/margin fractions, booleans, nulls), `extractRowLocators`, `stepLabel`, `extractPlanSummary`, `citationPublishText`, `fitOutput` (guarantees UTF-8 JSON size `<= 4096` bytes), and `summarize`.
- **`ScreenerView.tsx`**: Mount guard waiting for panel state, connection/sign-in gate for `connections['screener-mcp/jaspers']`, session snapshot restore, `state.prompt` watcher with in-flight latch that starts a `screen_guide` turn and clears `prompt` (waiting while a turn works), the working turn followed by `screen_events` every 1.2 s (each step and reasoning summary shown in the Guide pane as it happens, the snapshot read again when a run starts or ends, the turn's revision and preview applied when it ends, and a turn still running resumed after a reload), 2.5s `screen_run_status` polling while runs are active, server-backed sorting/pagination/diffing via `screen_results`, step inspection via `screen_inspect_step`, plan editing (`screen_edit` + `$0` `screen_preview`), explicit user-confirmed full runs (`screen_prepare` -> user clicks Confirm & run -> `screen_run`), cancel/retry actions, cached `screen_citation` resolution, `usePublish`, and `usePublishText`.
- **`GuidePane.tsx`**: Collapsible left drawer with Guide Skill chips, current plan summary, cost confirmation card, conversation turns, and composer (`Guide chat` or `Edit plan + $0 preview`).
- **`Funnel.tsx`**: Research Core step bar showing status marks, plain-English step labels, row counts/progress, `reused` tags, spend readout, and click-to-inspect step toggle.
- **`Table.tsx`**: Sortable results table with sticky Company column, diff badges (`+`/`-`), formatted metrics, and per-row citation count button.
- **`Evidence.tsx`**: Right slide-over Citation Pane showing row fields, locators grouped by column, resolved `before` / highlighted `quote` / `after` passages, and `Open filing` via `bridge.openLink`.
- **`instructions.ts`**: Prompt instructions for Terminal's orchestrator explaining Research Core coverage (no live prices, `EntityPublicFloat` size proxy, reconciled ownership %), driving via `state.prompt`, explicit user cost confirmation, step inspection, run diffs, and `[^loc:v1:...]` citations from `panels/<id>/text`.
