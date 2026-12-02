import type { ReactElement } from 'react'
import { formatElapsed, type PlanStepInfo, type RunRecord, type StepStatus } from './screener'

interface Props {
  /** The plan's steps in order, each with what the run has reported of it. */
  steps: PlanStepInfo[]
  run: RunRecord | null
  /** The clock a running step's time is counted against. */
  now: number
  inspectStepId: string | null
  onInspectStep: (stepId: string | null) => void
}

function markClass(status: StepStatus): string {
  if (status === 'succeeded') return 'sc-step-mark sc-mark-done'
  if (status === 'running') return 'sc-step-mark sc-mark-working'
  if (status === 'failed' || status === 'cancelled') return 'sc-step-mark sc-mark-error'
  if (status === 'partial') return 'sc-step-mark sc-mark-partial'
  return 'sc-step-mark sc-mark-pending'
}

function markSymbol(status: StepStatus): string {
  if (status === 'succeeded') return '✓'
  if (status === 'failed' || status === 'cancelled') return '×'
  if (status === 'partial') return '!'
  return ''
}

export function Funnel({ steps, run, now, inspectStepId, onInspectStep }: Props): ReactElement | null {
  if (steps.length === 0 && !run) return null

  const totalCost = run ? run.spent_usd : steps.reduce((sum, step) => sum + step.cost_usd, 0)

  return (
    <div className="sc-funnel-bar" aria-label="Plan steps">
      <ol className="sc-funnel-steps">
        {steps.map((step) => {
          const active = inspectStepId === step.step_id
          const counted =
            step.type === 'agent' && step.total > 1
              ? `${step.succeeded}/${step.total}`
              : step.row_count !== null
                ? step.row_count.toLocaleString('en-US')
                : null
          const elapsed = step.status === 'running' ? formatElapsed(step.started_at, null, now) : null
          const progressText = [counted, elapsed].filter(Boolean).join(' · ') || null
          const className = [
            'sc-step-pill',
            active ? 'sc-step-pill-active' : '',
            step.status === 'pending' ? 'sc-step-pill-pending' : '',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <li key={step.step_id}>
              <button
                type="button"
                className={className}
                // A step's rows come from a run: a plan not yet run has none to show.
                disabled={!run}
                title={`${step.label} (${step.step_id}): ${step.reused ? 'reused' : step.status}`}
                onClick={() => onInspectStep(active ? null : step.step_id)}
              >
                <span className={markClass(step.status)} aria-hidden="true">
                  {markSymbol(step.status)}
                </span>
                <span className="sc-step-pill-label">{step.label}</span>
                {progressText !== null && <span className="sc-step-pill-count">{progressText}</span>}
                {step.reused && <span className="sc-reused-tag">reused</span>}
              </button>
            </li>
          )
        })}
        {steps.length === 0 && run && <li className="sc-status">Run {run.status}</li>}
      </ol>

      <div className="sc-funnel-right">
        {inspectStepId && (
          <button type="button" className="sc-btn sc-primary" onClick={() => onInspectStep(null)}>
            Back to final results
          </button>
        )}
        {totalCost > 0 && <span className="sc-spend">${totalCost.toFixed(2)} spent</span>}
      </div>
    </div>
  )
}
