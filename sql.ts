// A compute step's SQL as a person reads it: a line per clause in plain words, with the values a person changes
// (numbers, text, which way a ranking runs) picked out so each edit replaces only those characters of the SQL.
// Not a parser: SQL this cannot read line by line (WITH, UNION) gets no reading, and the panel shows the SQL itself.
// No React: tested directly under Node's test runner.

import { compactNumber, shortId } from './steps.ts'

export type TokenKind = 'space' | 'comment' | 'string' | 'quoted' | 'number' | 'word' | 'op' | 'punct'

export interface Token {
  kind: TokenKind
  text: string
  start: number
  end: number
}

const PATTERNS: [TokenKind, RegExp][] = [
  ['space', /\s+/y],
  ['comment', /--[^\n]*|\/\*[\s\S]*?\*\//y],
  ['string', /'(?:[^']|'')*'/y],
  ['quoted', /"(?:[^"]|"")*"/y],
  ['number', /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y],
  ['word', /[A-Za-z_][\w$]*(?:\.(?:[A-Za-z_][\w$]*|\*|"(?:[^"]|"")*"))*/y],
  ['op', />=|<=|<>|!=|\|\||::|[=<>+\-*/%]/y],
]

export function tokenize(sql: string): Token[] {
  const tokens: Token[] = []
  let at = 0
  while (at < sql.length) {
    let found: Token | null = null
    for (const [kind, re] of PATTERNS) {
      re.lastIndex = at
      const m = re.exec(sql)
      if (m && m[0].length > 0) {
        found = { kind, text: m[0], start: at, end: at + m[0].length }
        break
      }
    }
    found ??= { kind: 'punct', text: sql[at]!, start: at, end: at + 1 }
    tokens.push(found)
    at = found.end
  }
  return tokens
}

export type ClauseKind =
  'select' | 'from' | 'join' | 'where' | 'group' | 'having' | 'qualify' | 'order' | 'limit' | 'offset'

const STARTS: Record<string, ClauseKind> = {
  SELECT: 'select',
  FROM: 'from',
  WHERE: 'where',
  GROUP: 'group',
  HAVING: 'having',
  QUALIFY: 'qualify',
  ORDER: 'order',
  LIMIT: 'limit',
  OFFSET: 'offset',
  JOIN: 'join',
  LEFT: 'join',
  RIGHT: 'join',
  INNER: 'join',
  FULL: 'join',
  CROSS: 'join',
  NATURAL: 'join',
}

// The words that finish a clause's keyword: ORDER BY, LEFT OUTER JOIN.
const HEAD_WORDS: Partial<Record<ClauseKind, Set<string>>> = {
  group: new Set(['BY']),
  order: new Set(['BY']),
  join: new Set(['OUTER', 'JOIN']),
}

// Statements a reading line by line would misstate.
const UNREAD = new Set(['WITH', 'UNION', 'INTERSECT', 'EXCEPT', 'WINDOW'])

interface Clause {
  kind: ClauseKind
  body: Token[]
}

function significant(token: Token): boolean {
  return token.kind !== 'space' && token.kind !== 'comment'
}

function upper(token: Token | undefined): string {
  return token && (token.kind === 'word' || token.kind === 'quoted') ? token.text.toUpperCase() : ''
}

function nextSignificant(tokens: readonly Token[], index: number): Token | undefined {
  for (let i = index + 1; i < tokens.length; i += 1) if (significant(tokens[i]!)) return tokens[i]
  return undefined
}

function clausesOf(tokens: readonly Token[]): Clause[] | null {
  const clauses: Clause[] = []
  let depth = 0
  let current: Clause | null = null
  let inHead = false
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!
    if (token.text === '(') depth += 1
    if (token.text === ')') depth -= 1
    const word = token.kind === 'word' ? token.text.toUpperCase() : ''
    if (depth === 0 && UNREAD.has(word)) return null
    const isFunction = nextSignificant(tokens, i)?.text === '('
    const continuesJoin = current?.kind === 'join' && inHead
    if (depth === 0 && word in STARTS && !isFunction && !(continuesJoin && (word === 'JOIN' || word === 'OUTER'))) {
      current = { kind: STARTS[word]!, body: [] }
      clauses.push(current)
      inHead = true
      continue
    }
    if (!current) {
      if (significant(token)) return null
      continue
    }
    if (inHead) {
      if (!significant(token)) continue
      if (HEAD_WORDS[current.kind]?.has(word)) continue
      inHead = false
    }
    current.body.push(token)
  }
  return clauses[0]?.kind === 'select' ? clauses : null
}

