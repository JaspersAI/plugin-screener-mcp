// Pure domain types, MCP payload parsers, financial formatting, locator extraction, step labels,
// and orchestrator output fitting for the Research Core Screener BFF plugin.
// No React and no SDK imports: tested directly under Node's test runner.

export type RunKind = 'preview' | 'full'

export type RunStatus = 'submitting' | 'queued' | 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled'

export type StepStatus = 'pending' | 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled'

export interface GuideSkillInfo {
  id: string
  name: string
  description: string
  version: string
}

export interface SkillsCatalog {
  guide: GuideSkillInfo[]
  reader: GuideSkillInfo[]
}

export interface CostEstimate {
  preview_cost_usd: number
  full_estimated_cost_usd: number
  estimated_qual_companies: number
  reused_step_ids: string[]
  requires_confirmation: boolean
}

export interface PreparedFullRun {
  revision_id: string
  lifecycle_status: string
  cost_estimate: CostEstimate
  parent_core_run_id: string | null
  reused_step_ids: string[]
}

export interface TurnRecord {
  turn_id: string
  session_id: string
  role: string
  status: string
  message: string
  user_message: string | null
  activated_skills: string[]
  created_revision_id: string | null
  preview_run_id: string | null
  pending_confirmation: PreparedFullRun | null
  error: string | null
  created_at: string | null
  finished_at: string | null
}

export interface PlanStepInfo {
  step_id: string
  type: string
  op: string | null
  status: StepStatus
  total: number
  succeeded: number
  failed: number
  running: number
  pending: number
  cancelled: number
  row_count: number | null
  cost_usd: number
  reused: boolean
}

export interface RevisionRecord {
  revision_id: string
  session_id: string
  version: number
  parent_revision_id: string | null
  lifecycle_status: string
  draft_spec: Record<string, unknown> | null
  grounded_spec: Record<string, unknown> | null
  cost_estimate: CostEstimate | null
  reused_step_ids: string[]
  created_at: string | null
  updated_at: string | null
}

export interface RunRecord {
  screen_run_id: string
  session_id: string
  revision_id: string
  run_kind: RunKind
  core_run_id: string | null
  parent_core_run_id: string | null
  status: RunStatus
  matched_count: number | null
  matched_tickers: string[]
  spent_usd: number
  error: string | null
  created_at: string | null
  finished_at: string | null
}

export interface SessionRecord {
  session_id: string
  title: string
  as_of: string | null
  latest_revision_id: string | null
  created_at: string | null
  updated_at: string | null
}

export interface SessionSnapshot {
  session: SessionRecord | null
  revisions: RevisionRecord[]
  runs: RunRecord[]
  turns: TurnRecord[]
  last_event_seq: number
}

export interface GuideResponse {
  session_id: string | null
  reply: string
  activated_skills: string[]
  created_revision_id: string | null
  preview_run_id: string | null
  pending_confirmation: PreparedFullRun | null
  turn: TurnRecord | null
}

export interface TickerDiff {
  against_run_id: string
  added_tickers: string[]
  removed_tickers: string[]
  retained_count: number
}

export type RowData = Record<string, unknown>

export interface ResultsPayload {
  screen_run_id: string | null
  run: RunRecord | null
  report_status: number | null
  total_rows: number
  offset: number
  limit: number
  rows: RowData[]
  citations: Record<string, unknown>[]
  diff: TickerDiff | null
}

export interface RunStatusPayload {
  screen_run_id: string | null
  run: RunRecord | null
  revision: RevisionRecord | null
  steps: PlanStepInfo[]
  rows: RowData[]
  citations: Record<string, unknown>[]
  reused_step_ids: string[]
}

export interface StepDetailPayload {
  run_id: string | null
  step_id: string | null
  row_count: number
  rows: RowData[]
}

export interface CitationPassage {
  locator: string
  kind: string | null
  title: string
  form_type: string | null
  filed_date: string | null
  company: string | null
  source_url: string | null
  before: string
  quote: string
  after: string
}

export interface RowLocator {
  column: string
  locator: string
}

export interface SortSpec {
  column: string
  direction: 'asc' | 'desc'
}

export interface PlanSummary {
  title: string
  query: string
  universe: string[]
  quantFilters: string[]
  qualColumns: { id: string; label: string; question: string }[]
  hasSemanticPrefilter: boolean
}

export interface State {
  prompt: string
  guideSkill: string | null
  sessionId: string | null
  revisionId: string | null
  runId: string | null
  diffAgainstRunId: string | null
  inspectStepId: string | null
  sort: SortSpec | null
  page: number
  openTicker: string
  openLocator: string
  guideFolded: boolean
}

export interface OutputStep {
  id: string
  label: string
  status: StepStatus
  row_count: number | null
  reused: boolean
}

export interface Output {
  session_id: string | null
  revision_id: string | null
  version: number | null
  lifecycle_status: string | null
  title: string
  run_id: string | null
  run_kind: RunKind | null
  run_status: RunStatus | null
  matched_count: number | null
  tickers: string[]
  columns: string[]
  steps: OutputStep[]
  cost_estimate: CostEstimate | null
  diff: TickerDiff | null
  reused_step_ids: string[]
  activated_skills: string[]
  inspect_step_id: string | null
  open_ticker: string
  last_reply: string
  /** 'working' while a Guide turn runs; it takes a minute or more and reports each step in the panel. */
  guide_status: 'idle' | 'working'
  /** The latest thing the working Guide reported, for the orchestrator; '' when idle. */
  guide_step: string
  error: string | null
}

export type SourceResultLike =
  | { kind: 'dataset'; datasetId?: string; rowCount?: number; meta: Record<string, unknown> }
  | { kind: 'text'; resultId?: string; text: string }

const RUN_STATUSES: ReadonlySet<string> = new Set([
  'submitting',
  'queued',
  'running',
  'succeeded',
  'partial',
  'failed',
  'cancelled',
])

