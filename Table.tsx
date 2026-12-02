import type { ReactElement } from 'react'
import {
  cellSign,
  columnLabel,
  extractRowLocators,
  formatCell,
  isNumericColumn,
  type RowData,
  type SortSpec,
  type TickerDiff,
} from './screener'

interface Props {
  rows: RowData[]
  columns: string[]
  sort: SortSpec | null
  sortable: boolean
  onSort: (column: string) => void
  loading: boolean
  stale: boolean
  empty: string
  diff: TickerDiff | null
  openTicker: string
  onOpenTicker: (ticker: string) => void
}

export function Table({
  rows,
  columns,
  sort,
  sortable,
  onSort,
  loading,
  stale,
  empty,
  diff,
  openTicker,
  onOpenTicker,
}: Props): ReactElement {
  const addedSet = new Set(diff?.added_tickers ?? [])
  const removedTickers = diff?.removed_tickers ?? []
  const numericCols = new Set(columns.filter((col) => isNumericColumn(col, rows)))

  return (
    <div className={stale ? 'sc-table-wrap sc-stale' : 'sc-table-wrap'}>
      <table className="sc-table">
        <thead>
          <tr>
            <th className="sc-company">Company</th>
            {columns.map((col) => {
              const numeric = numericCols.has(col)
              const activeSort = sort?.column === col
              const arrow = activeSort ? (sort.direction === 'desc' ? ' ↓' : ' ↑') : ''
              return (
                <th key={col} className={numeric ? 'sc-num' : 'sc-text-col'}>
                  {sortable ? (
                    <button
                      type="button"
                      className={numeric ? 'sc-sort' : 'sc-sort sc-sort-left'}
                      onClick={() => onSort(col)}
                    >
                      {columnLabel(col)}
                      {arrow}
                    </button>
                  ) : (
                    <span className={numeric ? 'sc-sort sc-sort-static' : 'sc-sort sc-sort-left sc-sort-static'}>
                      {columnLabel(col)}
                    </span>
                  )}
                </th>
              )
            })}
            <th className="sc-cite-col">Cite</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const ticker = typeof row.ticker === 'string' && row.ticker.trim() ? row.ticker.trim() : null
            const legalName = typeof row.legal_name === 'string' ? row.legal_name : typeof row.name === 'string' ? row.name : ''
            const sector = typeof row.sector === 'string' ? row.sector : ''
            const locators = extractRowLocators(row)
            const isAdded = ticker !== null && addedSet.has(ticker)
            const isOpen = ticker !== null && ticker === openTicker
            const key = String(row.issuer_id ?? ticker ?? index)

            return (
              <tr key={key} className={isOpen ? 'sc-row-open' : undefined}>
                <td className="sc-company">
                  <div className="sc-company-top">
                    {isAdded && (
                      <span className="sc-diff-badge sc-diff-add" title="Added compared to baseline run">
                        +
                      </span>
                    )}
                    {ticker ? (
                      <button
                        type="button"
                        className="sc-ticker sc-ticker-open"
                        title="Open company details and verified citations"
                        onClick={() => onOpenTicker(ticker)}
                      >
                        {ticker}
                      </button>
                    ) : (
                      <span className="sc-ticker">—</span>
                    )}
                  </div>
                  {(legalName || sector) && (
                    <span className="sc-name" title={legalName || sector}>
                      {legalName || columnLabel(sector)}
                    </span>
                  )}
                </td>

                {columns.map((col) => {
                  const val = row[col]
                  const text = formatCell(col, val)
                  const sign = cellSign(col, val)
                  const numeric = numericCols.has(col)
                  const cls = [
                    numeric ? 'sc-num' : 'sc-text-cell',
                    sign ? `sc-${sign}` : '',
                  ]
                    .filter(Boolean)
                    .join(' ')
                  return (
                    <td key={col} className={cls} title={text.length > 40 ? text : undefined}>
                      {text}
                    </td>
                  )
                })}

                <td className="sc-cite-col">
                  {ticker && locators.length > 0 ? (
                    <button
                      type="button"
                      className={isOpen ? 'sc-cite-btn sc-on' : 'sc-cite-btn'}
                      title={`Inspect ${locators.length} source locator${locators.length === 1 ? '' : 's'}`}
                      onClick={() => onOpenTicker(ticker)}
                    >
                      {locators.length}
                    </button>
                  ) : (
                    <span className="sc-status">—</span>
                  )}
                </td>
              </tr>
            )
          })}

          {removedTickers.map((ticker) => (
            <tr key={`removed-${ticker}`} className="sc-row-removed">
              <td className="sc-company">
                <div className="sc-company-top">
                  <span className="sc-diff-badge sc-diff-rem" title="Removed compared to baseline run">
                    −
                  </span>
                  <span className="sc-ticker">{ticker}</span>
                </div>
                <span className="sc-name">Removed from baseline run</span>
              </td>
              {columns.map((col) => (
                <td key={col} className={numericCols.has(col) ? 'sc-num sc-status' : 'sc-text-cell sc-status'}>
                  —
                </td>
              ))}
              <td className="sc-cite-col">
                <span className="sc-status">—</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && removedTickers.length === 0 && !loading && <p className="sc-empty">{empty}</p>}
    </div>
  )
}