/** One piece of a reading line. */
export type SqlPart =
  | { kind: 'text'; text: string; muted?: boolean }
  /** A column: its name in words, and the step it comes from. */
  | { kind: 'column'; name: string; from: string | null; raw: string }
  /** An earlier step the SQL reads. */
  | { kind: 'step'; name: string; raw: string }
  | { kind: 'number'; value: number; start: number; end: number }
  | { kind: 'string'; value: string; start: number; end: number }
  /** Which way a ranking runs; `insert` when the SQL does not say, so it runs lowest first. */
  | { kind: 'direction'; desc: boolean; start: number; end: number; insert: boolean }

export interface SqlLine {
  label: string
  parts: SqlPart[]
}

const LABEL: Record<ClauseKind, string> = {
  select: 'Shows',
  from: 'Starts from',
  join: 'Combined with',
  where: 'Keeps rows where',
  group: 'One row per',
  having: 'Keeps groups where',
  qualify: 'Keeps rows where',
  order: 'Ranked by',
  limit: 'Keeps the first',
  offset: 'Skips the first',
}

const WORDS: Record<string, string> = {
  AND: 'and',
  OR: 'or',
  NOT: 'not',
  BETWEEN: 'between',
  IN: 'is one of',
  IS: 'is',
  NULL: 'empty',
  LIKE: 'matches',
  ILIKE: 'matches',
  AS: 'called',
  ON: 'matched on',
  USING: 'matched on',
  DISTINCT: 'distinct',
  CASE: 'if',
  WHEN: 'when',
  THEN: 'then',
  ELSE: 'otherwise',
  END: 'end',
  TRUE: 'yes',
  FALSE: 'no',
  NULLS: 'empty ones',
  FIRST: 'first',
  LAST: 'last',
  EXISTS: 'there is',
  OVER: 'over',
  PARTITION: 'per',
  BY: 'by',
  FILTER: 'only where',
  ALL: 'all',
  ANY: 'any',
}

const FUNCTIONS: Record<string, string> = {
  MAX: 'highest',
  MIN: 'lowest',
  AVG: 'average',
  SUM: 'total',
  COUNT: 'number of',
  ROUND: 'rounded',
  COALESCE: 'first of',
  ABS: 'size of',
  ROW_NUMBER: 'row number',
  RANK: 'rank',
  DENSE_RANK: 'rank',
  PERCENT_RANK: 'percentile',
  LIST: 'list of',
  ARRAY_AGG: 'list of',
  STRING_AGG: 'list of',
  GREATEST: 'largest of',
  LEAST: 'smallest of',
}

const OPS: Record<string, string> = {
  '>=': 'at least',
  '<=': 'at most',
  '>': 'above',
  '<': 'below',
  '=': 'is',
  '<>': 'is not',
  '!=': 'is not',
  '-': '−',
  '*': '×',
  '/': '÷',
  '%': 'mod',
  '||': '+',
  '::': 'as',
}

function unquote(name: string): string {
  return name.startsWith('"') && name.endsWith('"') ? name.slice(1, -1).replace(/""/g, '"') : name
}

/** A column's name in words: `pf_1a2b3c4d.public_float` is public float, from pf. */
function columnPart(raw: string): SqlPart {
  const pieces = raw.split('.')
  const last = unquote(pieces[pieces.length - 1]!)
  const from = pieces.length > 1 ? shortId(unquote(pieces.slice(0, -1).join('.'))) : null
  if (last === '*') return { kind: 'text', text: from ? `everything from ${from}` : 'everything' }
  const name = last === 'issuer_id' ? 'company' : last.replace(/_/g, ' ')
  return { kind: 'column', name, from, raw }
}