const ACTIVE_RUN_STATUSES: ReadonlySet<RunStatus> = new Set(['submitting', 'queued', 'running'])
const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set(['succeeded', 'partial', 'failed', 'cancelled'])

export function isActiveRunStatus(status: RunStatus | null | undefined): boolean {
  return status != null && ACTIVE_RUN_STATUSES.has(status)
}

export function isTerminalRunStatus(status: RunStatus | null | undefined): boolean {
  return status != null && TERMINAL_RUN_STATUSES.has(status)
}

/**
 * Decodes either a Terminal `dataset` RunResult (meta + rows) or a `text` RunResult (JSON string)
 * into a single plain object payload.
 */
export function parseRunResult(result: SourceResultLike, rows?: RowData[]): Record<string, unknown> {
  if (result.kind === 'dataset') {
    const meta = isRecord(result.meta) ? result.meta : {}
    const resolvedRows = Array.isArray(rows) ? rows : Array.isArray(meta.rows) ? meta.rows.filter(isRecord) : []
    return { ...meta, rows: resolvedRows }
  }
  return parseJsonObject(result.text)
}

export function parseSkillsCatalog(raw: Record<string, unknown>): SkillsCatalog {
  const readList = (value: unknown): GuideSkillInfo[] => {
    if (!Array.isArray(value)) return []
    const out: GuideSkillInfo[] = []
    for (const item of value) {
      if (!isRecord(item)) continue
      const id = str(item.id) ?? str(item.name)
      if (!id) continue
      out.push({
        id,
        name: str(item.name) ?? id,
        description: str(item.description) ?? '',
        version: str(item.version) ?? '1.0.0',
      })
    }
    return out
  }
  return {
    guide: readList(raw.guide),
    reader: readList(raw.reader),
  }
}

export function parseCostEstimate(raw: unknown): CostEstimate | null {
  if (!isRecord(raw)) return null
  const fullCost = num(raw.full_estimated_cost_usd)
  const previewCost = num(raw.preview_cost_usd)
  const qualCompanies = num(raw.estimated_qual_companies)
  if (fullCost === null && previewCost === null && qualCompanies === null) return null
  return {
    preview_cost_usd: previewCost ?? 0,
    full_estimated_cost_usd: fullCost ?? 0,
    estimated_qual_companies: Math.max(0, Math.round(qualCompanies ?? 0)),
    reused_step_ids: strArray(raw.reused_step_ids),
    requires_confirmation: raw.requires_confirmation === true || (fullCost ?? 0) > 0,
  }
}

export function parsePreparedFullRun(raw: unknown): PreparedFullRun | null {
  if (!isRecord(raw)) return null
  const revisionId = str(raw.revision_id)
  const costEstimate = parseCostEstimate(raw.cost_estimate)
  if (!revisionId || !costEstimate) return null
  return {
    revision_id: revisionId,
    lifecycle_status: str(raw.lifecycle_status) ?? 'confirming_cost',
    cost_estimate: costEstimate,
    parent_core_run_id: str(raw.parent_core_run_id),
    reused_step_ids: strArray(raw.reused_step_ids).length > 0 ? strArray(raw.reused_step_ids) : costEstimate.reused_step_ids,
  }
}

export function parseTurnRecord(raw: unknown): TurnRecord | null {
  if (!isRecord(raw)) return null
  const turnId = str(raw.turn_id)
  if (!turnId) return null
  const meta = isRecord(raw.metadata) ? raw.metadata : {}
  return {
    turn_id: turnId,
    session_id: str(raw.session_id) ?? '',
    role: str(raw.role) ?? 'assistant',
    status: str(raw.status) ?? 'completed',
    message: typeof raw.message === 'string' ? raw.message : '',
    user_message: str(meta.user_message) ?? (raw.role === 'user' ? str(raw.message) : null),
    activated_skills: strArray(raw.activated_skills),
    created_revision_id: str(meta.created_revision_id),
    preview_run_id: str(meta.preview_run_id),
    pending_confirmation: parsePreparedFullRun(meta.pending_confirmation),
    error: str(meta.error),
    created_at: str(raw.created_at),
    finished_at: str(raw.finished_at),
  }
}

export function parseRevisionRecord(raw: unknown): RevisionRecord | null {
  if (!isRecord(raw)) return null
  const revisionId = str(raw.revision_id)
  if (!revisionId) return null
  const costEstimate = parseCostEstimate(raw.cost_estimate)
  const explicitReused = strArray(raw.reused_step_ids)
  return {
    revision_id: revisionId,
    session_id: str(raw.session_id) ?? '',
    version: Math.max(1, Math.round(num(raw.version) ?? 1)),
    parent_revision_id: str(raw.parent_revision_id),
    lifecycle_status: str(raw.lifecycle_status) ?? 'grounded',
    draft_spec: isRecord(raw.draft_spec) ? raw.draft_spec : null,
    grounded_spec: isRecord(raw.grounded_spec) ? raw.grounded_spec : null,
    cost_estimate: costEstimate,
    reused_step_ids: explicitReused.length > 0 ? explicitReused : (costEstimate?.reused_step_ids ?? []),
    created_at: str(raw.created_at),
    updated_at: str(raw.updated_at),
  }
}

