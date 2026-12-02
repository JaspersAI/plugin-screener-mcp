import { defineConnection, definePlugin, defineSource, defineView } from '@jaspers-ai/sdk'
import { z } from 'zod'
import { INSTRUCTIONS } from './instructions'
import { ScreenerView } from './ScreenerView'
import { summarize } from './screener'

const SortSchema = z.object({
  column: z.string().min(1),
  direction: z.enum(['asc', 'desc']),
})

const StateSchema = z.object({
  /** Plain-English screening request or follow-up. Setting this submits to the Guide Agent and clears prompt. */
  prompt: z.string().default(''),
  /** Optional Tier 1 Guide Skill id activated alongside prompt. */
  guideSkill: z.string().nullable().default(null),
  /** Server session id owned by the view once created. */
  sessionId: z.string().nullable().default(null),
  /** Active revision id in the session. */
  revisionId: z.string().nullable().default(null),
  /** Active preview or full screen_run_id in the session. */
  runId: z.string().nullable().default(null),
  /** Optional prior screen_run_id to diff matched tickers against. */
  diffAgainstRunId: z.string().nullable().default(null),
  /** Optional Research Core step_id currently inspected in the table. */
  inspectStepId: z.string().nullable().default(null),
  /** Server-backed sort specification. */
  sort: SortSchema.nullable().default(null),
  /** Zero-based results page index. */
  page: z.number().int().min(0).default(0),
  /** Ticker whose Citation Pane is open; empty for none. */
  openTicker: z.string().default(''),
  /** Focused loc:v1 citation locator inside the open Citation Pane; empty for none. */
  openLocator: z.string().default(''),
  /** Whether the Guide drawer is collapsed. */
  guideFolded: z.boolean().default(false),
})

const StepStatusSchema = z.enum(['pending', 'running', 'succeeded', 'partial', 'failed', 'cancelled'])
const RunKindSchema = z.enum(['preview', 'full'])
const RunStatusSchema = z.enum(['submitting', 'queued', 'running', 'succeeded', 'partial', 'failed', 'cancelled'])

const CostEstimateSchema = z.object({
  preview_cost_usd: z.number(),
  full_estimated_cost_usd: z.number(),
  estimated_qual_companies: z.number().int(),
  reused_step_ids: z.array(z.string()),
  requires_confirmation: z.boolean(),
})

const DiffSchema = z.object({
  against_run_id: z.string(),
  added_tickers: z.array(z.string()),
  removed_tickers: z.array(z.string()),
  retained_count: z.number().int(),
})

const OutputStepSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: StepStatusSchema,
  row_count: z.number().int().nullable(),
  reused: z.boolean(),
})

const OutputSchema = z.object({
  session_id: z.string().nullable(),
  revision_id: z.string().nullable(),
  version: z.number().int().nullable(),
  lifecycle_status: z.string().nullable(),
  title: z.string(),
  run_id: z.string().nullable(),
  run_kind: RunKindSchema.nullable(),
  run_status: RunStatusSchema.nullable(),
  matched_count: z.number().int().nullable(),
  tickers: z.array(z.string()),
  columns: z.array(z.string()),
  steps: z.array(OutputStepSchema),
  cost_estimate: CostEstimateSchema.nullable(),
  diff: DiffSchema.nullable(),
  reused_step_ids: z.array(z.string()),
  activated_skills: z.array(z.string()),
  inspect_step_id: z.string().nullable(),
  open_ticker: z.string(),
  last_reply: z.string(),
  guide_status: z.enum(['idle', 'working']),
  guide_step: z.string(),
  error: z.string().nullable(),
})

const skills = defineSource({
  mcp: 'jaspers',
  tool: 'screen_skills',
  ttlMs: 300_000,
  internal: true,
  description: 'List available Tier 1 Guide Skills and Tier 2 Step Reader Skills.',
})

const session = defineSource({
  mcp: 'jaspers',
  tool: 'screen_session',
  ttlMs: 0,
  internal: true,
  description: 'Restore a full screening session snapshot (revisions, runs, turns).',
})