function lastName(raw: string): string {
  return unquote(raw.split('.').pop()!).toLowerCase()
}

/** The tokens of `body` split at its top-level commas. */
function items(body: readonly Token[]): Token[][] {
  const out: Token[][] = [[]]
  let depth = 0
  for (const token of body) {
    if (token.text === '(') depth += 1
    if (token.text === ')') depth -= 1
    if (depth === 0 && token.text === ',') out.push([])
    else out[out.length - 1]!.push(token)
  }
  return out
}

/** What the select list's `n`th column is called, for `GROUP BY 1` and `ORDER BY 2`. */
function selectName(select: Clause | undefined, n: number): string {
  const item = select ? items(select.body)[n - 1] : undefined
  const sig = item?.filter(significant) ?? []
  const asAt = sig.findIndex((t) => upper(t) === 'AS')
  const named = asAt >= 0 ? sig[asAt + 1] : sig[sig.length - 1]
  if (!named || (named.kind !== 'word' && named.kind !== 'quoted')) return `column ${n}`
  const part = columnPart(named.text)
  return part.kind === 'column' ? part.name : `column ${n}`
}

function partsOf(tokens: readonly Token[], clause: ClauseKind, select: Clause | undefined): SqlPart[] {
  const parts: SqlPart[] = []
  const text = (value: string, muted = false): void => {
    parts.push(muted ? { kind: 'text', text: value, muted } : { kind: 'text', text: value })
  }
  const sig = tokens.map((t, i) => [t, i] as const).filter(([t]) => significant(t))
  const prevSig = (i: number): Token | undefined => sig.filter(([, j]) => j < i).pop()?.[0]
  const skip = new Set<number>()

  for (let i = 0; i < tokens.length; i += 1) {
    if (skip.has(i)) continue
    const token = tokens[i]!
    const before = prevSig(i)
    const opensItem = !before || before.text === ',' || before.text === '('
    switch (token.kind) {
      case 'space':
        if (parts.length > 0) text(' ')
        break
      case 'comment':
        break
      case 'number':
        if ((clause === 'group' || clause === 'order') && opensItem) text(selectName(select, Number(token.text)))
        else parts.push({ kind: 'number', value: Number(token.text), start: token.start, end: token.end })
        break
      case 'string':
        parts.push({
          kind: 'string',
          value: token.text.slice(1, -1).replace(/''/g, "'"),
          start: token.start,
          end: token.end,
        })
        break
      case 'word':
      case 'quoted': {
        const word = upper(token)
        const after = nextSignificant(tokens, i)
        if (clause === 'order' && (word === 'ASC' || word === 'DESC')) {
          parts.push({ kind: 'direction', desc: word === 'DESC', start: token.start, end: token.end, insert: false })
        } else if (word === 'AS' && after && before && lastName(after.text) === lastName(before.text)) {
          // `x.issuer_id AS issuer_id` names the column what it was already called.
          const at = tokens.indexOf(after)
          for (let j = i; j <= at; j += 1) skip.add(j)
          if (parts.length > 0 && isSpace(parts[parts.length - 1]!)) parts.pop()
        } else if (token.kind === 'word' && word in WORDS) {
          text(WORDS[word]!, true)
        } else if (after?.text === '(') {
          text(FUNCTIONS[word] ?? token.text.toLowerCase().replace(/_/g, ' '), true)
          // A function of one value reads without its parentheses: highest similarity.
          const open = tokens.indexOf(after)
          const inner = tokens.slice(open + 1).filter(significant)
          if (inner[1]?.text === ')' && (inner[0]!.kind === 'word' || inner[0]!.kind === 'quoted')) {
            skip.add(open)
            skip.add(tokens.indexOf(inner[1]!))
            text(' ')
          }
        } else if ((clause === 'from' || clause === 'join') && (!before || before.text === ',')) {
          parts.push({ kind: 'step', name: shortId(unquote(token.text)), raw: token.text })
        } else {
          parts.push(columnPart(token.text))
        }
        break
      }
      case 'op':
        if (token.text === '*' && opensItem) text('everything')
        else text(OPS[token.text] ?? token.text, true)
        break
      case 'punct':
        if (token.text === ',') text(',')
        else if (token.text !== ';') text(token.text)
        break
    }
  }
  while (parts.length > 0 && isSpace(parts[parts.length - 1]!)) parts.pop()
  return parts
}