export function parseRunRecord(raw: unknown): RunRecord | null {
  if (!isRecord(raw)) return null
  const screenRunId = str(raw.screen_run_id)
  if (!screenRunId) return null
  const rawKind = str(raw.run_kind)
  const runKind: RunKind = rawKind === 'full' ? 'full' : 'preview'
  const rawStatus = str(raw.status)?.toLowerCase() ?? 'queued'
  const normalized = rawStatus === 'completed' ? 'succeeded' : rawStatus
  const status: RunStatus = RUN_STATUSES.has(normalized) ? (normalized as RunStatus) : 'running'
  return {
    screen_run_id: screenRunId,
    session_id: str(raw.session_id) ?? '',
    revision_id: str(raw.revision_id) ?? '',
    run_kind: runKind,
    core_run_id: str(raw.core_run_id),
    parent_core_run_id: str(raw.parent_core_run_id),
    status,
    matched_count: num(raw.matched_count) !== null ? Math.round(num(raw.matched_count)!) : null,
    matched_tickers: strArray(raw.matched_tickers),
    spent_usd: Math.max(0, num(raw.spent_usd) ?? 0),
    error: str(raw.error),
    created_at: str(raw.created_at),
    finished_at: str(raw.finished_at),
  }
}

export function parseSessionRecord(raw: unknown): SessionRecord | null {
  if (!isRecord(raw)) return null
  const sessionId = str(raw.session_id)
  if (!sessionId) return null
  return {
    session_id: sessionId,
    title: str(raw.title) ?? '',
    as_of: str(raw.as_of),
    latest_revision_id: str(raw.latest_revision_id),
    created_at: str(raw.created_at),
    updated_at: str(raw.updated_at),
  }
}

export function parseSessionSnapshot(raw: Record<string, unknown>): SessionSnapshot {
  const revisions = (Array.isArray(raw.revisions) ? raw.revisions : [])
    .map(parseRevisionRecord)
    .filter((item): item is RevisionRecord => item !== null)
  const runs = (Array.isArray(raw.runs) ? raw.runs : [])
    .map(parseRunRecord)
    .filter((item): item is RunRecord => item !== null)
  const turns = (Array.isArray(raw.turns) ? raw.turns : [])
    .map(parseTurnRecord)
    .filter((item): item is TurnRecord => item !== null)
  return {
    session: parseSessionRecord(raw.session),
    revisions,
    runs,
    turns,
    last_event_seq: Math.max(0, Math.round(num(raw.last_event_seq) ?? 0)),
  }
}

/** One entry of a session's event log, as `screen_events` answers it. */
export interface SessionEvent {
  seq: number
  kind: string
  payload: Record<string, unknown>
}

export function parseSessionEvents(raw: Record<string, unknown>): SessionEvent[] {
  const events: SessionEvent[] = []
  for (const item of Array.isArray(raw.events) ? raw.events : []) {
    if (!isRecord(item)) continue
    const seq = num(item.seq)
    const kind = str(item.event_kind)
    if (seq === null || !kind) continue
    events.push({ seq, kind, payload: isRecord(item.payload) ? item.payload : {} })
  }
  return events.sort((a, b) => a.seq - b.seq)
}

/** A line of what the Guide did. `thinking` marks a model round begun, worth showing only while it is the latest. */
export interface GuideStep {
  seq: number
  kind: 'thinking' | 'thought' | 'step' | 'error'
  text: string
}

const GUIDE_TOOL_LINES: Record<string, (args: Record<string, unknown>) => string | null> = {
  list_guide_skills: () => 'Reading the guide skills',
  load_guide_skill: () => null, // skill_activated says it, with the skill
  draft_and_ground: (args) => {
    const instruction = str(args.instruction)
    return instruction ? `Drafting the screen: ${instruction}` : 'Drafting the screen'
  },
  run_preview: () => 'Running the $0 preview',
  inspect_step: (args) => {
    const stepId = str(args.step_id)
    return stepId ? `Reading ${stepLabel(stepId)}` : 'Reading a step'
  },
  prepare_full_run: () => 'Estimating the full run',
  get_results_summary: () => 'Reading the preview results',
}

/** What one session event says the Guide did, as a person reads it; null for an event that adds nothing to read. */
export function guideStep(event: SessionEvent): GuideStep | null {
  const { seq, kind, payload } = event
  const line = (stepKind: GuideStep['kind'], text: string | null): GuideStep | null =>
    text ? { seq, kind: stepKind, text } : null
  switch (kind) {
    case 'guide_thinking':
      return line('thinking', 'Thinking')
    case 'guide_thought':
      return line('thought', str(payload.text))
    case 'skill_activated':
      return line('step', str(payload.skill_id) ? `Using the ${str(payload.skill_id)} skill` : null)
    case 'tool_called': {
      const tool = str(payload.tool) ?? ''
      const describe = GUIDE_TOOL_LINES[tool]
      return line('step', describe ? describe(isRecord(payload.args) ? payload.args : {}) : tool || null)
    }
    case 'guide_tool_error':
      return line('error', `${str(payload.tool) ?? 'A tool'} failed: ${str(payload.error) ?? 'unknown error'}`)
    case 'run_started':
      return line('step', payload.run_kind === 'full' ? 'Full run started' : 'Preview started')
    case 'core_step_succeeded': {
      const data = isRecord(payload.data) && isRecord(payload.data.payload) ? payload.data.payload : {}
      const stepId = str(data.step_id)
      const rows = num(data.row_count)
      if (!stepId) return null
      return line('step', rows === null ? `${stepLabel(stepId)} done` : `${stepLabel(stepId)}: ${rows.toLocaleString('en-US')} rows`)
    }
    case 'core_run_completed': {
      const data = isRecord(payload.data) && isRecord(payload.data.payload) ? payload.data.payload : {}
      const rows = num(data.row_count)
      return line('step', rows === null ? 'Preview finished' : `Preview finished: ${rows.toLocaleString('en-US')} matches`)
    }
    case 'core_run_failed':
      return line('error', 'The preview run failed')
    default:
      return null
  }
}

/** What is known so far of one Guide turn, from its session's events. */
export interface TurnFollow {
  turnId: string
  /** The last event seq read; the next read asks for events after it. */
  cursor: number
  started: boolean
  steps: GuideStep[]
  ended: 'completed' | 'failed' | null
  error: string | null
}

