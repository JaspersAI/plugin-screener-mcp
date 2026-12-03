// Pure domain types, MCP payload parsers, financial formatting, locator extraction, step labels,
// and orchestrator output fitting for the Research Core Screener BFF plugin.
// No React and no SDK imports: tested directly under Node's test runner.

export type RunStatus = 'submitting' | 'queued' | 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled'

export type StepStatus = 'pending' | 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled'

export interface TurnRecord {
  turn_id: string
  session_id: string
  role: string
  status: string
  message: string
  user_message: string | null
  activated_skills: string[]
  created_revision_id: string | null
  screen_run_id: string | null
  error: string | null
  created_at: string | null
  finished_at: string | null
}

export interface PlanStepInfo {
  step_id: string
  type: string
  op: string | null
  /** What the step does, as a person reads it. */
  label: string
  /** What it was asked, in its own words: an agent's question, a search's query. */
  description: string | null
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
  started_at: string | null
  finished_at: string | null
}

export interface RevisionRecord {
  revision_id: string
  session_id: string
  version: number
  parent_revision_id: string | null
  lifecycle_status: string
  draft_spec: Record<string, unknown> | null
  grounded_spec: Record<string, unknown> | null
  /** The Research Core plan the revision runs: its `steps` leave out the steps reused from the parent run. */
  compiled_plan: Record<string, unknown> | null
  /** Steps reused from the parent run, as `screen_edit` reports them; a stored revision does not carry them. */
  reused_step_ids: string[]
  created_at: string | null
  updated_at: string | null
}

export interface RunRecord {
  screen_run_id: string
  session_id: string
  revision_id: string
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
  screen_run_id: string | null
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
}

export interface StepDetailPayload {
  run_id: string | null
  step_id: string | null
  row_count: number
  rows: RowData[]
  /** What the step was asked to do, as a person reads it: a search's query, an agent's question. */
  description: string | null
  /** The companies an agent step reads, those being read first, then the latest finished. */
  instances: StepInstance[]
}

/** One company an agent step reads, as the run reports it. */
export interface StepInstance {
  key: string
  company: string
  status: string
  /** The agent's note on its answer, or why the read failed. */
  note: string | null
  cost_usd: number
  tool_calls: number
  last_tool: string | null
  started_at: string | null
  finished_at: string | null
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
  planShown: boolean
}

export interface OutputStep {
  id: string
  /** The step's code op, or `agent`. */
  op: string | null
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
  run_status: RunStatus | null
  matched_count: number | null
  tickers: string[]
  columns: string[]
  /** The plan's steps in order, each with its live status as the run reports it. */
  steps: OutputStep[]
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
    screen_run_id: str(meta.screen_run_id),
    error: str(meta.error),
    created_at: str(raw.created_at),
    finished_at: str(raw.finished_at),
  }
}

export function parseRevisionRecord(raw: unknown): RevisionRecord | null {
  if (!isRecord(raw)) return null
  const revisionId = str(raw.revision_id)
  if (!revisionId) return null
  return {
    revision_id: revisionId,
    session_id: str(raw.session_id) ?? '',
    version: Math.max(1, Math.round(num(raw.version) ?? 1)),
    parent_revision_id: str(raw.parent_revision_id),
    lifecycle_status: str(raw.lifecycle_status) ?? 'grounded',
    draft_spec: isRecord(raw.draft_spec) ? raw.draft_spec : null,
    grounded_spec: isRecord(raw.grounded_spec) ? raw.grounded_spec : null,
    compiled_plan: isRecord(raw.compiled_plan) ? raw.compiled_plan : null,
    reused_step_ids: strArray(raw.reused_step_ids),
    created_at: str(raw.created_at),
    updated_at: str(raw.updated_at),
  }
}