function isSpace(part: SqlPart): boolean {
  return part.kind === 'text' && part.text === ' '
}

/** A ranking item that does not say which way it runs: where ` DESC` goes to make it run highest first. */
function missingDirection(item: readonly Token[]): number | null {
  const sig = item.filter(significant)
  if (sig.some((t) => upper(t) === 'ASC' || upper(t) === 'DESC')) return null
  const nulls = sig.findIndex((t) => upper(t) === 'NULLS')
  const last = nulls > 0 ? sig[nulls - 1] : sig[sig.length - 1]
  return last ? last.end : null
}

/** The SQL as lines in plain words, or null when it is not SQL this can read line by line. */
export function readSql(sql: string): SqlLine[] | null {
  const clauses = clausesOf(tokenize(sql))
  if (!clauses) return null
  const select = clauses.find((c) => c.kind === 'select')
  return clauses.map((clause) => {
    if (clause.kind !== 'order') return { label: LABEL[clause.kind], parts: partsOf(clause.body, clause.kind, select) }
    const parts: SqlPart[] = []
    items(clause.body).forEach((item, n) => {
      if (n > 0) parts.push({ kind: 'text', text: ', ' })
      const trimmed = item.slice(item.findIndex(significant))
      const at = missingDirection(trimmed)
      if (at === null) {
        parts.push(...partsOf(trimmed, 'order', select))
        return
      }
      // The direction goes where DESC would: after the expression, before any NULLS FIRST / LAST.
      const split = trimmed.findIndex((t) => t.end === at) + 1
      parts.push(...partsOf(trimmed.slice(0, split), 'order', select), { kind: 'text', text: ' ' })
      parts.push({ kind: 'direction', desc: false, start: at, end: at, insert: true })
      const rest = partsOf(trimmed.slice(split), 'order', select)
      if (rest.length > 0) parts.push({ kind: 'text', text: ' ' }, ...rest.filter((part, i) => i > 0 || !isSpace(part)))
    })
    return { label: LABEL.order, parts }
  })
}

type Edit = { start: number; end: number }

/** The SQL with a number set: written out in full, never in the shorthand a person may type. */
export function setNumber(sql: string, at: Edit, value: number): string {
  const text = Number.isInteger(value) ? value.toFixed(0) : String(value)
  return sql.slice(0, at.start) + text + sql.slice(at.end)
}

export function setString(sql: string, at: Edit, value: string): string {
  return `${sql.slice(0, at.start)}'${value.replace(/'/g, "''")}'${sql.slice(at.end)}`
}

/** The SQL with a ranking turned the other way. */
export function flipDirection(sql: string, part: Extract<SqlPart, { kind: 'direction' }>): string {
  if (part.insert) return `${sql.slice(0, part.start)} DESC${sql.slice(part.start)}`
  return sql.slice(0, part.start) + (part.desc ? 'ASC' : 'DESC') + sql.slice(part.end)
}

/** A number as a person reads it: 2000000000 is 2B. */
export function numberText(value: number): string {
  return Number.isInteger(value) && Math.abs(value) >= 1e6 ? compactNumber(value) : String(value)
}

const SCALE: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }

/** What a person typed as a number: 2B, 1,500,000, 0.25. Null when it is not one. */
export function parseNumber(text: string): number | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*([kmbt]?)\s*$/i.exec(text.replace(/,/g, ''))
  if (!m) return null
  const value = Number(m[1]) * (m[2] ? SCALE[m[2].toLowerCase()]! : 1)
  return Number.isFinite(value) ? Number(value.toPrecision(15)) : null
}
