import { useState, type ReactElement } from 'react'
import { nameOf } from './steps'
import { flipDirection, numberText, parseNumber, readSql, setNumber, setString, type SqlPart } from './sql'

function ValueField({
  value,
  label,
  parse,
  onCommit,
}: {
  value: string
  label: string
  parse: (text: string) => boolean
  onCommit: (text: string) => void
}): ReactElement {
  const [text, setText] = useState(value)
  const bad = !parse(text)
  const commit = (): void => {
    if (bad) setText(value)
    else if (text !== value) onCommit(text)
  }
  return (
    <input
      className={`sc-sql-value${bad ? ' sc-ed-bad' : ''}`}
      aria-label={label}
      value={text}
      size={Math.max(2, text.length)}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') setText(value)
      }}
    />
  )
}

function Part({
  part,
  sql,
  names,
  onChange,
}: {
  part: SqlPart
  sql: string
  names: ReadonlyMap<string, string>
  onChange: (sql: string) => void
}): ReactElement {
  switch (part.kind) {
    case 'text':
      return <span className={part.muted ? 'sc-sql-word' : undefined}>{part.text}</span>
    case 'column':
      return (
        <span className="sc-sql-col" title={part.raw}>
          {part.name}
          {part.table && <span className="sc-sql-from">{nameOf(names, part.table)}</span>}
        </span>
      )
    case 'step':
      return (
        <span className="sc-sql-step" title={part.raw}>
          {nameOf(names, part.raw)}
        </span>
      )
    case 'number':
      return (
        <ValueField
          value={numberText(part.value)}
          label="number"
          parse={(text) => parseNumber(text) !== null}
          onCommit={(text) => onChange(setNumber(sql, part, parseNumber(text)!))}
        />
      )
    case 'string':
      return (
        <ValueField
          value={part.value}
          label="text"
          parse={() => true}
          onCommit={(text) => onChange(setString(sql, part, text))}
        />
      )
    case 'direction':
      return (
        <button
          type="button"
          className="sc-sql-dir"
          title="Click to rank the other way"
          onClick={() => onChange(flipDirection(sql, part))}
        >
          {part.desc ? 'highest first' : 'lowest first'} ⇅
        </button>
      )
  }
}

/**
 * A compute step's SQL summed up in plain words (what it combines, keeps, ranks by, and shows), its numbers, text,
 * and ranking direction editable in place. The SQL itself is a click away, to edit as text; SQL this cannot sum up
 * is shown that way.
 */
export function SqlReader({
  sql,
  names = new Map(),
  onChange,
}: {
  sql: string
  /** What the panel calls each step it reads: step 1, step 2. */
  names?: ReadonlyMap<string, string>
  onChange: (sql: string) => void
}): ReactElement {
  const [showSql, setShowSql] = useState(false)
  const lines = readSql(sql)
  const sqlBox = (
    <textarea
      className="sc-input sc-ed-text sc-mono sc-sql-text"
      aria-label="SQL"
      rows={8}
      spellCheck={false}
      value={sql}
      onChange={(event) => onChange(event.target.value)}
    />
  )
  if (!lines) return sqlBox
  return (
    <div className="sc-sql">
      {showSql ? (
        sqlBox
      ) : (
        <dl className="sc-sql-lines">
          {lines.map((line, i) => (
            <div className="sc-sql-line" key={i}>
              <dt>{line.label}</dt>
              <dd>
                {line.parts.map((part, j) => (
                  <Part
                    key={`${j}:${part.kind === 'number' || part.kind === 'string' ? `${part.start}:${part.value}` : ''}`}
                    part={part}
                    sql={sql}
                    names={names}
                    onChange={onChange}
                  />
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <button type="button" className="sc-sql-toggle" aria-pressed={showSql} onClick={() => setShowSql(!showSql)}>
        {showSql ? 'In words' : 'SQL'}
      </button>
    </div>
  )
}