export function parseRunRecord(raw: unknown): RunRecord | null {
  if (!isRecord(raw)) return null
  const screenRunId = str(raw.screen_run_id)
  if (!screenRunId) return null
  const rawStatus = str(raw.status)?.toLowerCase() ?? 'queued'
  const normalized = rawStatus === 'completed' ? 'succeeded' : rawStatus
  const status: RunStatus = RUN_STATUSES.has(normalized) ? (normalized as RunStatus) : 'running'
  return {
    screen_run_id: screenRunId,
    session_id: str(raw.session_id) ?? '',
    revision_id: str(raw.revision_id) ?? '',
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
  /** When it was recorded, as an ISO time. */
  at?: string | null
}

export function parseSessionEvents(raw: Record<string, unknown>): SessionEvent[] {
  const events: SessionEvent[] = []
  for (const item of Array.isArray(raw.events) ? raw.events : []) {
    if (!isRecord(item)) continue
    const seq = num(item.seq)
    const kind = str(item.event_kind)
    if (seq === null || !kind) continue
    events.push({ seq, kind, payload: isRecord(item.payload) ? item.payload : {}, at: str(item.created_at) })
  }
  return events.sort((a, b) => a.seq - b.seq)
}

/**
 * A line of what the Guide did. `thinking` marks a model round begun, worth showing only while it is the latest;
 * `reply` is what the Guide said when it was done.
 */
export interface GuideStep {
  seq: number
  kind: 'thinking' | 'thought' | 'step' | 'error' | 'reply'
  text: string
  /** When it happened, as an ISO time. */
  at: string | null
}

const GUIDE_TOOL_LINES: Record<string, (args: Record<string, unknown>) => string | null> = {
  list_guide_skills: () => 'Reading the guide skills',
  load_guide_skill: () => null, // skill_activated says it, with the skill
  plan_and_run: () => 'Planning the screen',
}

/**
 * What one session event says the Guide did, as a person reads it; null for an event that adds nothing to read.
 * The run it starts is not among them: its steps say what they do themselves.
 */
export function guideStep(event: SessionEvent): GuideStep | null {
  const { seq, kind, payload } = event
  const line = (stepKind: GuideStep['kind'], text: string | null): GuideStep | null =>
    text ? { seq, kind: stepKind, text, at: event.at ?? null } : null
  switch (kind) {
    case 'guide_thinking':
      return line('thinking', 'Thinking')
    case 'guide_thought':
      return line('thought', str(payload.text))
    case 'plan_note':
      return line('step', str(payload.text))
    case 'skill_activated':
      return line('step', str(payload.skill_id) ? `Using the ${str(payload.skill_id)} skill` : null)
    case 'tool_called': {
      const tool = str(payload.tool) ?? ''
      const describe = GUIDE_TOOL_LINES[tool]
      return line('step', describe ? describe(isRecord(payload.args) ? payload.args : {}) : tool || null)
    }
    case 'guide_tool_error':
      return line('error', `${str(payload.tool) ?? 'A tool'} failed: ${str(payload.error) ?? 'unknown error'}`)
    case 'assistant_delta':
      return line('reply', str(payload.text))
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
  /** The run the turn started, and its revision: the panel shows it at once, while the turn goes on. */
  run: { screenRunId: string; revisionId: string | null } | null
  ended: 'completed' | 'failed' | null
  error: string | null
}

/** `cursor` is a seq known to be before the turn began: its events are all read after it. */
export function newTurnFollow(turnId: string, cursor = 0): TurnFollow {
  return { turnId, cursor, started: false, steps: [], run: null, ended: null, error: null }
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
        error:
          event.kind === 'turn_failed' ? (str(event.payload.error) ?? 'The Guide stopped before it finished.') : null,
      }
      continue
    }
    if (!next.started) {
      if (ofThisTurn && event.kind === 'turn_started') next = { ...next, started: true }
      continue
    }
    const screenRunId = event.kind === 'run_started' ? str(event.payload.screen_run_id) : null
    if (screenRunId) next = { ...next, run: { screenRunId, revisionId: str(event.payload.revision_id) } }
    const step = guideStep(event)
    if (step) next = { ...next, steps: [...next.steps, step] }
  }
  return next
}

const RUN_LIFECYCLE_EVENTS: ReadonlySet<string> = new Set([
  'run_started',
  'run_completed',
  'run_failed',
  'run_partial',
  'run_cancelled',
])

/** Whether `kind` starts or ends a run, so the session snapshot (its runs, its revisions' statuses) is read again. */
export function isRunLifecycleEvent(kind: string): boolean {
  return RUN_LIFECYCLE_EVENTS.has(kind)
}

/** Whether any of `events` says something new of run `screenRunId`: a Core event of it, or its start or end. */
export function eventsTouchRun(events: readonly SessionEvent[], screenRunId: string | null): boolean {
  if (!screenRunId) return false
  return events.some(
    (event) =>
      (event.kind.startsWith('core_') || isRunLifecycleEvent(event.kind)) &&
      event.payload.screen_run_id === screenRunId,
  )
}

