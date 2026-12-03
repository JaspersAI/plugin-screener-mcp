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
const UNREAD = new Set(['WITH', 'UNION', 'INTERSECT', 'EXCEPT'])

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
  | { kind: 'column'; name: string; from: string | null; table: string | null; raw: string }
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
  const table = pieces.length > 1 ? unquote(pieces.slice(0, -1).join('.')) : null
  const from = table === null ? null : shortId(table)
  if (last === '*') return { kind: 'text', text: from ? `everything from ${from}` : 'everything' }
  const name = columnWords(last)
  return { kind: 'column', name, from, table, raw }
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

/** The top-level tokens of `item`: those outside any parentheses. */
function topLevel(item: readonly Token[]): Token[] {
  const out: Token[] = []
  let depth = 0
  for (const token of item) {
    if (token.text === ')') depth -= 1
    if (depth === 0 && significant(token)) out.push(token)
    if (token.text === '(') depth += 1
  }
  return out
}

/** The name a select item gives its column: its alias, else the column it is. */
function outputName(item: readonly Token[]): string | null {
  const top = topLevel(item)
  const asAt = top.map(upper).lastIndexOf('AS')
  const named = asAt >= 0 ? top[asAt + 1] : top.length === 1 ? top[0] : undefined
  if (!named || (named.kind !== 'word' && named.kind !== 'quoted')) return null
  return unquote(named.text.split('.').pop()!)
}

function columnWords(name: string): string {
  return name === 'issuer_id' ? 'company' : name.replace(/_usd$/i, '').replace(/_/g, ' ')
}

/** What the select list's `n`th column is called, for `GROUP BY 1` and `ORDER BY 2`. */
function selectName(select: Clause | undefined, n: number): string {
  const item = select ? items(select.body)[n - 1] : undefined
  const name = item ? outputName(item) : null
  return name ? columnWords(name) : `column ${n}`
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

/** The statement after its WITH list, and the names the WITH list gives. Null when the WITH list is not plain. */
function mainStatement(tokens: readonly Token[]): { main: Token[]; ctes: Set<string> } | null {
  const sig = tokens.map((t, i) => [t, i] as const).filter(([t]) => significant(t))
  if (upper(sig[0]?.[0]) !== 'WITH') return { main: [...tokens], ctes: new Set() }
  const ctes = new Set<string>()
  let k = 1
  if (upper(sig[k]?.[0]) === 'RECURSIVE') k += 1
  for (;;) {
    const name = sig[k]?.[0]
    if (!name || (name.kind !== 'word' && name.kind !== 'quoted') || upper(sig[k + 1]?.[0]) !== 'AS') return null
    if (sig[k + 2]?.[0].text !== '(') return null
    ctes.add(unquote(name.text).toLowerCase())
    let depth = 0
    let j = k + 2
    for (; j < sig.length; j += 1) {
      if (sig[j]![0].text === '(') depth += 1
      if (sig[j]![0].text === ')') depth -= 1
      if (depth === 0) break
    }
    if (sig[j + 1]?.[0].text === ',') {
      k = j + 2
      continue
    }
    const start = sig[j + 1]?.[1]
    return start === undefined ? null : { main: tokens.slice(start), ctes }
  }
}

/** The steps the SQL reads, anywhere in it: each name after FROM or JOIN that is not one of its own WITH names. */
function stepsRead(tokens: readonly Token[], ctes: ReadonlySet<string>): SqlPart[] {
  const seen = new Set<string>()
  const steps: SqlPart[] = []
  tokens.forEach((token, i) => {
    const word = upper(token)
    if (word !== 'FROM' && word !== 'JOIN') return
    const next = nextSignificant(tokens, i)
    if (!next || (next.kind !== 'word' && next.kind !== 'quoted')) return
    const name = unquote(next.text)
    if (ctes.has(name.toLowerCase()) || seen.has(name)) return
    seen.add(name)
    if (steps.length > 0) steps.push({ kind: 'text', text: ' ' })
    steps.push({ kind: 'step', name: shortId(name), raw: name })
  })
  return steps
}

/** A condition's tokens split at its top-level ANDs, keeping BETWEEN's own AND. */
function conditions(body: readonly Token[]): Token[][] {
  const out: Token[][] = [[]]
  let depth = 0
  let between = false
  for (const token of body) {
    if (token.text === '(') depth += 1
    if (token.text === ')') depth -= 1
    const word = depth === 0 ? upper(token) : ''
    if (word === 'BETWEEN') between = true
    if (word === 'AND' && !between) {
      out.push([])
      continue
    }
    if (word === 'AND') between = false
    out[out.length - 1]!.push(token)
  }
  return out.map((c) => c.slice(Math.max(0, c.findIndex(significant)))).filter((c) => c.some(significant))
}

function rankingParts(body: readonly Token[], select: Clause | undefined): SqlPart[] {
  const parts: SqlPart[] = []
  items(body).forEach((item, n) => {
    if (n > 0) parts.push({ kind: 'text', text: ', ' })
    const start = item.findIndex(significant)
    // NULLS LAST keeps blanks out of the top: SQL needs it said, a person ranking companies does not.
    const nulls = item.findIndex((t) => upper(t) === 'NULLS')
    parts.push(...partsOf(item.slice(start, nulls >= 0 ? nulls : item.length), 'order', select))
    const at = missingDirection(item)
    if (at !== null) {
      parts.push({ kind: 'text', text: ' ' }, { kind: 'direction', desc: false, start: at, end: at, insert: true })
    }
  })
  return parts
}

/**
 * The SQL summed up as a person reads it: the steps it combines, each condition a row must meet, how it ranks,
 * how many it keeps, and the columns it gives. What only joins, formats, or cites (CTE plumbing, columns named with
 * a leading underscore) is left to the SQL itself. Null when it is not SQL this can sum up.
 */
export function readSql(sql: string): SqlLine[] | null {
  const tokens = tokenize(sql)
  const statement = mainStatement(tokens)
  if (!statement) return null
  const clauses = clausesOf(statement.main)
  if (!clauses) return null
  const select = clauses.find((c) => c.kind === 'select')
  const lines: SqlLine[] = []
  const steps = stepsRead(tokens, statement.ctes)
  if (steps.length > 0) lines.push({ label: 'Combines', parts: steps })
  const kept = clauses
    .filter((c) => c.kind === 'where' || c.kind === 'having' || c.kind === 'qualify')
    .flatMap((c) => conditions(c.body).map((cond) => partsOf(cond, c.kind, select)))
  kept.forEach((parts, i) => lines.push({ label: i === 0 ? 'Keeps rows where' : 'and', parts }))
  const order = clauses.find((c) => c.kind === 'order')
  if (order) lines.push({ label: 'Ranked by', parts: rankingParts(order.body, select) })
  const limit = clauses.find((c) => c.kind === 'limit')
  if (limit) lines.push({ label: 'Keeps the first', parts: partsOf(limit.body, 'limit', select) })
  const names = select
    ? items(select.body)
        .map(outputName)
        .filter((name): name is string => name !== null && !name.startsWith('_'))
    : []
  if (names.length > 0)
    lines.push({ label: 'Columns', parts: [{ kind: 'text', text: names.map(columnWords).join(', '), muted: true }] })
  return lines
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