export function newTurnFollow(turnId: string): TurnFollow {
  return { turnId, cursor: 0, started: false, steps: [], ended: null, error: null }
}

/**
 * Folds a page of session events into `follow`. Steps count from the turn's own `turn_started`, so events of
 * earlier turns in the session are passed over; it ends at `turn_completed` or `turn_failed` naming the turn.
 */
export function followTurn(follow: TurnFollow, events: readonly SessionEvent[]): TurnFollow {
  let next = follow
  for (const event of events) {
    if (event.seq <= next.cursor || next.ended) continue
    next = { ...next, cursor: event.seq }
    const ofThisTurn = event.payload.turn_id === next.turnId
    if (ofThisTurn && (event.kind === 'turn_completed' || event.kind === 'turn_failed')) {
      next = {
        ...next,
        ended: event.kind === 'turn_completed' ? 'completed' : 'failed',
        error: event.kind === 'turn_failed' ? (str(event.payload.error) ?? 'The Guide stopped before it finished.') : null,
      }
      continue
    }
    if (!next.started) {
      if (ofThisTurn && event.kind === 'turn_started') next = { ...next, started: true }
      continue
    }
    const step = guideStep(event)
    if (step) next = { ...next, steps: [...next.steps, step] }
  }
  return next
}

/** The latest step worth naming, for the orchestrator: a reasoning summary or an action, not a bare "Thinking". */
export function latestGuideLine(steps: readonly GuideStep[]): string {
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].kind !== 'thinking') return steps[i].text
  }
  return steps.length > 0 ? 'Thinking' : 'Starting'
}

export function parseGuideResponse(raw: Record<string, unknown>): GuideResponse {
  return {
    session_id: str(raw.session_id),
    reply: typeof raw.reply === 'string' ? raw.reply : '',
    activated_skills: strArray(raw.activated_skills),
    created_revision_id: str(raw.created_revision_id),
    preview_run_id: str(raw.preview_run_id),
    pending_confirmation: parsePreparedFullRun(raw.pending_confirmation),
    turn: parseTurnRecord(raw.turn),
  }
}

export function parsePlanSteps(rawSteps: unknown, reusedStepIds: readonly string[] = []): PlanStepInfo[] {
  if (!Array.isArray(rawSteps)) return []
  const reusedSet = new Set(reusedStepIds)
  const steps: PlanStepInfo[] = []
  for (const item of rawSteps) {
    if (!isRecord(item)) continue
    const stepObj = isRecord(item.step) ? item.step : item
    const progressObj = isRecord(item.progress) ? item.progress : item
    const stepId = str(stepObj.id) ?? str(progressObj.step_id) ?? str(item.step_id) ?? str(item.id)
    if (!stepId) continue
    const type = str(stepObj.type) ?? 'code'
    const op = str(stepObj.op)
    const total = Math.max(0, Math.round(num(progressObj.total) ?? 0))
    const succeeded = Math.max(0, Math.round(num(progressObj.succeeded) ?? 0))
    const failed = Math.max(0, Math.round(num(progressObj.failed) ?? 0))
    const running = Math.max(0, Math.round(num(progressObj.running) ?? 0))
    const pending = Math.max(0, Math.round((num(progressObj.pending) ?? 0) + (num(progressObj.ready) ?? 0)))
    const cancelled = Math.max(0, Math.round((num(progressObj.cancelled) ?? 0) + (num(progressObj.blocked) ?? 0)))
    const rowCount = num(progressObj.row_count) !== null ? Math.round(num(progressObj.row_count)!) : null
    const costUsd = Math.max(0, num(progressObj.cost_usd) ?? 0)
    const status = inferStepStatus(str(item.status) ?? str(progressObj.status), {
      total,
      succeeded,
      failed,
      running,
      pending,
      cancelled,
    })
    steps.push({
      step_id: stepId,
      type,
      op,
      status,
      total,
      succeeded,
      failed,
      running,
      pending,
      cancelled,
      row_count: rowCount,
      cost_usd: costUsd,
      reused: reusedSet.has(stepId) || item.reused === true,
    })
  }
  return steps
}

function inferStepStatus(
  explicit: string | null,
  counts: { total: number; succeeded: number; failed: number; running: number; pending: number; cancelled: number },
): StepStatus {
  const norm = explicit?.toLowerCase() ?? ''
  if (norm === 'succeeded' || norm === 'completed') return 'succeeded'
  if (norm === 'running') return 'running'
  if (norm === 'failed' || norm === 'error') return 'failed'
  if (norm === 'cancelled') return 'cancelled'
  if (norm === 'partial') return 'partial'
  if (norm === 'pending' || norm === 'queued' || norm === 'ready') return 'pending'
  if (counts.running > 0) return 'running'
  if (counts.total > 0 && counts.succeeded === counts.total && counts.failed === 0 && counts.cancelled === 0) return 'succeeded'
  if (counts.failed > 0 && counts.succeeded > 0) return 'partial'
  if (counts.failed > 0) return 'failed'
  if (counts.cancelled > 0 && counts.pending === 0) return 'cancelled'
  if (counts.succeeded > 0 && counts.pending > 0) return 'running'
  return 'pending'
}

export function parseTickerDiff(raw: unknown): TickerDiff | null {
  if (!isRecord(raw)) return null
  const against = str(raw.against_run_id)
  if (!against) return null
  return {
    against_run_id: against,
    added_tickers: strArray(raw.added_tickers),
    removed_tickers: strArray(raw.removed_tickers),
    retained_count: Math.max(0, Math.round(num(raw.retained_count) ?? 0)),
  }
}

