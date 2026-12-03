# CLAUDE.md

The `screener-mcp` plugin (`6.4.1`) for Jaspers Terminal, written against `@jaspers-ai/sdk` (`0.7.0`) with zero runtime dependencies. It connects to the Jaspers Screener BFF over Research Core at `https://screener-api.jsprai.com/mcp`.

## Commands

Node 24.

- `npm install` (or `npm ci`)
- `npm run typecheck`: `tsc --noEmit`
- `npm test`: `node --test '*.test.ts'`
- `npm run package`: builds `build/screener-mcp-<version>.zip`

## Style

Square corners (`border-radius: 0`), 1px `var(--jaspers-border, #e5e5e5)` hairlines, theme CSS variables (`--jaspers-background`, `--jaspers-foreground`, `--jaspers-muted-foreground`, `--jaspers-primary`) with light fallbacks and dark-mode overrides under `@media (prefers-color-scheme: dark)`, and a 13px `tabular-nums` table.

## Architecture

- **`plugin.tsx`**: Declares plugin id `screener-mcp`, OAuth connection `jaspers` (`https://screener-api.jsprai.com/mcp`) exposing the 12 Screener BFF MCP tools (`screen_skills`, `screen_session`, `screen_guide`, `screen_events`, `screen_inspect_step`, `screen_edit`, `screen_run`, `screen_run_status`, `screen_results`, `screen_cancel`, `screen_retry`, `screen_citation`), thin MCP sources (`ttlMs: 0` for stateful/live calls, `300_000` for `skills` and `citation`), `StateSchema`, `OutputSchema`, and view `screener-mcp/screener`. `guide` and `events` are internal: only the view starts a Guide turn, so the orchestrator drives it through `state.prompt`.
- **`screener.ts` and `screener.test.ts`**: Pure TypeScript domain models, `parseRunResult` (handles both Terminal `dataset` and `text` MCP payloads), typed decoders for all BFF responses, `inferColumns`, `columnLabel`, `formatCell` (USD, percentage points, ratio/margin fractions, booleans, nulls), `extractRowLocators`, `stepLabel`, `planSteps` (a revision's `compiled_plan` as its steps, reused ones first), `mergeStepProgress` (a run's step progress laid over the plan by step id), `followTurn`, `eventsTouchRun`, `coreActivity`, `activitySentence`, and `foldRunActivity` (what each run's agents report, as short sentences), `stepBar`, `citationPublishText`, `fitOutput` (guarantees UTF-8 JSON size `<= 4096` bytes), and `summarize`.
- **`ScreenerView.tsx`**: Mount guard waiting for panel state, connection/sign-in gate for `connections['screener-mcp/jaspers']`, session snapshot restore, `state.prompt` watcher with in-flight latch that starts a `screen_guide` turn and clears `prompt` (waiting while a turn works), `screen_events` read every 1.2 s while a Guide turn works or a run is active (each Guide step, planning note, and reasoning heading shown as a line as it happens, the run a turn starts made the panel's at once, every `core_*` or `run_*` event of the panel's run reading `screen_run_status` again, one read at a time, the snapshot read again when a run starts or ends, the turn's result applied when it ends, and a turn still running resumed after a reload), a 5 s `screen_run_status` fallback while a run is active and its events are quiet, server-backed sorting/pagination/diffing via `screen_results`, the shown step (the one picked, or the running one) read via `screen_inspect_step` and again every 3 s while it runs, a 1 s clock for live lines' time, running the editor's plan (a changed one through `screen_edit` with its `draft_spec`, then `screen_run`), cancel/retry actions, cached `screen_citation` resolution, `usePublish`, and `usePublishText`.
- **`PlanEditor.tsx`** over **`draft.ts`** (with `draft.test.ts`): The plan as fields, in a collapsible left pane: title, companies (index, sector, public float, tickers), filters (comparison and value, add, remove), the filing search, the questions read from filings, and the most companies shown; Run changes saves them as a new revision and runs it. The panel has no chat of its own: a screen is asked for in the room's chat, which sets `state.prompt`.
- **`RunBoard.tsx`**: The screen's work as cards in order, like Research Core's console: the plan (being written, checked, or started), then each step with its counts (done, reading, queued, failed, companies passed), what it was asked, time, cost, and a bar of done, under way, and failed; a step working through items fills its bar from the progress it reports. A card opens that step's rows.
- **`LivePanel.tsx`**: While the screen plans or runs, in place of the table: who is working on what now (the Guide, each company an agent reads, a step working on its own) with its time, and the activity so far (planning notes, then each agent's thinking, searches, reads, and finishes from Core's `agent_activity`).
- **`StepActivity.tsx`**: What the shown step was asked (its question or search), and for an agent step each company it reads (reading with its searches, done, or failed) with time, cost, and the agent's note.
- **`Table.tsx`**: Sortable results table with sticky Company column, diff badges (`+`/`-`), formatted metrics, and per-row citation count button.
- **`Evidence.tsx`**: Right slide-over Citation Pane showing row fields, locators grouped by column, resolved `before` / highlighted `quote` / `after` passages, and `Open filing` via `bridge.openLink`.
- **`instructions.ts`**: Prompt instructions for Terminal's orchestrator explaining Research Core coverage (no live prices, `EntityPublicFloat` size proxy, reconciled ownership %), driving via `state.prompt` (planned and run at once, no cost confirmation), the plan's steps and their live status in `output.steps`, step inspection, run diffs, and `[^loc:v1:...]` citations from `panels/<id>/text`.