/** The latest step worth naming, for the orchestrator: a reasoning summary or an action, not a bare "Thinking". */
export function latestGuideLine(steps: readonly GuideStep[]): string {
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].kind !== 'thinking' && steps[i].kind !== 'reply') return steps[i].text
  }
  return steps.length > 0 ? 'Thinking' : 'Starting'
}

export function parseGuideResponse(raw: Record<string, unknown>): GuideResponse {
  return {
    session_id: str(raw.session_id),
    reply: typeof raw.reply === 'string' ? raw.reply : '',
    activated_skills: strArray(raw.activated_skills),
    created_revision_id: str(raw.created_revision_id),
    screen_run_id: str(raw.screen_run_id),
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
    const label = stepLabel({ step_id: stepId, op, type })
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
      label,
      description: describeStep(stepObj),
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
      started_at: str(progressObj.started_at),
      finished_at: str(progressObj.finished_at),
    })
  }
  return steps
}

function plannedStep(
  stepId: string,
  type: string,
  op: string | null,
  label: string,
  description: string | null = null,
): PlanStepInfo {
  return {
    step_id: stepId,
    type,
    op,
    label,
    description,
    status: 'pending',
    total: 0,
    succeeded: 0,
    failed: 0,
    running: 0,
    pending: 0,
    cancelled: 0,
    row_count: null,
    cost_usd: 0,
    reused: false,
    started_at: null,
    finished_at: null,
  }
}

/**
 * A revision's plan as the steps it runs, in plan order, each `pending` until the run reports it. The steps reused
 * from the parent run (the revision's `reused_step_ids`) come first, done: the plan leaves them out.
 */
export function planSteps(revision: Pick<RevisionRecord, 'compiled_plan' | 'reused_step_ids'> | null): PlanStepInfo[] {
  const rawSteps =
    revision?.compiled_plan && Array.isArray(revision.compiled_plan.steps) ? revision.compiled_plan.steps : []
  const planned: PlanStepInfo[] = []
  for (const item of rawSteps) {
    if (!isRecord(item)) continue
    const stepId = str(item.id)
    if (!stepId) continue
    const op = str(item.op)
    const label = stepLabel({ step_id: stepId, op, type: str(item.type) })
    planned.push(plannedStep(stepId, str(item.type) ?? 'code', op, label, describeStep(item)))
  }
  const inPlan = new Set(planned.map((step) => step.step_id))
  const reused = [...new Set(revision?.reused_step_ids ?? [])]
    .filter((stepId) => !inPlan.has(stepId))
    .map((stepId): PlanStepInfo => ({
      ...plannedStep(stepId, 'code', null, stepLabel(stepId)),
      status: 'succeeded',
      reused: true,
    }))
  return [...reused, ...planned]
}

/**
 * The plan's steps with the run's progress laid over them by step id (status, counts, rows, cost); a step the run
 * reports that the plan does not hold is added after them. A reused step stays done unless the run says more.
 */