export function parseRunStatusPayload(raw: Record<string, unknown>, reusedFallback: readonly string[] = []): RunStatusPayload {
  const revision = parseRevisionRecord(raw.revision)
  const run = parseRunRecord(raw.run)
  const reused =
    strArray(raw.reused_step_ids).length > 0
      ? strArray(raw.reused_step_ids)
      : revision?.reused_step_ids.length
        ? revision.reused_step_ids
        : [...reusedFallback]
  const rows = Array.isArray(raw.rows) ? raw.rows.filter(isRecord) : []
  const citations = Array.isArray(raw.citations) ? raw.citations.filter(isRecord) : []
  return {
    screen_run_id: str(raw.screen_run_id) ?? run?.screen_run_id ?? null,
    run,
    revision,
    steps: parsePlanSteps(raw.steps, reused),
    rows,
    citations,
    reused_step_ids: reused,
  }
}

export function parseResultsPayload(raw: Record<string, unknown>): ResultsPayload {
  const run = parseRunRecord(raw.run)
  const rows = Array.isArray(raw.rows) ? raw.rows.filter(isRecord) : []
  const citations = Array.isArray(raw.citations) ? raw.citations.filter(isRecord) : []
  return {
    screen_run_id: str(raw.screen_run_id) ?? run?.screen_run_id ?? null,
    run,
    report_status: num(raw.report_status) !== null ? Math.round(num(raw.report_status)!) : null,
    total_rows: Math.max(rows.length, Math.round(num(raw.total_rows) ?? rows.length)),
    offset: Math.max(0, Math.round(num(raw.offset) ?? 0)),
    limit: Math.max(1, Math.round(num(raw.limit) ?? 100)),
    rows,
    citations,
    diff: parseTickerDiff(raw.diff),
  }
}

export function parseStepDetailPayload(raw: Record<string, unknown>): StepDetailPayload {
  const rows = Array.isArray(raw.rows) ? raw.rows.filter(isRecord) : []
  return {
    run_id: str(raw.run_id),
    step_id: str(raw.step_id),
    row_count: Math.max(rows.length, Math.round(num(raw.row_count) ?? rows.length)),
    rows,
  }
}

export function parseCitationPassage(raw: Record<string, unknown>, fallbackLocator = ''): CitationPassage {
  const rawUrl = str(raw.source_url) ?? str(raw.url)
  const safeUrl = rawUrl && (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) ? rawUrl : null
  const quote =
    (typeof raw.text === 'string' && raw.text) ||
    (typeof raw.quote === 'string' && raw.quote) ||
    (typeof raw.passage === 'string' && raw.passage) ||
    ''
  return {
    locator: str(raw.locator) ?? fallbackLocator,
    kind: str(raw.kind),
    title: str(raw.title) ?? str(raw.section_title) ?? str(raw.form_type) ?? 'Source passage',
    form_type: str(raw.form_type),
    filed_date: str(raw.filed_date) ?? str(raw.period_end) ?? str(raw.call_date),
    company: str(raw.company) ?? str(raw.ticker),
    source_url: safeUrl,
    before: typeof raw.before === 'string' ? raw.before : '',
    quote,
    after: typeof raw.after === 'string' ? raw.after : '',
  }
}

// Columns, labels, and formatting.

const HIDDEN_COLUMNS: ReadonlySet<string> = new Set([
  'issuer_id',
  'entity_id',
  'cik',
  'ticker',
  'legal_name',
  'name',
  '_locators',
  'sic',
  'fye',
])

/**
 * Infers ordered display columns from result rows.
 * Excludes identity and internal fields (`issuer_id`, `ticker`, `legal_name`, `_locators`, `sic`, `fye`).
 * Keeps `sector` visible only when at least one row carries a non-empty sector value.
 */
export function inferColumns(rows: readonly RowData[]): string[] {
  const seen = new Set<string>()
  const columns: string[] = []
  let hasInformativeSector = false
  for (const row of rows) {
    if (typeof row.sector === 'string' && row.sector.trim() !== '') {
      hasInformativeSector = true
    }
    for (const key of Object.keys(row)) {
      if (HIDDEN_COLUMNS.has(key) || key.startsWith('_') || seen.has(key)) continue
      seen.add(key)
      columns.push(key)
    }
  }
  if (!hasInformativeSector) {
    return columns.filter((col) => col !== 'sector')
  }
  return columns
}

const COLUMN_ACRONYMS: Record<string, string> = {
  usd: 'USD',
  xbrl: 'XBRL',
  ebitda: 'EBITDA',
  ebit: 'EBIT',
  eps: 'EPS',
  fcf: 'FCF',
  ocf: 'OCF',
  roe: 'ROE',
  roa: 'ROA',
  roic: 'ROIC',
  yoy: 'YoY',
  qoq: 'QoQ',
  cagr: 'CAGR',
  ltm: 'LTM',
  sga: 'SG&A',
  rnd: 'R&D',
  sic: 'SIC',
  sec: 'SEC',
  cik: 'CIK',
  fye: 'FYE',
  pct: '%',
  inst: 'Inst.',
  '13f': '13F',
  '13d': '13D',
  '13g': '13G',
  '13dg': '13D/G',
  txns: 'Txns',
  lt: 'LT',
  st: 'ST',
}

export function columnLabel(col: string): string {
  const rawParts = col.split('_').filter(Boolean)
  if (rawParts.length === 0) return col
  const mapped = rawParts.map((part) => COLUMN_ACRONYMS[part.toLowerCase()] ?? part)
  if (mapped[0] === rawParts[0]) {
    mapped[0] = mapped[0]!.charAt(0).toUpperCase() + mapped[0]!.slice(1)
  }
  return mapped.join(' ')
}

