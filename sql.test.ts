import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { flipDirection, numberText, parseNumber, readSql, setNumber, setString, tokenize, type SqlPart } from './sql.ts'

const TOP = `SELECT pf_1a2b3c4d.issuer_id AS issuer_id, MAX(sem_2a3b4c5d.similarity) AS best
FROM pf_1a2b3c4d JOIN sem_2a3b4c5d USING (issuer_id)
WHERE pf_1a2b3c4d.public_float >= 2000000000 AND sem_2a3b4c5d.form_type = '8-K'
GROUP BY 1 ORDER BY best DESC LIMIT 40`

function said(parts: SqlPart[]): string {
  return parts
    .map((p) => {
      switch (p.kind) {
        case 'text':
          return p.text
        case 'column':
          return p.from ? `${p.name}<${p.from}>` : p.name
        case 'step':
          return `[${p.name}]`
        case 'number':
          return `{${p.value}}`
        case 'string':
          return `{'${p.value}'}`
        case 'direction':
          return p.desc ? '{highest first}' : '{lowest first}'
      }
    })
    .join('')
}

function lines(sql: string): [string, string][] {
  return readSql(sql)!.map((l) => [l.label, said(l.parts)])
}

describe('SQL in plain words', () => {
  it('keeps every character of the SQL in its tokens', () => {
    assert.equal(
      tokenize(TOP)
        .map((t) => t.text)
        .join(''),
      TOP,
    )
  })

  it('sums the SQL up: the steps it combines, each condition, the ranking, the limit, and the columns', () => {
    assert.deepEqual(lines(TOP), [
      ['Combines', '[pf] [sem]'],
      ['Keeps rows where', 'public float<pf> at least {2000000000}'],
      ['and', "form type<sem> is {'8-K'}"],
      ['Ranked by', 'best {highest first}'],
      ['Keeps the first', '{40}'],
      ['Columns', 'company, best'],
    ])
  })

  it('keeps BETWEEN whole and drops NULLS LAST from a ranking', () => {
    assert.deepEqual(lines('SELECT a FROM t WHERE x BETWEEN 1 AND 2 AND y > 3 ORDER BY a, b DESC NULLS LAST'), [
      ['Combines', '[t]'],
      ['Keeps rows where', 'x between {1} and {2}'],
      ['and', 'y above {3}'],
      ['Ranked by', 'a {lowest first}, b {highest first}'],
      ['Columns', 'a'],
    ])
  })

  it('reads the statement after a WITH list, naming the steps it reads and not its own names', () => {
    const sql = `WITH ranked AS (SELECT sem.issuer_id, ROW_NUMBER() OVER (PARTITION BY sem.issuer_id) AS rn FROM sem),
      pivoted AS (SELECT issuer_id, MAX(score) AS max_score FROM ranked WHERE rn <= 3 GROUP BY issuer_id)
      SELECT flt.issuer_id AS issuer_id, flt.public_float_usd AS public_float_usd, pivoted.max_score AS max_score,
      CAST(json_object('a', pivoted.max_score) AS VARCHAR) AS _locators
      FROM flt JOIN pivoted ON flt.issuer_id = pivoted.issuer_id ORDER BY pivoted.max_score DESC NULLS LAST`
    assert.deepEqual(lines(sql), [
      ['Combines', '[sem] [flt]'],
      ['Ranked by', 'max score<pivoted> {highest first}'],
      ['Columns', 'company, public float, max score'],
    ])
  })

  it('does not read SQL it would misstate', () => {
    assert.equal(readSql('SELECT a FROM t UNION SELECT a FROM u'), null)
    assert.equal(readSql('not sql at all'), null)
  })

  it('keeps LEFT JOIN as a join and LEFT() as a function', () => {
    assert.deepEqual(lines('SELECT LEFT(name, 3) AS short FROM t LEFT OUTER JOIN u USING (issuer_id)'), [
      ['Combines', '[t] [u]'],
      ['Columns', 'short'],
    ])
  })
})

describe('editing the SQL through its reading', () => {
  const read = readSql(TOP)!
  const find = <K extends SqlPart['kind']>(kind: K): Extract<SqlPart, { kind: K }>[] =>
    read.flatMap((l) => l.parts).filter((p): p is Extract<SqlPart, { kind: K }> => p.kind === kind)

  it('changes only the characters of the value changed', () => {
    const [float, limit] = find('number')
    assert.equal(setNumber(TOP, limit!, 20), TOP.replace('LIMIT 40', 'LIMIT 20'))
    assert.equal(setNumber(TOP, float!, 5e9), TOP.replace('2000000000', '5000000000'))
    assert.equal(setString(TOP, find('string')[0]!, "10-Q's"), TOP.replace("'8-K'", "'10-Q''s'"))
  })

  it('turns a ranking the other way, saying DESC where the SQL said nothing', () => {
    assert.equal(flipDirection(TOP, find('direction')[0]!), TOP.replace('best DESC', 'best ASC'))
    const sql = 'SELECT a FROM t ORDER BY a NULLS LAST'
    const dir = readSql(sql)!
      .flatMap((l) => l.parts)
      .find((p) => p.kind === 'direction')!
    assert.equal(
      flipDirection(sql, dir as Extract<SqlPart, { kind: 'direction' }>),
      'SELECT a FROM t ORDER BY a DESC NULLS LAST',
    )
  })

  it('reads and writes numbers as a person types them', () => {
    assert.equal(numberText(2e9), '2B')
    assert.equal(numberText(40), '40')
    assert.equal(parseNumber('2.5B'), 2.5e9)
    assert.equal(parseNumber('1,500,000'), 1.5e6)
    assert.equal(parseNumber('0.25'), 0.25)
    assert.equal(parseNumber('lots'), null)
  })
})