export function mergeStepProgress(plan: readonly PlanStepInfo[], progress: readonly PlanStepInfo[]): PlanStepInfo[] {
  const reported = new Map(progress.map((step) => [step.step_id, step]))
  const merged = plan.map((step) => {
    const report = reported.get(step.step_id)
    if (!report || (step.reused && report.status === 'pending')) return step
    return {
      ...report,
      label: step.label,
      description: report.description ?? step.description,
      reused: step.reused || report.reused,
    }
  })
  const inPlan = new Set(plan.map((step) => step.step_id))
  return [...merged, ...progress.filter((step) => !inPlan.has(step.step_id))]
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
  if (counts.total > 0 && counts.succeeded === counts.total && counts.failed === 0 && counts.cancelled === 0)
    return 'succeeded'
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

export function parseRunStatusPayload(raw: Record<string, unknown>): RunStatusPayload {
  const revision = parseRevisionRecord(raw.revision)
  const run = parseRunRecord(raw.run)
  const rows = Array.isArray(raw.rows) ? raw.rows.filter(isRecord) : []
  const citations = Array.isArray(raw.citations) ? raw.citations.filter(isRecord) : []
  return {
    screen_run_id: str(raw.screen_run_id) ?? run?.screen_run_id ?? null,
    run,
    revision,
    steps: parsePlanSteps(raw.steps, strArray(raw.reused_step_ids)),
    rows,
    citations,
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
  const step = isRecord(raw.step) ? raw.step : {}
  const toolsByKey = new Map<string, { count: number; last: string | null; at: string }>()
  for (const call of Array.isArray(raw.tool_calls) ? raw.tool_calls.filter(isRecord) : []) {
    const key = str(call.item_key)
    if (!key) continue
    const seen = toolsByKey.get(key) ?? { count: 0, last: null, at: '' }
    const at = str(call.created_at) ?? ''
    toolsByKey.set(key, {
      count: seen.count + 1,
      last: at >= seen.at ? str(call.tool_name) : seen.last,
      at: at >= seen.at ? at : seen.at,
    })
  }
  const instances: StepInstance[] = []
  for (const item of Array.isArray(raw.instances) ? raw.instances.filter(isRecord) : []) {
    const key = str(item.instance_key)
    // A code step runs as one instance, `_`: it has no companies of its own.
    if (!key || key === '_') continue
    const output = isRecord(item.output_json) ? item.output_json : {}
    const tools = toolsByKey.get(key)
    instances.push({
      key,
      company: str(item.company) ?? str(output.ticker) ?? str(output.legal_name) ?? key,
      status: str(item.status) ?? 'pending',
      note: str(item.error) ?? str(output._notes),
      cost_usd: Math.max(0, num(item.cost_usd) ?? 0),
      tool_calls: tools?.count ?? 0,
      last_tool: tools?.last ?? null,
      started_at: str(item.started_at),
      finished_at: str(item.finished_at),
    })
  }
  const order = (i: StepInstance): number => (i.status === 'running' ? 0 : i.finished_at ? 1 : 2)
  instances.sort(
    (a, b) =>
      order(a) - order(b) || (b.finished_at ?? b.started_at ?? '').localeCompare(a.finished_at ?? a.started_at ?? ''),
  )
  return {
    run_id: str(raw.run_id),
    step_id: str(raw.step_id),
    row_count: Math.max(rows.length, Math.round(num(raw.row_count) ?? rows.length)),
    rows,
    description: describeStep(step),
    instances,
  }
}

const PASSAGES_PREAMBLE = 'Start from the pre-retrieved passages in your input row. '

/** What a step was asked to do, in its own words: an agent's question, a search's query. */
export function describeStep(step: Record<string, unknown>): string | null {
  const instruction = str(step.instruction)
  if (instruction) {
    return instruction
      .replace(PASSAGES_PREAMBLE, '')
      .replace(/\s*Read further only to confirm and cite\.$/, '')
      .trim()
  }
  const params = isRecord(step.params) ? step.params : {}
  const query = str(params.query)
  if (str(step.op) === 'search_chunks' && query) {
    const forms = strArray(params.form_types)
    const since = str(params.since)
    return `Searching ${forms.length ? forms.join(', ') : 'all'} filings${since ? ` since ${since}` : ''} for “${query}”`
  }
  return null
}

/** How long from `from` to `to` (or `now`): `45s`, `2:31`, `1:02:03`. */
export function formatElapsed(from: string | null, to: string | null, now: number): string | null {
  const start = from ? Date.parse(from) : NaN
  if (Number.isNaN(start)) return null
  const end = to ? Date.parse(to) : now
  const total = Math.max(0, Math.floor(((Number.isNaN(end) ? now : end) - start) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  if (m > 0) return `${m}:${String(sec).padStart(2, '0')}`
  return `${sec}s`
}

/** One thing a run's agent (or a step working through items) reported as it worked, from Core's `agent_activity`. */
export interface CoreActivity {
  seq: number
  at: string | null
  step_id: string
  /** Who did it: the company (its ticker) a step instance reads, or '' for a step working on its own. */
  who: string
  /** What the step instance is working on within itself (a filing), when it reads several at once. */
  item: string
  kind: string
  /** The line a person reads; null for what is not read (token usage, progress). */
  text: string | null
  /** For `progress`: how far a step working through items has come. */
  work: { phase: string; done: number; total: number } | null
  /** For `done`: how the instance ended. */
  status: string | null
}

const THOUGHT_HEADING = /\*\*(.+?)\*\*/
const LINE_MAX = 110

/** A reasoning summary as one short line: its bold heading, else its first sentence. */
export function shortLine(text: string): string {
  const cleaned = text.trim()
  const heading = THOUGHT_HEADING.exec(cleaned)
  let line = (heading ? heading[1]! : cleaned.split(/(?<=[.!?])\s|\n/, 1)[0]!).trim().replace(/\.$/, '')
  if (line.length > LINE_MAX) line = `${line.slice(0, LINE_MAX - 1).trimEnd()}…`
  return line
}

function quoted(value: unknown): string {
  const text = str(value)
  return text ? ` “${text.length > 60 ? `${text.slice(0, 59)}…` : text}”` : ''
}

const TOOL_SENTENCES: Record<string, (args: Record<string, unknown>) => string> = {
  search_chunks: (a) => `Searching filings for${quoted(a.query)}`,
  list_filings: () => 'Listing its filings',
  list_sections: () => "Listing a filing's sections",
  get_section: (a) =>
    `Reading ${str(a.section) ?? str(a.section_id) ?? 'a section'}${str(a.accession_no) ? ` of ${str(a.accession_no)}` : ''}`,
  search_concepts: (a) => `Looking up${quoted(a.query)} in the XBRL facts`,
  get_statement_tree: () => 'Reading its financial statements',
  get_facts: () => 'Reading reported figures',
  list_transcripts: () => 'Listing its earnings calls',
  get_transcript: () => 'Reading an earnings call',
  get_call_materials: () => 'Reading earnings call slides',
  get_holdings: () => 'Reading 13F holdings',
  get_ownership_stakes: () => 'Reading 13D/G stakes',
  get_insider_transactions: () => 'Reading insider trades',
  calculate: () => 'Calculating',
}

/** What an `agent_activity` payload says, as a short sentence; null for what a person does not read. */
export function activitySentence(a: Record<string, unknown>): string | null {
  switch (str(a.kind)) {
    case 'thinking':
      return 'Thinking'
    case 'thought':
      return str(a.text) ? shortLine(str(a.text)!) : null
    case 'tool': {
      const tool = str(a.tool) ?? 'a tool'
      const describe = TOOL_SENTENCES[tool]
      return describe ? describe(isRecord(a.args) ? a.args : {}) : `Calling ${tool}`
    }
    case 'tool_error':
      return `${str(a.tool) ?? 'A tool'} failed: ${shortLine(str(a.error) ?? 'unknown error')}`
    case 'stage':
      return str(a.text) ? shortLine(str(a.text)!) : null
    case 'done': {
      const status = str(a.status) ?? 'done'
      const verification = str(a.verification)
      return verification ? `Finished: ${status}, ${verification}` : `Finished: ${status}`
    }
    default:
      return null
  }
}

/** A session event's Core activity for run `screenRunId`, or null when it is not one. */
export function coreActivity(event: SessionEvent, screenRunId: string | null): CoreActivity | null {
  if (event.kind !== 'core_agent_activity' || !screenRunId || event.payload.screen_run_id !== screenRunId) return null
  const data = isRecord(event.payload.data) ? event.payload.data : {}
  const a = isRecord(data.payload) ? data.payload : {}
  const stepId = str(a.step_id)
  if (!stepId) return null
  const instance = str(a.instance_key)
  const done = num(a.done)
  const total = num(a.total)
  return {
    seq: event.seq,
    at: str(data.created_at) ?? event.at ?? null,
    step_id: stepId,
    who: str(a.ticker) ?? (instance && instance !== '_' ? instance : ''),
    item: str(a.item) ?? '',
    kind: str(a.kind) ?? '',
    text: activitySentence(a),
    work:
      str(a.kind) === 'progress' && done !== null && total !== null
        ? { phase: str(a.phase) ?? 'working', done, total }
        : null,
    status: str(a.status),
  }
}

/** What a run's activity shows: the latest lines, what each worker is on now, and how far each step has come. */
/** One worker of a run: a step reading one company (or working on its own), and every line it reported. */
export interface RunWorker {
  key: string
  step_id: string
  /** The company's ticker, or '' for a step working on its own. */
  who: string
  /** Every line it reported, in order. */
  lines: CoreActivity[]
  /** Its `done` line, once it has finished. */
  done: CoreActivity | null
}

export interface RunActivity {
  runId: string | null
  /** Each worker by step and company, in the order they first reported. */
  workers: Record<string, RunWorker>
  work: Record<string, { phase: string; done: number; total: number }>
}

export function emptyRunActivity(runId: string | null): RunActivity {
  return { runId, workers: {}, work: {} }
}

/** `activity` with `items` (in order) added, each line to its worker's own stream. */
export function foldRunActivity(activity: RunActivity, items: readonly CoreActivity[]): RunActivity {
  if (items.length === 0) return activity
  const workers = { ...activity.workers }
  const work = { ...activity.work }
  for (const a of items) {
    if (a.work) {
      work[a.step_id] = a.work
      continue
    }
    if (a.text === null) continue
    const key = `${a.step_id}|${a.who}`
    const before = workers[key] ?? { key, step_id: a.step_id, who: a.who, lines: [], done: null }
    workers[key] = { ...before, lines: [...before.lines, a], done: a.kind === 'done' ? a : before.done }
  }
  return { ...activity, workers, work }
}

/** A worker's stream as it reads: "Thinking" only as its latest line, where it says what it is doing now. */
export function streamLines(lines: readonly CoreActivity[]): CoreActivity[] {
  return lines.filter((a, i) => a.kind !== 'thinking' || i === lines.length - 1)
}

/** What a worker is doing now: its latest action, not its thinking between actions. */
export function workerDoing(worker: RunWorker): string {
  for (let i = worker.lines.length - 1; i >= 0; i -= 1) {
    const a = worker.lines[i]!
    if (a.kind !== 'thinking' && a.kind !== 'done' && a.text) return a.text
  }
  return 'Thinking'
}

/** How a worker ended, from its `done` line: "found, verified". */
export function workerResult(worker: RunWorker): string | null {
  return worker.done?.text ? worker.done.text.replace(/^Finished: /, '') : null
}

/** How far a step has come, as the shares of its bar: done, under way (running or queued), and failed. */
export function stepBar(
  step: PlanStepInfo,
  work: { done: number; total: number } | null,
): { done: number; active: number; failed: number } {
  if (work && work.total > 0 && step.status === 'running') {
    const done = Math.min(1, work.done / work.total)
    return { done, active: 1 - done, failed: 0 }
  }
  const total = Math.max(1, step.total)
  if (step.status === 'succeeded') return { done: 1, active: 0, failed: 0 }
  return {
    done: step.succeeded / total,
    active: step.status === 'running' ? (step.running + step.pending) / total || 1 - step.succeeded / total : 0,
    failed: step.failed / total,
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
const NON_USD_SUFFIX_RE =
  /(?:_pct|_ratio|_margin|_growth|_cagr|_count|_holders|_buyers|_txns|_shares|_multiple|_yield|_date|_days|_years)$/i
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
  if (
    PCT_POINT_COL_RE.test(col) ||
    USD_COL_RE.test(col) ||
    MARGIN_OR_GROWTH_RE.test(col) ||
    RATIO_OR_MULTIPLE_RE.test(col)
  ) {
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

// Step ids end in the first 8 hex digits of the step's content hash; a planner-named step keeps its name before it.
const STEP_HASH_SUFFIX_RE = /_[0-9a-f]{8}$/

/** A step as Research Core runs it: its name (step 3, or its id without the hash), and its op (`agent` for an agent step). */
export function stepLabel(
  step: { step_id: string; op?: string | null; type?: string | null } | string,
  /** What the panel calls the step (step 3), when it knows the plan; else its id without the hash. */
  called?: string,
): string {
  const stepId = typeof step === 'string' ? step : step.step_id
  const name = called ?? (stepId.replace(STEP_HASH_SUFFIX_RE, '') || stepId)
  const op = typeof step === 'string' ? null : (step.op ?? (step.type === 'agent' ? 'agent' : null))
  return op && op !== name ? `${name} · ${op}` : name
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
    const metaParts = [citation.form_type, citation.filed_date, citation.title].filter((part): part is string =>
      Boolean(part && part.trim()),
    )
    const heading = col
      ? `${columnLabel(col)} — ${metaParts.join(' · ') || citation.locator}`
      : metaParts.join(' · ') || citation.locator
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

  while (
    fitted.diff &&
    (fitted.diff.added_tickers.length > 0 || fitted.diff.removed_tickers.length > 0) &&
    byteLength(JSON.stringify(fitted)) > OUTPUT_MAX_BYTES
  ) {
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
  } else if (output.run_status) {
    parts.push(`run ${output.run_status}`)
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

  if (output.steps && output.steps.length > 0) {
    const done = output.steps.filter((step) => step.status === 'succeeded').length
    parts.push(`${done}/${output.steps.length} steps done`)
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
  return value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter((item) => item.length > 0)
}

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}