const PCT_POINT_COL_RE = /(?:_pct$|^pct_|pct_of_class|insider_pct|inst_pct|ownership_pct)/i
const NON_USD_SUFFIX_RE = /(?:_pct|_ratio|_margin|_growth|_cagr|_count|_holders|_buyers|_txns|_shares|_multiple|_yield|_date|_days|_years)$/i
const USD_COL_RE =
  /(?:_usd$|^(?:revenue|total_revenue|net_revenue|sales|public_float|market_value|market_cap|enterprise_value|cash|total_cash|debt|total_debt|net_debt|ebitda|ebit|operating_income|net_income|gross_profit|free_cash_flow|operating_cash_flow|capex|assets|total_assets|liabilities|stockholders_equity|equity))/i
const MARGIN_OR_GROWTH_RE = /(?:margin|roe|roa|roic|growth|cagr|yield)/i
const RATIO_OR_MULTIPLE_RE = /(?:ratio|multiple|leverage|coverage|turnover|_to_)/i

function trimTrailingZero(text: string): string {
  return text.endsWith('.0') ? text.slice(0, -2) : text
}

export function formatUsd(value: number): string {
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `${sign}$${trimTrailingZero((abs / 1e6).toFixed(1))}M`
  if (abs >= 1e3) return `${sign}$${trimTrailingZero((abs / 1e3).toFixed(1))}K`
  return `${sign}$${abs.toFixed(2)}`
}

function formatPlainNumber(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `${trimTrailingZero((value / 1e6).toFixed(1))}M`
  if (Number.isInteger(value)) return value.toLocaleString('en-US')
  return value.toFixed(2)
}

/** Formats a table cell cleanly for USD, percentage points, ratio/margin fractions, booleans, and nulls. */
export function formatCell(col: string, value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) {
    const items = value.map((item) => String(item ?? '').trim()).filter(Boolean)
    return items.length > 0 ? items.join(', ') : '—'
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—'
    if (PCT_POINT_COL_RE.test(col)) {
      return `${value.toFixed(1)}%`
    }
    if (MARGIN_OR_GROWTH_RE.test(col)) {
      return Math.abs(value) <= 2 ? `${(value * 100).toFixed(1)}%` : `${value.toFixed(1)}%`
    }
    if (RATIO_OR_MULTIPLE_RE.test(col)) {
      return `${value.toFixed(2)}x`
    }
    if (USD_COL_RE.test(col) && !NON_USD_SUFFIX_RE.test(col)) {
      return formatUsd(value)
    }
    return formatPlainNumber(value)
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed === '' ? '—' : trimmed
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return '—'
    }
  }
  return String(value)
}

export function cellSign(col: string, value: unknown): 'up' | 'down' | null {
  if (typeof value === 'boolean') return value ? 'up' : 'down'
  if (typeof value === 'number' && Number.isFinite(value) && value !== 0) {
    if (/(?:growth|cagr|margin|roe|roa|roic|change)/i.test(col)) {
      return value > 0 ? 'up' : 'down'
    }
  }
  return null
}

export function isNumericColumn(col: string, rows: readonly RowData[]): boolean {
  if (PCT_POINT_COL_RE.test(col) || USD_COL_RE.test(col) || MARGIN_OR_GROWTH_RE.test(col) || RATIO_OR_MULTIPLE_RE.test(col)) {
    return true
  }
  for (const row of rows) {
    const v = row[col]
    if (v === null || v === undefined) continue
    return typeof v === 'number'
  }
  return false
}

// Locator extraction.

const LOCATOR_RE = /loc:v1:[a-zA-Z0-9_.:-]+/g

/**
 * Parses `row._locators` (JSON string or object mapping column -> string[]) into a flat deduplicated
 * list of `{ column, locator }` entries for the Citation Pane.
 */
export function extractRowLocators(row: RowData): RowLocator[] {
  const raw = row._locators
  if (raw === null || raw === undefined) return []
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      const matches = trimmed.match(LOCATOR_RE) ?? []
      return dedupeLocators(matches.map((locator) => ({ column: 'source', locator })))
    }
  }
  const collected: RowLocator[] = []
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim().startsWith('loc:v1:')) {
        collected.push({ column: 'source', locator: item.trim() })
      }
    }
    return dedupeLocators(collected)
  }
  if (isRecord(parsed)) {
    for (const [column, value] of Object.entries(parsed)) {
      if (typeof value === 'string') {
        const matches = value.match(LOCATOR_RE) ?? []
        for (const locator of matches) collected.push({ column, locator })
      } else if (Array.isArray(value)) {
        for (const item of value) {
          if (typeof item === 'string') {
            const matches = item.match(LOCATOR_RE) ?? []
            for (const locator of matches) collected.push({ column, locator })
          }
        }
      }
    }
  }
  return dedupeLocators(collected)
}

function dedupeLocators(entries: readonly RowLocator[]): RowLocator[] {
  const seen = new Set<string>()
  const out: RowLocator[] = []
  for (const entry of entries) {
    if (!entry.locator.startsWith('loc:v1:') || seen.has(entry.locator)) continue
    seen.add(entry.locator)
    out.push(entry)
  }
  return out
}

// Step labels.

const STEP_PREFIX_LABELS: readonly [prefix: string, label: string][] = [
  ['sem_top_', 'Top candidates'],
  ['sem_gap_', 'Semantic gap'],
  ['h13f_agg_', '13F holdings'],
  ['s13d_agg_', '13D/13G stakes'],
  ['ins_agg_', 'Insiders'],
  ['ev_agg_', 'Filing events'],
  ['u_', 'Universe'],
  ['pf_', 'Public float'],
  ['qf_', 'XBRL facts'],
  ['h13f_', '13F holdings'],
  ['s13d_', '13D/13G stakes'],
  ['ins_', 'Insiders'],
  ['ev_', 'Filing events'],
  ['sh_', 'Shares out'],
  ['own_', 'Ownership %'],
  ['flt_', 'Quant filter'],
  ['sem_', 'Semantic search'],
  ['qal_', 'Qualitative read'],
  ['qgap_', 'Qualitative gap'],
  ['quni_', 'Qualitative union'],
  ['col_', 'Qualitative columns'],
  ['out_', 'Final output'],
  ['pass_', 'Reused output'],
]

