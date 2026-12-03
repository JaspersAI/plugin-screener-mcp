import { useEffect, useRef, type ReactElement } from 'react'
import { formatElapsed, type ActivityLine } from './screener'

interface Props {
  lines: ActivityLine[]
  /** The clock a live line's time is counted against, ticking while anything is live. */
  now: number
  inspectStepId: string | null
  onInspectStep: (stepId: string | null) => void
  spentUsd: number
}

const MARK: Record<ActivityLine['state'], string> = { pending: '·', live: '', done: '✓', error: '×' }

/** What the screen is doing, a short sentence a step: planning as it goes, then each step of the run. */
export function ActivityLog({ lines, now, inspectStepId, onInspectStep, spentUsd }: Props): ReactElement | null {
  const listRef = useRef<HTMLOListElement | null>(null)
  const live = lines.some((line) => line.state === 'live')
  const lastKey = lines.at(-1)?.key

  // A new line comes into view as it is added; a person scrolled back to read stays where they are.
  useEffect(() => {
    const el = listRef.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTop = el.scrollHeight
  }, [lastKey, lines.length])

  if (lines.length === 0) return null
  return (
    <section className="sc-log" aria-label="What the screen is doing" aria-live="polite">
      {live && <div className="sc-log-bar" aria-hidden="true" />}
      <ol className="sc-log-lines" ref={listRef}>
        {lines.map((line) => {
          const time = formatElapsed(line.from, line.to, now)
          const open = line.stepId !== null && inspectStepId === line.stepId
          const text = line.stepId ? (
            <button
              type="button"
              className="sc-log-text sc-log-step"
              title={open ? 'Back to the final results' : 'Show the companies this step passed'}
              onClick={() => onInspectStep(open ? null : line.stepId)}
            >
              {line.text}
            </button>
          ) : (
            <span className="sc-log-text" title={line.text}>
              {line.text}
            </span>
          )
          return (
            <li key={line.key} className={`sc-log-line sc-log-${line.state}${open ? ' sc-log-open' : ''}`}>
              <span className="sc-log-mark" aria-hidden="true">
                {MARK[line.state]}
              </span>
              {text}
              <span className="sc-log-time">{line.state === 'pending' ? '' : (time ?? '')}</span>
              <span className="sc-log-cost">{line.cost_usd > 0 ? `$${line.cost_usd.toFixed(2)}` : ''}</span>
            </li>
          )
        })}
      </ol>
      {(inspectStepId || spentUsd > 0) && (
        <div className="sc-log-foot">
          {inspectStepId && (
            <button type="button" className="sc-btn sc-primary" onClick={() => onInspectStep(null)}>
              Back to final results
            </button>
          )}
          {spentUsd > 0 && <span className="sc-spend">${spentUsd.toFixed(2)} spent</span>}
        </div>
      )}
    </section>
  )
}
