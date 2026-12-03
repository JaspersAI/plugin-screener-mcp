import { useState, type ReactElement, type ReactNode } from 'react'
import {
  addFactFilter,
  addQuestion,
  amountText,
  COMPARISON_OPS,
  getAt,
  INDEX_CODES,
  OP_LABEL,
  parseAmount,
  removeAt,
  sameDraft,
  setAt,
  type Draft,
} from './draft'
import { columnLabel, formatCell } from './screener'

interface Props {
  /** The plan of the panel's revision, as it was saved; null before there is a screen. */
  saved: Draft | null
  /** Whether the saved plan has run: a plan runs once, and a change to it runs as a new version. */
  hasRun: boolean
  /** Whether a plan can run now: nothing else is planning or running. */
  canRun: boolean
  /** Run `draft`: as a new version when `changed`, else the saved plan as it is. */
  onRun: (draft: Draft, changed: boolean) => void
}

type Row = Record<string, unknown>

function rows(draft: Draft, key: string): Row[] {
  const list = draft[key]
  return Array.isArray(list) ? (list as Row[]) : []
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** A number field that keeps what is typed while it is half-written, and sets the value once it reads as one. */
function AmountInput({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: unknown
  onChange: (value: number | undefined) => void
  placeholder?: string
  label: string
}): ReactElement {
  const [typed, setTyped] = useState(() => amountText(value))
  return (
    <input
      className="sc-input sc-ed-num"
      aria-label={label}
      value={typed}
      placeholder={placeholder}
      onChange={(event) => {
        setTyped(event.target.value)
        if (!event.target.value.trim()) onChange(undefined)
        else {
          const parsed = parseAmount(event.target.value)
          if (parsed !== null) onChange(parsed)
        }
      }}
    />
  )
}

function Section({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <section className="sc-ed-section">
      <div className="sc-label">{title}</div>
      {children}
    </section>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <label className="sc-ed-field">
      <span className="sc-ed-field-label">{label}</span>
      {children}
    </label>
  )
}

function RemoveButton({ onClick, what }: { onClick: () => void; what: string }): ReactElement {
  return (
    <button type="button" className="sc-chip-x" aria-label={`Remove ${what}`} title={`Remove ${what}`} onClick={onClick}>
      ×
    </button>
  )
}

/** A filter whose bound can be changed here: a reported figure, a ratio of two, or an ownership share. */
function isBoundFilter(filter: Row): boolean {
  return (
    (filter.kind === 'xbrl_fact' || filter.kind === 'xbrl_ratio' || filter.kind === 'ownership_pct') &&
    typeof filter.op === 'string'
  )
}

function filterName(filter: Row): string {
  if (filter.kind === 'ownership_pct') return `${columnLabel(text(filter.bucket) || 'total')} ownership %`
  return columnLabel(text(filter.alias) || 'filter')
}

/** The screen's plan as fields: its companies, filters, filing search, and questions, each changed in place. */
export function PlanEditor({ saved, hasRun, canRun, onRun }: Props): ReactElement {
  const [draft, setDraft] = useState<Draft | null>(saved)
  const [newFilter, setNewFilter] = useState({ metric: '', op: 'gt', value: '', upper: '' })
  const [newQuestion, setNewQuestion] = useState({ label: '', question: '' })
  const [newSearch, setNewSearch] = useState('')
  // Undoing draws the fields again, so a number field half-typed shows the saved value.
  const [undos, setUndos] = useState(0)

  if (!draft) {
    return (
      <aside className="sc-editor" aria-label="Plan">
        <div className="sc-ed-empty">No screen yet. Ask for one in this room's chat; its plan shows here to change.</div>
      </aside>
    )
  }

  const changed = !sameDraft(draft, saved)
  const set = (path: (string | number)[], value: unknown): void => setDraft((d) => (d ? setAt(d, path, value) : d))
  const filters = rows(draft, 'quant_filters')
  const questions = rows(draft, 'qual_columns')
  const search = getAt(draft, ['semantic_prefilter']) as Row | undefined
  const customPlan = getAt(draft, ['custom_plan', 'summary'])

  const filterValue = parseAmount(newFilter.value)
  const filterUpper = parseAmount(newFilter.upper)
  const canAddFilter =
    newFilter.metric.trim() !== '' && filterValue !== null && (newFilter.op !== 'between' || filterUpper !== null)

  return (
    <aside className="sc-editor" aria-label="Plan">
      <div className="sc-ed-scroll" key={undos}>
        <Section title="Screen">
          <input
            className="sc-input sc-ed-title"
            aria-label="Title"
            value={text(draft.title)}
            onChange={(event) => set(['title'], event.target.value)}
          />
          {typeof customPlan === 'string' && <p className="sc-ed-note">Runs a custom plan: {customPlan}</p>}
        </Section>

        <Section title="Companies">
          <div className="sc-ed-grid">
            <Field label="Index">
              <select
                className="sc-input"
                value={text(getAt(draft, ['universe', 'index_code']))}
                onChange={(event) => set(['universe', 'index_code'], event.target.value)}
              >
                <option value="">Any</option>
                {INDEX_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Sector">
              <input
                className="sc-input"
                value={text(getAt(draft, ['universe', 'sector']))}
                placeholder="Any"
                onChange={(event) => set(['universe', 'sector'], event.target.value)}
              />
            </Field>
            <Field label="Public float from">
              <AmountInput
                label="Public float from"
                value={getAt(draft, ['universe', 'min_public_float_usd'])}
                placeholder="e.g. 2B"
                onChange={(v) => set(['universe', 'min_public_float_usd'], v)}
              />
            </Field>
            <Field label="Public float to">
              <AmountInput
                label="Public float to"
                value={getAt(draft, ['universe', 'max_public_float_usd'])}
                placeholder="e.g. 10B"
                onChange={(v) => set(['universe', 'max_public_float_usd'], v)}
              />
            </Field>
          </div>
          <Field label="Tickers or names, comma-separated">
            <input
              className="sc-input"
              value={((getAt(draft, ['universe', 'queries']) as string[] | undefined) ?? []).join(', ')}
              placeholder="All companies"
              onChange={(event) =>
                set(
                  ['universe', 'queries'],
                  event.target.value
                    .split(',')
                    .map((q) => q.trim())
                    .filter(Boolean),
                )
              }
            />
          </Field>
        </Section>

        <Section title="Filters">
          {filters.length === 0 && <p className="sc-ed-note">No filters.</p>}
          {filters.map((filter, idx) => (
            <div key={`${text(filter.alias)}-${idx}`} className="sc-ed-block">
              <div className="sc-ed-row">
                <span className="sc-ed-row-name" title={text(filter.concept_query) || undefined}>
                  {filterName(filter)}
                </span>
                <RemoveButton
                  what={filterName(filter)}
                  onClick={() => setDraft(removeAt(draft, 'quant_filters', idx))}
                />
              </div>
              {isBoundFilter(filter) ? (
                <div className="sc-ed-row">
                  <select
                    className="sc-input sc-ed-op"
                    aria-label={`${filterName(filter)} comparison`}
                    value={text(filter.op)}
                    onChange={(event) => set(['quant_filters', idx, 'op'], event.target.value)}
                  >
                    {COMPARISON_OPS.map((op) => (
                      <option key={op} value={op}>
                        {OP_LABEL[op]}
                      </option>
                    ))}
                  </select>
                  <AmountInput
                    label={`${filterName(filter)} value`}
                    value={filter.value}
                    onChange={(v) => set(['quant_filters', idx, 'value'], v)}
                  />
                  {filter.op === 'between' && (
                    <AmountInput
                      label={`${filterName(filter)} upper value`}
                      value={filter.upper_value}
                      onChange={(v) => set(['quant_filters', idx, 'upper_value'], v)}
                    />
                  )}
                  <span className="sc-ed-hint">
                    {typeof filter.value === 'number' ? formatCell(text(filter.alias), filter.value) : ''}
                  </span>
                </div>
              ) : (
                <span className="sc-ed-hint">{columnLabel(text(filter.kind))}</span>
              )}
            </div>
          ))}
          <div className="sc-ed-row sc-ed-add">
            <input
              className="sc-input sc-ed-metric"
              aria-label="New filter's figure"
              placeholder="Figure, e.g. revenue"
              value={newFilter.metric}
              onChange={(event) => setNewFilter({ ...newFilter, metric: event.target.value })}
            />
            <select
              className="sc-input sc-ed-op"
              aria-label="New filter's comparison"
              value={newFilter.op}
              onChange={(event) => setNewFilter({ ...newFilter, op: event.target.value })}
            >
              {COMPARISON_OPS.map((op) => (
                <option key={op} value={op}>
                  {OP_LABEL[op]}
                </option>
              ))}
            </select>
            <input
              className="sc-input sc-ed-num"
              aria-label="New filter's value"
              placeholder="500M"
              value={newFilter.value}
              onChange={(event) => setNewFilter({ ...newFilter, value: event.target.value })}
            />
            {newFilter.op === 'between' && (
              <input
                className="sc-input sc-ed-num"
                aria-label="New filter's upper value"
                placeholder="2B"
                value={newFilter.upper}
                onChange={(event) => setNewFilter({ ...newFilter, upper: event.target.value })}
              />
            )}
            <button
              type="button"
              className="sc-btn"
              disabled={!canAddFilter}
              onClick={() => {
                setDraft(addFactFilter(draft, newFilter.metric, newFilter.op, filterValue!, filterUpper))
                setNewFilter({ metric: '', op: 'gt', value: '', upper: '' })
              }}
            >
              Add
            </button>
          </div>
        </Section>

        <Section title="Filing search">
          {search ? (
            <div className="sc-ed-block">
              <div className="sc-ed-row">
                <span className="sc-ed-row-name">Search filings for</span>
                <RemoveButton what="the filing search" onClick={() => set(['semantic_prefilter'], undefined)} />
              </div>
              <textarea
                className="sc-input sc-ed-text"
                aria-label="Filing search"
                rows={2}
                value={text(search.query)}
                onChange={(event) => set(['semantic_prefilter', 'query'], event.target.value)}
              />
              <div className="sc-ed-grid">
                <Field label="Forms">
                  <input
                    className="sc-input"
                    placeholder="All"
                    value={((search.form_types as string[] | undefined) ?? []).join(', ')}
                    onChange={(event) => {
                      const forms = event.target.value
                        .split(',')
                        .map((f) => f.trim())
                        .filter(Boolean)
                      set(['semantic_prefilter', 'form_types'], forms.length > 0 ? forms : undefined)
                    }}
                  />
                </Field>
                <Field label="Since">
                  <input
                    className="sc-input"
                    placeholder="YYYY-MM-DD"
                    value={text(search.since)}
                    onChange={(event) => set(['semantic_prefilter', 'since'], event.target.value)}
                  />
                </Field>
              </div>
            </div>
          ) : (
            <div className="sc-ed-row sc-ed-add">
              <input
                className="sc-input sc-ed-grow"
                aria-label="New filing search"
                placeholder="What to find in filings, e.g. founder-led CEO"
                value={newSearch}
                onChange={(event) => setNewSearch(event.target.value)}
              />
              <button
                type="button"
                className="sc-btn"
                disabled={!newSearch.trim()}
                onClick={() => {
                  set(['semantic_prefilter'], { query: newSearch.trim() })
                  setNewSearch('')
                }}
              >
                Add
              </button>
            </div>
          )}
        </Section>

        <Section title="Questions read from filings">
          {questions.length === 0 && <p className="sc-ed-note">No questions.</p>}
          {questions.map((question, idx) => (
            <div key={`${text(question.column_id)}-${idx}`} className="sc-ed-block">
              <div className="sc-ed-row">
                <input
                  className="sc-input sc-ed-grow"
                  aria-label="Column name"
                  value={text(question.label)}
                  onChange={(event) => set(['qual_columns', idx, 'label'], event.target.value)}
                />
                <RemoveButton
                  what={text(question.label) || 'question'}
                  onClick={() => setDraft(removeAt(draft, 'qual_columns', idx))}
                />
              </div>
              <textarea
                className="sc-input sc-ed-text"
                aria-label={`${text(question.label)} question`}
                rows={3}
                value={text(question.question)}
                onChange={(event) => set(['qual_columns', idx, 'question'], event.target.value)}
              />
            </div>
          ))}
          <div className="sc-ed-block sc-ed-add">
            <input
              className="sc-input"
              aria-label="New column name"
              placeholder="Column name, e.g. Founder CEO"
              value={newQuestion.label}
              onChange={(event) => setNewQuestion({ ...newQuestion, label: event.target.value })}
            />
            <textarea
              className="sc-input sc-ed-text"
              aria-label="New question"
              rows={2}
              placeholder="Question, e.g. Is the CEO a founder of the company?"
              value={newQuestion.question}
              onChange={(event) => setNewQuestion({ ...newQuestion, question: event.target.value })}
            />
            <button
              type="button"
              className="sc-btn"
              disabled={!newQuestion.label.trim() || !newQuestion.question.trim()}
              onClick={() => {
                setDraft(addQuestion(draft, newQuestion.label, newQuestion.question))
                setNewQuestion({ label: '', question: '' })
              }}
            >
              Add question
            </button>
          </div>
        </Section>

        <Section title="Results">
          <Field label="Most companies shown">
            <AmountInput label="Most companies shown" value={draft.limit} placeholder="All" onChange={(v) => set(['limit'], v)} />
          </Field>
        </Section>
      </div>

      <div className="sc-ed-foot">
        <button
          type="button"
          className="sc-btn sc-primary"
          disabled={!canRun || (!changed && hasRun)}
          onClick={() => onRun(draft, changed)}
        >
          {changed ? 'Run changes' : 'Run'}
        </button>
        <button type="button" className="sc-btn" disabled={!changed} onClick={() => {
            setDraft(saved)
            setUndos((n) => n + 1)
          }}>
          Undo changes
        </button>
        <span className="sc-status">{changed ? 'Changed' : hasRun ? 'Ran' : ''}</span>
      </div>
    </aside>
  )
}