export function stepLabel(step: Pick<PlanStepInfo, 'step_id' | 'op'> | string): string {
  const stepId = typeof step === 'string' ? step : step.step_id
  const op = typeof step === 'string' ? null : step.op
  const lower = stepId.toLowerCase()
  for (const [prefix, label] of STEP_PREFIX_LABELS) {
    if (lower.startsWith(prefix)) return label
  }
  if (op) return columnLabel(op)
  return stepId
}

// Plan summary for the Guide Pane.

export function extractPlanSummary(revision: RevisionRecord | null): PlanSummary | null {
  if (!revision) return null
  const grounded = revision.grounded_spec
  const draft = (grounded && isRecord(grounded.draft) ? grounded.draft : revision.draft_spec) ?? null
  if (!draft) return null
  const title = str(draft.title) ?? ''
  const query = str(draft.query) ?? ''

  const universe: string[] = []
  if (isRecord(draft.universe)) {
    const u = draft.universe
    if (str(u.sector)) universe.push(`Sector: ${columnLabel(str(u.sector)!)}`)
    if (str(u.index_code)) universe.push(`Index: ${str(u.index_code)}`)
    if (str(u.sic_prefix)) universe.push(`SIC ${str(u.sic_prefix)}*`)
    const mics = strArray(u.mics)
    if (mics.length > 0) universe.push(`Exchanges: ${mics.join(', ')}`)
    const queries = strArray(u.queries)
    if (queries.length > 0) universe.push(`Tickers/queries: ${queries.slice(0, 6).join(', ')}${queries.length > 6 ? '…' : ''}`)
    const minFloat = num(u.min_public_float_usd)
    const maxFloat = num(u.max_public_float_usd)
    if (minFloat !== null && maxFloat !== null) {
      universe.push(`Public float ${formatUsd(minFloat)} to ${formatUsd(maxFloat)}`)
    } else if (minFloat !== null) {
      universe.push(`Public float >= ${formatUsd(minFloat)}`)
    } else if (maxFloat !== null) {
      universe.push(`Public float <= ${formatUsd(maxFloat)}`)
    }
  }

  const quantFilters: string[] = []
  if (Array.isArray(draft.quant_filters)) {
    for (const rawFlt of draft.quant_filters) {
      if (!isRecord(rawFlt)) continue
      quantFilters.push(describeQuantFilter(rawFlt))
    }
  }

  const qualColumns: { id: string; label: string; question: string }[] = []
  if (Array.isArray(draft.qual_columns)) {
    for (const rawCol of draft.qual_columns) {
      if (!isRecord(rawCol)) continue
      const id = str(rawCol.column_id)
      if (!id) continue
      qualColumns.push({
        id,
        label: str(rawCol.label) ?? columnLabel(id),
        question: str(rawCol.question) ?? '',
      })
    }
  }

  return {
    title,
    query,
    universe,
    quantFilters,
    qualColumns,
    hasSemanticPrefilter: isRecord(draft.semantic_prefilter),
  }
}

const COMP_OP_SYMBOL: Record<string, string> = {
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  eq: '=',
  between: 'between',
}

function describeQuantFilter(flt: Record<string, unknown>): string {
  const kind = str(flt.kind) ?? ''
  const alias = str(flt.alias) ?? 'metric'
  const label = columnLabel(alias)
  const op = str(flt.op)
  const val = num(flt.value)
  const upper = num(flt.upper_value)

  if (kind === 'ownership_pct') {
    const bucket = str(flt.bucket) ?? 'total'
    const opSym = (op && COMP_OP_SYMBOL[op]) ?? '>='
    if (op === 'between' && val !== null && upper !== null) {
      return `${columnLabel(bucket)} ownership ${val}% to ${upper}%`
    }
    return `${columnLabel(bucket)} ownership ${opSym} ${val ?? ''}%`.trim()
  }
  if (kind === 'xbrl_fact' || kind === 'xbrl_ratio') {
    const opSym = (op && COMP_OP_SYMBOL[op]) ?? ''
    if (op === 'between' && val !== null && upper !== null) {
      return `${label} ${formatCell(alias, val)} to ${formatCell(alias, upper)}`
    }
    if (opSym && val !== null) {
      return `${label} ${opSym} ${formatCell(alias, val)}`
    }
    return label
  }
  if (kind === 'insider') {
    const buyers = num(flt.min_distinct_buyers)
    const since = str(flt.since)
    return `${label}: >= ${buyers ?? 1} insider buyer${(buyers ?? 1) === 1 ? '' : 's'}${since ? ` since ${since}` : ''}`
  }
  if (kind === 'holdings_13f') {
    const holders = num(flt.min_holder_count)
    return `${label}: >= ${holders ?? 1} 13F holder${(holders ?? 1) === 1 ? '' : 's'}`
  }
  if (kind === 'ownership_13dg') {
    const pct = num(flt.min_pct_of_class)
    return `${label}: 13D/G stake >= ${pct ?? 5}%`
  }
  if (kind === 'filing_event') {
    const types = strArray(flt.event_types)
    return `${label}: ${types.join(', ') || 'filing event'}`
  }
  return label
}

// Citation text publishing for Terminal's assistant (`usePublishText`).

export interface PublishedCitationItem {
  column?: string
  citation: CitationPassage
}

/**
 * Formats the open company's resolved citations with `[^<locator>]` markers so the assistant
 * can quote and cite verified passages directly from `panels/<id>/text`.
 */
