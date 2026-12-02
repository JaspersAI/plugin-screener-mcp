import type { ReactElement } from 'react'
import { stepLabel, type PlanStepInfo, type RunRecord, type StepStatus } from './screener'

interface Props {
  steps: PlanStepInfo[]
  run: RunRecord | null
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

export function Funnel({ steps, run, inspectStepId, onInspectStep }: Props): ReactElement | null {
  if (steps.length === 0 && !run) return null

  const totalCost = run ? run.spent_usd : steps.reduce((sum, step) => sum + step.cost_usd, 0)
  const costLabel =
    run?.run_kind === 'preview'
      ? '$0.00 preview'
      : totalCost > 0
        ? `$${totalCost.toFixed(2)} spent`
        : run?.run_kind === 'full'
          ? '$0.00 full'
          : null

  return (
    <div className="sc-funnel-bar" aria-label="Execution steps">
      <div className="sc-funnel-steps">
        {steps.map((step) => {
          const active = inspectStepId === step.step_id
          const progressText =
            step.type === 'agent' && step.total > 1
              ? `${step.succeeded}/${step.total}`
              : step.row_count !== null
                ? step.row_count.toLocaleString('en-US')
                : null
          return (
            <button
              key={step.step_id}
              type="button"
              className={active ? 'sc-step-pill sc-step-pill-active' : 'sc-step-pill'}
              title={`Inspect step ${step.step_id} (${step.status})`}
              onClick={() => onInspectStep(active ? null : step.step_id)}
            >
              <span className={markClass(step.status)} aria-hidden="true">
                {markSymbol(step.status)}
              </span>
              <span className="sc-step-pill-label">{stepLabel(step)}</span>
              {progressText !== null && <span className="sc-step-pill-count">{progressText}</span>}
              {step.reused && <span className="sc-reused-tag">reused</span>}
            </button>
          )
        })}
        {steps.length === 0 && run && (
          <span className="sc-status">
            {run.run_kind} run · {run.status}
          </span>
        )}
      </div>

      <div className="sc-funnel-right">
        {inspectStepId && (
          <button type="button" className="sc-btn sc-primary" onClick={() => onInspectStep(null)}>
            Back to final results
          </button>
        )}
        {costLabel && <span className="sc-spend">{costLabel}</span>}
      </div>
    </div>
  )
}
