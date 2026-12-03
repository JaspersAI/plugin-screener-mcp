// A screen's plan as the editor changes it: the revision's draft spec, kept as the JSON the BFF sent, so every field
// the editor does not show goes back to it as it came. No React: tested directly under Node's test runner.

export type Draft = Record<string, unknown>
type Path = readonly (string | number)[]

export const COMPARISON_OPS = ['gt', 'gte', 'lt', 'lte', 'eq', 'between'] as const
export const OP_LABEL: Record<string, string> = { gt: '>', gte: '≥', lt: '<', lte: '≤', eq: '=', between: 'between' }
export const INDEX_CODES = ['SP500', 'SP400', 'SP600', 'R1000', 'R2000', 'NDX', 'DOW'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The plan a revision runs: its grounded draft (with the XBRL tags it resolved), else the draft it was asked for. */
export function draftOf(revision: { grounded_spec: Record<string, unknown> | null; draft_spec: Record<string, unknown> | null } | null): Draft | null {
  if (!revision) return null
  const grounded = revision.grounded_spec
  if (grounded && isRecord(grounded.draft)) return grounded.draft
  return revision.draft_spec
}

/** The value at `path`, or undefined. */
export function getAt(draft: Draft, path: Path): unknown {
  let cur: unknown = draft
  for (const key of path) {
    if (Array.isArray(cur) && typeof key === 'number') cur = cur[key]
    else if (isRecord(cur) && typeof key === 'string') cur = cur[key]
    else return undefined
  }
  return cur
}

/**
 * `draft` with the value at `path` set, each object or list on the way copied. Setting undefined or '' removes an
 * object's key, so a cleared field is left out rather than sent empty.
 */
export function setAt(draft: Draft, path: Path, value: unknown): Draft {
  const put = (node: unknown, i: number): unknown => {
    const key = path[i]!
    const last = i === path.length - 1
    if (typeof key === 'number') {
      const list = Array.isArray(node) ? [...node] : []
      list[key] = last ? value : put(list[key], i + 1)
      return list
    }
    const obj: Record<string, unknown> = isRecord(node) ? { ...node } : {}
    const next = last ? value : put(obj[key], i + 1)
    if (next === undefined || next === '') delete obj[key]
    else obj[key] = next
    return obj
  }
  return put(draft, 0) as Draft
}

/** `draft` without the `index`th entry of its list at `key`. */
export function removeAt(draft: Draft, key: string, index: number): Draft {
  const list = Array.isArray(draft[key]) ? (draft[key] as unknown[]) : []
  return { ...draft, [key]: list.filter((_, i) => i !== index) }
}

/** An id made of `text`'s words, as the BFF's aliases and column ids are written, unused among `taken`. */
export function slugFor(text: string, taken: readonly string[]): string {
  const base =
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'field'
  let slug = base
  for (let n = 2; taken.includes(slug); n++) slug = `${base}_${n}`
  return slug
}

function listOf(draft: Draft, key: string): Record<string, unknown>[] {
  return Array.isArray(draft[key]) ? (draft[key] as unknown[]).filter(isRecord) : []
}

/** `draft` with a filter on a reported figure: its XBRL tags are found when the plan is checked. */
export function addFactFilter(draft: Draft, metric: string, op: string, value: number, upper: number | null): Draft {
  const filters = listOf(draft, 'quant_filters')
  const aliases = [...filters, ...listOf(draft, 'extra_fact_columns')].map((f) => String(f.alias ?? ''))
  const filter: Record<string, unknown> = {
    kind: 'xbrl_fact',
    alias: slugFor(metric, aliases),
    concept_query: metric.trim(),
    op,
    value,
  }
  if (op === 'between' && upper !== null) filter.upper_value = upper
  return { ...draft, quant_filters: [...filters, filter] }
}

/** `draft` with a question read from each company's filings, answered in a column of its own. */
export function addQuestion(draft: Draft, label: string, question: string): Draft {
  const columns = listOf(draft, 'qual_columns')
  const column = {
    column_id: slugFor(label, columns.map((c) => String(c.column_id ?? ''))),
    label: label.trim(),
    question: question.trim(),
  }
  return { ...draft, qual_columns: [...columns, column] }
}

const AMOUNT_SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }

/** A number as a person types it: commas, and a k, M, B, or T suffix. Null for anything else. */
export function parseAmount(text: string): number | null {
  const match = /^\s*(-?[\d,]*\.?\d+)\s*([kmbt])?\s*$/i.exec(text)
  if (!match) return null
  const base = Number(match[1]!.replace(/,/g, ''))
  if (!Number.isFinite(base)) return null
  return base * (match[2] ? AMOUNT_SUFFIX[match[2].toLowerCase()]! : 1)
}

/** A number as `parseAmount` reads it back: 500000000 is "500M". */
export function amountText(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ''
  const abs = Math.abs(value)
  for (const [suffix, size] of [
    ['T', 1e12],
    ['B', 1e9],
    ['M', 1e6],
  ] as const) {
    if (abs >= size) return `${Number((value / size).toPrecision(6))}${suffix}`
  }
  return String(value)
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (!isRecord(value)) return value
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, canonical(value[key])]),
  )
}

/** Whether two drafts say the same, whatever order their keys came in. */
export function sameDraft(a: Draft | null, b: Draft | null): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
}