export function citationPublishText(
  ticker: string,
  companyName: string | null,
  citations: readonly (CitationPassage | PublishedCitationItem)[],
): string {
  const headerName = companyName ? ` (${companyName})` : ''
  const lines = [`Screener citations for ${ticker}${headerName}`]
  if (citations.length === 0) {
    lines.push('', 'No resolved source passages for this company yet.')
    return lines.join('\n')
  }
  for (const entry of citations) {
    const citation = 'citation' in entry ? entry.citation : entry
    const col = 'column' in entry && entry.column ? entry.column : null
    const metaParts = [citation.form_type, citation.filed_date, citation.title].filter(
      (part): part is string => Boolean(part && part.trim()),
    )
    const heading = col ? `${columnLabel(col)} — ${metaParts.join(' · ') || citation.locator}` : metaParts.join(' · ') || citation.locator
    lines.push('', `## ${heading}`)
    if (citation.quote) {
      lines.push(`"${citation.quote}" [^${citation.locator}]`)
    } else {
      lines.push(`[^${citation.locator}]`)
    }
    if (citation.source_url) {
      lines.push(`Source: ${citation.source_url}`)
    }
  }
  return lines.join('\n')
}

// Orchestrator output fitting and summary.

export const OUTPUT_MAX_BYTES = 4096

/**
 * Guarantees `JSON.stringify(out)` stays strictly within Terminal's 4,096-byte UTF-8 budget.
 * Trims `tickers` first, then `last_reply`, then `steps`, then diff lists and secondary arrays.
 */
export function fitOutput(output: Output): Output {
  let fitted: Output = {
    ...output,
    tickers: [...output.tickers],
    columns: [...output.columns],
    steps: [...output.steps],
    reused_step_ids: [...output.reused_step_ids],
    activated_skills: [...output.activated_skills],
    diff: output.diff
      ? {
          ...output.diff,
          added_tickers: [...output.diff.added_tickers],
          removed_tickers: [...output.diff.removed_tickers],
        }
      : null,
  }

  while (fitted.tickers.length > 0 && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    const nextLen = Math.floor(fitted.tickers.length * 0.7)
    fitted = { ...fitted, tickers: fitted.tickers.slice(0, nextLen === fitted.tickers.length ? nextLen - 1 : nextLen) }
  }

  while (fitted.last_reply.length > 0 && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    const target = Math.floor(fitted.last_reply.length * 0.6)
    fitted = {
      ...fitted,
      last_reply: target <= 1 ? '' : `${fitted.last_reply.slice(0, target - 1)}…`,
    }
  }

  while (fitted.guide_step.length > 0 && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    const target = Math.floor(fitted.guide_step.length * 0.6)
    fitted = { ...fitted, guide_step: target <= 1 ? '' : `${fitted.guide_step.slice(0, target - 1)}…` }
  }

  while (fitted.steps.length > 0 && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    fitted = { ...fitted, steps: fitted.steps.slice(0, -1) }
  }

  while (fitted.diff && (fitted.diff.added_tickers.length > 0 || fitted.diff.removed_tickers.length > 0) && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    fitted = {
      ...fitted,
      diff: {
        ...fitted.diff,
        added_tickers: fitted.diff.added_tickers.slice(0, Math.floor(fitted.diff.added_tickers.length * 0.5)),
        removed_tickers: fitted.diff.removed_tickers.slice(0, Math.floor(fitted.diff.removed_tickers.length * 0.5)),
      },
    }
  }

  while (fitted.reused_step_ids.length > 0 && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    fitted = { ...fitted, reused_step_ids: fitted.reused_step_ids.slice(0, -1) }
  }

  while (fitted.columns.length > 0 && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    fitted = { ...fitted, columns: fitted.columns.slice(0, -1) }
  }

  if (fitted.cost_estimate && fitted.cost_estimate.reused_step_ids.length > 0 && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    fitted = {
      ...fitted,
      cost_estimate: { ...fitted.cost_estimate, reused_step_ids: [] },
    }
  }

  if (fitted.error && byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES) {
    const budget = Math.max(0, fitted.error.length - (byteLength(JSON.stringify(fitted)) - OUTPUT_MAX_BYTES) - 4)
    fitted = { ...fitted, error: budget > 1 ? `${fitted.error.slice(0, budget - 1)}…` : null }
  }

  return fitted
}

export function summarize(state: Partial<State>, output: Partial<Output>): string {
  const parts: string[] = []
  const label = output.title ? `Screener: "${output.title}"` : 'Screener'
  parts.push(output.version ? `${label} (v${output.version})` : label)

  if (output.guide_status === 'working') {
    parts.push(output.guide_step ? `Guide working: ${output.guide_step}` : 'Guide working')
  } else if (output.run_kind && output.run_status) {
    parts.push(`${output.run_kind} ${output.run_status}`)
  } else if (output.lifecycle_status) {
    parts.push(output.lifecycle_status)
  } else if (state.prompt) {
    parts.push('drafting prompt')
  } else {
    parts.push('ready for a prompt')
  }

  if (typeof output.matched_count === 'number') {
    parts.push(`${output.matched_count.toLocaleString('en-US')} match${output.matched_count === 1 ? '' : 'es'}`)
  }

  if (output.cost_estimate?.requires_confirmation && output.run_kind !== 'full') {
    parts.push(`est. $${output.cost_estimate.full_estimated_cost_usd.toFixed(2)} awaiting confirmation`)
  }

  if (output.reused_step_ids && output.reused_step_ids.length > 0) {
    parts.push(`${output.reused_step_ids.length} reused step${output.reused_step_ids.length === 1 ? '' : 's'}`)
  }

  if (output.inspect_step_id) {
    parts.push(`inspecting ${stepLabel(output.inspect_step_id)}`)
  }

  if (output.open_ticker) {
    parts.push(`citations open for ${output.open_ticker}`)
  }

  if (output.error) {
    parts.push(`error: ${output.error}`)
  }

  return parts.join(' · ')
}

// Small pure helpers.

function parseJsonObject(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text)
    return isRecord(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function str(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

function strArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0)
}

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}
