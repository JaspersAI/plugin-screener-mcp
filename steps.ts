// A screen's plan as Research Core runs it: its steps, each a code op with its params or an agent with an
// instruction, kept as the JSON the BFF sent so a field the editor does not show goes back as it came.
// No React: tested directly under Node's test runner.

export type Step = Record<string, unknown>
export type Draft = Record<string, unknown>

/** The code ops a custom plan may use (the BFF's `ALLOWED_CUSTOM_CODE_OPS`). */
export const CODE_OPS = [
  'resolve_universe',
  'query_facts',
  'query_holdings',
  'query_ownership_stakes',
  'query_insiders',
  'query_events',
  'list_filings',
  'search_chunks',
  'compute',
  'collect',
  'document_sweep',
] as const

// A compiled step's id ends in the first 8 hex digits of its content hash.
const HASH_SUFFIX = /_[0-9a-f]{8}$/

interface RevisionPlan {
  grounded_spec: Record<string, unknown> | null
  draft_spec: Record<string, unknown> | null
  compiled_plan: Record<string, unknown> | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The draft a revision runs: its grounded draft (with the XBRL tags it resolved), else the draft it was asked for. */
export function draftOf(revision: Pick<RevisionPlan, 'grounded_spec' | 'draft_spec'> | null): Draft | null {
  if (!revision) return null
  const grounded = revision.grounded_spec
  if (grounded && isRecord(grounded.draft)) return grounded.draft
  return revision.draft_spec
}

export function stepId(step: Step): string {
  return typeof step.id === 'string' ? step.id : ''
}

/** The id without the hash the compiler gave it: `sem_top_1a2b3c4d` is `sem_top`. */
export function shortId(id: string): string {
  return id.replace(HASH_SUFFIX, '') || id
}

/** What the step is: its code op, or `agent`. */
export function stepOp(step: Step): string {
  if (step.type === 'agent') return 'agent'
  return typeof step.op === 'string' ? step.op : ''
}

/** A step known only by its id: one an earlier run finished whose definition this panel does not have. */
export function isReusedOnly(step: Step): boolean {
  return Object.keys(step).length === 1 && typeof step.id === 'string'
}

/** The steps a step reads: what it depends on, what it runs for each of, and whose companies it takes. */
export function stepRefs(step: Step): string[] {
  const refs: string[] = []
  if (Array.isArray(step.depends_on)) for (const dep of step.depends_on) if (typeof dep === 'string') refs.push(dep)
  if (typeof step.foreach === 'string' && step.foreach) refs.push(step.foreach.split('.')[0]!)
  const params = isRecord(step.params) ? step.params : null
  if (params && typeof params.issuer_ids_from === 'string') refs.push(params.issuer_ids_from)
  return [...new Set(refs)]
}

function compiledSteps(revision: RevisionPlan): Step[] {
  const steps = revision.compiled_plan?.steps
  return Array.isArray(steps) ? steps.filter(isRecord) : []
}

function customSteps(revision: RevisionPlan): Step[] {
  const draft = draftOf(revision)
  const custom = draft && isRecord(draft.custom_plan) ? draft.custom_plan.steps : null
  return Array.isArray(custom) ? custom.filter(isRecord) : []
}

/**
 * Every step a revision runs, in order. A custom plan is its own steps; a compiled plan is its compiled steps, after
 * the earlier steps they read. A step an earlier run finished is named only by its id, in either: its definition
 * comes from the revision that wrote it out, and a step none of `known` has stays as its id alone.
 */
export function planOf(revision: RevisionPlan | null, known: readonly RevisionPlan[] = []): Step[] {
  if (!revision) return []
  const byId = new Map<string, Step>()
  for (const other of known) {
    for (const step of [...customSteps(other), ...compiledSteps(other)]) {
      if (!isReusedOnly(step)) byId.set(stepId(step), step)
    }
  }
  const custom = customSteps(revision)
  if (custom.length > 0) return custom.map((step) => (isReusedOnly(step) ? (byId.get(stepId(step)) ?? step) : step))

  const steps = compiledSteps(revision)
  const have = new Set(steps.map(stepId))
  const earlier: Step[] = []
  const take = (id: string): void => {
    if (have.has(id)) return
    have.add(id)
    const found = byId.get(id)
    if (found) for (const ref of stepRefs(found)) take(ref)
    earlier.push(found ?? { id })
  }
  for (const step of steps) for (const ref of stepRefs(step)) take(ref)
  return [...earlier, ...steps]
}

/**
 * What the panel calls each step: "step N", by its place in the plan, keyed by its id and its short id (the SQL of a
 * custom plan names steps by short id). Ids stay what they are, since a run reuses a step by its id.
 */
export function stepNames(steps: readonly Step[]): Map<string, string> {
  const names = new Map<string, string>()
  steps.forEach((step, i) => {
    const id = stepId(step)
    if (!id) return
    names.set(id, `step ${i + 1}`)
    if (!names.has(shortId(id))) names.set(shortId(id), `step ${i + 1}`)
  })
  return names
}

/** A step's name from `names`, else its short id. */
export function nameOf(names: ReadonlyMap<string, string>, id: string): string {
  return names.get(id) ?? names.get(shortId(id)) ?? shortId(id)
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    )
  }
  return value
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
}

