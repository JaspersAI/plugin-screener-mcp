import type { ReactElement } from 'react'
import {
  columnLabel,
  formatCell,
  inferColumns,
  type CitationPassage,
  type RowData,
  type RowLocator,
} from './screener'

export interface ResolvedLocatorState {
  passage: CitationPassage | null
  loading: boolean
  error: string | null
}

interface Props {
  ticker: string
  row: RowData | null
  locators: RowLocator[]
  focusedLocator: string
  onFocusLocator: (locator: string) => void
  resolved: Map<string, ResolvedLocatorState>
  onClose: () => void
  onOpenLink: (url: string) => void
}

export function EvidencePane({
  ticker,
  row,
  locators,
  focusedLocator,
  onFocusLocator,
  resolved,
  onClose,
  onOpenLink,
}: Props): ReactElement {
  const legalName = row && typeof row.legal_name === 'string' ? row.legal_name : ''
  const fields = row ? inferColumns([row]) : []

  const grouped = new Map<string, RowLocator[]>()
  for (const item of locators) {
    const existing = grouped.get(item.column)
    if (existing) existing.push(item)
    else grouped.set(item.column, [item])
  }

  return (
    <aside className="sc-evidence" aria-label={`Citations for ${ticker}`}>
      <div className="sc-evidence-head">
        <div className="sc-evidence-title">
          <span className="sc-ticker">{ticker}</span>
          {legalName && <span className="sc-status">{legalName}</span>}
        </div>
        <button type="button" className="sc-btn" onClick={onClose} aria-label="Close citations">
          ×
        </button>
      </div>

      <div className="sc-evidence-body">
        {row && fields.length > 0 && (
          <section className="sc-ev-section">
            <div className="sc-label">Fields</div>
            <dl className="sc-ev-fields">
              {fields.map((col) => (
                <div key={col} className="sc-ev-field-row">
                  <dt>{columnLabel(col)}</dt>
                  <dd>{formatCell(col, row[col])}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <section className="sc-ev-section">
          <div className="sc-label">
            Verified citations ({locators.length})
          </div>

          {locators.length === 0 && (
            <p className="sc-status">No loc:v1 source locators attached to this row.</p>
          )}

          {[...grouped.entries()].map(([column, items]) => (
            <div key={column} className="sc-ev-group">
              <div className="sc-ev-group-head">{columnLabel(column)}</div>
              {items.map((item) => {
                const state = resolved.get(item.locator)
                const isFocused = focusedLocator === item.locator
                return (
                  <CitationCard
                    key={item.locator}
                    locator={item.locator}
                    state={state}
                    focused={isFocused}
                    onSelect={() => onFocusLocator(isFocused ? '' : item.locator)}
                    onOpenLink={onOpenLink}
                  />
                )
              })}
            </div>
          ))}
        </section>
      </div>
    </aside>
  )
}

function CitationCard({
  locator,
  state,
  focused,
  onSelect,
  onOpenLink,
}: {
  locator: string
  state: ResolvedLocatorState | undefined
  focused: boolean
  onSelect: () => void
  onOpenLink: (url: string) => void
}): ReactElement {
  const passage = state?.passage ?? null
  return (
    <article className={focused ? 'sc-cite sc-cite-focused' : 'sc-cite'}>
      <div className="sc-cite-head">
        <button type="button" className="sc-cite-loc" onClick={onSelect} title={locator}>
          {passage?.form_type ? `${passage.form_type}` : 'Source'}
          {passage?.filed_date ? ` · ${passage.filed_date}` : ''}
          {passage?.title ? ` · ${passage.title}` : ''}
        </button>
        {passage?.source_url && (
          <button
            type="button"
            className="sc-link"
            title="Open the filing in your browser"
            onClick={() => onOpenLink(passage.source_url!)}
          >
            Open filing
          </button>
        )}
      </div>

      {state?.loading && <p className="sc-status">Resolving citation…</p>}
      {state?.error && <p className="sc-error">{state.error}</p>}

      {passage && (
        <div className="sc-passage">
          {passage.before && <span className="sc-passage-ctx">{passage.before}</span>}
          {passage.quote && <mark className="sc-quote-mark">{passage.quote}</mark>}
          {passage.after && <span className="sc-passage-ctx">{passage.after}</span>}
        </div>
      )}

      <div className="sc-cite-foot">
        <span className="sc-mono">{locator}</span>
      </div>
    </article>
  )
}