// Only the view runs the Guide, from state.prompt: it starts a turn and follows the turn's events in the panel.
// Offered to the orchestrator too, it was called beside the view and every request cost two Guide turns.
const guide = defineSource({
  mcp: 'jaspers',
  tool: 'screen_guide',
  ttlMs: 0,
  internal: true,
  description: 'Start a Screening Guide Agent turn; it answers at once with the running turn.',
})

const events = defineSource({
  mcp: 'jaspers',
  tool: 'screen_events',
  ttlMs: 0,
  internal: true,
  description: "Read a session's events after a seq: what a running Guide turn does, step by step.",
})

const preview = defineSource({
  mcp: 'jaspers',
  tool: 'screen_preview',
  ttlMs: 0,
  description: 'Run the $0 code-only universe and quantitative preview on Research Core for a session revision.',
})

const inspectStep = defineSource({
  mcp: 'jaspers',
  tool: 'screen_inspect_step',
  ttlMs: 0,
  internal: true,
  description: 'Inspect intermediate step rows and metrics for a preview or full screen run.',
})

const edit = defineSource({
  mcp: 'jaspers',
  tool: 'screen_edit',
  ttlMs: 0,
  description: 'Edit filters, columns, or qualitative questions into a new revision reusing unchanged parent steps.',
})

const prepare = defineSource({
  mcp: 'jaspers',
  tool: 'screen_prepare',
  ttlMs: 0,
  internal: true,
  description: 'Compile and validate the full/qualitative plan and return the exact USD cost estimate for user confirmation.',
})

const run = defineSource({
  mcp: 'jaspers',
  tool: 'screen_run',
  ttlMs: 0,
  description:
    'Dispatch a full/qualitative screen run on Research Core after explicit user cost confirmation (requires confirm_cost_usd).',
})

const runStatus = defineSource({
  mcp: 'jaspers',
  tool: 'screen_run_status',
  ttlMs: 0,
  internal: true,
  description: 'Fetch non-blocking synced run status, revision state, and Research Core step progress.',
})

const results = defineSource({
  mcp: 'jaspers',
  tool: 'screen_results',
  ttlMs: 0,
  description: 'Retrieve cited result rows, sorting, paging, and optional run-to-run ticker diffs for a screen run.',
})

const cancel = defineSource({
  mcp: 'jaspers',
  tool: 'screen_cancel',
  ttlMs: 0,
  internal: true,
  description: 'Cancel an in-progress preview or full screen run on Research Core.',
})

const retry = defineSource({
  mcp: 'jaspers',
  tool: 'screen_retry',
  ttlMs: 0,
  internal: true,
  description: 'Retry failed or partial items in a screen run on Research Core.',
})

const citation = defineSource({
  mcp: 'jaspers',
  tool: 'screen_citation',
  ttlMs: 300_000,
  description: 'Resolve a loc:v1 citation locator to its verified source passage with surrounding context.',
})

export default definePlugin({
  id: 'screener-mcp',
  connections: {
    jaspers: defineConnection({
      url: 'https://screener-api.jsprai.com/mcp',
      auth: 'oauth',
      tools: [
        'screen_skills',
        'screen_session',
        'screen_guide',
        'screen_events',
        'screen_preview',
        'screen_inspect_step',
        'screen_edit',
        'screen_prepare',
        'screen_run',
        'screen_run_status',
        'screen_results',
        'screen_cancel',
        'screen_retry',
        'screen_citation',
      ],
    }),
  },
  sources: {
    skills,
    session,
    guide,
    events,
    preview,
    'inspect-step': inspectStep,
    edit,
    prepare,
    run,
    'run-status': runStatus,
    results,
    cancel,
    retry,
    citation,
  },
  views: {
    screener: defineView(ScreenerView, {
      title: 'Screener',
      state: StateSchema,
      output: OutputSchema,
      instructions: INSTRUCTIONS,
      renders: [guide, preview, run],
      summarize: (state, output) => summarize(state, output),
    }),
  },
})