export function sameSteps(a: readonly Step[], b: readonly Step[]): boolean {
  return same(a, b)
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * The plan to send for `edited`, or null when it is `saved` as it was. A step not edited, and reading nothing edited,
 * keeps the id it ran with, so the run reuses it. An edited step, and every step after it that reads it, runs again:
 * one with a compiled id is renamed to its short id, and each mention of it in the steps that run again (their
 * dependencies, `foreach`, `issuer_ids_from`, SQL) follows the new name.
 */
export function planForRun(saved: readonly Step[], edited: readonly Step[]): Step[] | null {
  if (sameSteps(saved, edited)) return null
  const savedById = new Map(saved.map((step) => [stepId(step), step]))
  const rerun = new Set<string>()
  for (const step of edited) {
    const before = savedById.get(stepId(step))
    if (!before || !same(before, step)) rerun.add(stepId(step))
  }
  for (let grew = true; grew;) {
    grew = false
    for (const step of edited) {
      if (rerun.has(stepId(step))) continue
      if (stepRefs(step).some((ref) => rerun.has(ref))) {
        rerun.add(stepId(step))
        grew = true
      }
    }
  }

  const taken = new Set(edited.map(stepId))
  const renames = new Map<string, string>()
  for (const id of rerun) {
    if (!HASH_SUFFIX.test(id)) continue
    const base = shortId(id)
    let next = base
    for (let n = 2; taken.has(next); n += 1) next = `${base}_${n}`
    taken.add(next)
    renames.set(id, next)
  }

  return edited.map((step) => {
    if (!rerun.has(stepId(step))) return step
    let json = JSON.stringify(step)
    for (const [from, to] of renames) json = json.replace(new RegExp(`\\b${escapeRegExp(from)}\\b`, 'g'), to)
    return JSON.parse(json) as Step
  })
}

/** `draft` running `steps` as its custom plan. */
export function draftForRun(draft: Draft, steps: Step[]): Draft {
  const custom = isRecord(draft.custom_plan) ? draft.custom_plan : {}
  const title = typeof draft.title === 'string' && draft.title.trim() ? draft.title : 'Edited plan'
  return {
    ...draft,
    custom_plan: {
      ...custom,
      summary: typeof custom.summary === 'string' && custom.summary.trim() ? custom.summary : title,
      steps,
    },
  }
}

/** A new step at the end of `steps`, reading the last one: a code op with no params yet, or an agent for each row. */
export function newStep(op: string, steps: readonly Step[]): Step {
  const taken = new Set(steps.map(stepId))
  let n = steps.length + 1
  while (taken.has(`step${n}`)) n += 1
  const id = `step${n}`
  const last = steps.length > 0 ? stepId(steps[steps.length - 1]!) : null
  const deps = last ? [last] : []
  if (op === 'agent') {
    return {
      id,
      type: 'agent',
      ...(last ? { foreach: last } : {}),
      depends_on: deps,
      instruction: '',
      output_schema: { answer: 'string' },
    }
  }
  return { id, type: 'code', op, params: {}, depends_on: deps }
}

/** `steps` with the one at `index` moved by `by` places, kept inside the list. */
export function moveStep(steps: readonly Step[], index: number, by: number): Step[] {
  const to = index + by
  if (to < 0 || to >= steps.length) return [...steps]
  const next = [...steps]
  const [moved] = next.splice(index, 1)
  next.splice(to, 0, moved!)
  return next
}

/**
 * The plan for the assistant, whole: every step as JSON, as Research Core runs it, so it can name the step and the
 * field a change is about.
 */
export function planPublishText(revisionId: string | null, steps: readonly Step[]): string | null {
  if (steps.length === 0) return null
  return [
    `Screener plan${revisionId ? ` (revision ${revisionId})` : ''}: the steps Research Core runs, in order, as JSON.`,
    'The panel calls them step 1, step 2, … in this order. A step named only by its id ran in an earlier run and is reused as it ran.',
    '',
    JSON.stringify(steps, null, 2),
  ].join('\n')
}

const OP_WHAT: Record<string, string> = {
  resolve_universe: 'Picks the companies to start from',
  query_facts: 'Reads figures from their filings (XBRL)',
  query_holdings: 'Reads institutional holdings (13F)',
  query_ownership_stakes: 'Reads 13D/13G ownership stakes',
  query_insiders: 'Reads insider filings (Forms 3, 4, 5)',
  query_events: 'Finds filing events',
  list_filings: 'Lists their filings',
  search_chunks: 'Searches the text of filings and calls',
  compute: 'Filters and ranks the companies',
  collect: 'Collects the answers into columns',
  document_sweep: 'Reads documents across the companies',
  agent: 'An agent reads each company and answers',
}

// Params a step's summary does not list: how steps connect, and what its detail already shows.
const HIDDEN_PARAMS = new Set(['issuer_ids_from', 'sql', 'key_columns', 'query'])

export function compactNumber(value: number): string {
  const abs = Math.abs(value)
  for (const [size, suffix] of [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
  ] as const) {
    if (abs >= size) return `${Number((value / size).toFixed(1))}${suffix}`
  }
  return value.toLocaleString('en-US')
}

function factText(value: unknown): string {
  if (typeof value === 'number') return compactNumber(value)
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value
      .map((item) => (isRecord(item) && typeof item.alias === 'string' ? item.alias : factText(item)))
      .join(', ')
  }
  const json = JSON.stringify(value)
  return json.length > 60 ? `${json.slice(0, 59)}…` : json
}

/** A step as a person reads it: what it does, the words it works from (a search, a question, SQL), and its settings. */
export interface StepSummary {
  what: string
  /** A search's query, an agent's question, or a compute step's SQL. */
  detail: string | null
  /** The detail is SQL, shown as code. */
  detailIsCode: boolean
  facts: [name: string, value: string][]
}

/** The fields an agent step answers: its schema's properties, or the keys of a shorthand `{field: type}` schema. */
function answerFields(schema: unknown): string[] {
  if (!isRecord(schema)) return []
  return Object.keys(isRecord(schema.properties) ? schema.properties : schema)
}

export function stepSummary(step: Step): StepSummary {
  const op = stepOp(step)
  const what = OP_WHAT[op] ?? (op || 'Reused from the earlier run')
  const params = isRecord(step.params) ? step.params : {}
  if (op === 'agent') {
    const facts: [string, string][] = []
    const fields = answerFields(step.output_schema)
    if (fields.length > 0) facts.push(['answers', fields.join(', ')])
    const agent = isRecord(step.agent) ? step.agent : {}
    if (typeof agent.model === 'string') facts.push(['model', agent.model])
    facts.push(['verified', agent.verify === false ? 'no' : 'yes'])
    return { what, detail: typeof step.instruction === 'string' ? step.instruction : null, detailIsCode: false, facts }
  }
  const facts = Object.entries(params)
    .filter(([key]) => !HIDDEN_PARAMS.has(key))
    .map(([key, value]): [string, string] => [key, factText(value)])
  if (typeof params.query === 'string' && params.query) {
    return { what, detail: `“${params.query}”`, detailIsCode: false, facts }
  }
  if (typeof params.sql === 'string') return { what, detail: params.sql, detailIsCode: true, facts }
  return { what, detail: null, detailIsCode: false, facts }
}

/** `step` with one of its params set. */
export function withParam(step: Step, key: string, value: unknown): Step {
  const params = isRecord(step.params) ? step.params : {}
  return { ...step, params: { ...params, [key]: value } }
}
