import type { ReactElement } from 'react'
import { formatElapsed, stepBar, type PlanStepInfo, type StepStatus } from './screener'

/** The card before the run's steps: the plan being written (or checked, or started), and how long it has taken. */
export interface PlanCard {
  state: 'live' | 'done' | 'error'
  /** What planning is doing now, or what it came to. */
  text: string
  from: string | null
  to: string | null
}

interface Props {
  plan: PlanCard | null
  steps: PlanStepInfo[]
  /** How far a step working through items (a filing search, a sweep) has come, by step id. */
  work: Record<string, { phase: string; done: number; total: number }>
  /** The clock a live card's time is counted against. */
  now: number
  inspectStepId: string | null
  onInspectStep: (stepId: string | null) => void
  spentUsd: number
}

const MARK: Record<StepStatus, string> = {
  pending: '',
  running: '',
  succeeded: '✓',
  partial: '!',
  failed: '×',
  cancelled: '×',
}

function n(value: number): string {
  return value.toLocaleString('en-US')
}

/** The step's counts as short facts: how many done, reading, queued, failed, how many companies it passed. */
function stepFacts(step: PlanStepInfo, work: { phase: string; done: number; total: number } | null): string[] {
  const facts: string[] = []
  if (step.status === 'pending') return [step.reused ? 'reused from the last run' : 'waiting']
  if (work && step.status === 'running') facts.push(`${work.phase} ${n(work.done)}/${n(work.total)}`)
  if (step.type === 'agent' && step.total > 0) {
    facts.push(`${n(step.succeeded)}/${n(step.total)} done`)
    if (step.running > 0) facts.push(`${n(step.running)} reading`)
    if (step.pending > 0 && step.status === 'running') facts.push(`${n(step.pending)} queued`)
  } else if (step.status === 'running' && !work) {
    facts.push('working')
  }
  if (step.failed > 0) facts.push(`${n(step.failed)} failed`)
  if (step.row_count !== null && step.status !== 'running') facts.push(`${n(step.row_count)} companies`)
  if (step.reused && step.status === 'succeeded') facts.push('reused')
  return facts
}

function Bar({ done, active, failed, live }: { done: number; active: number; failed: number; live: boolean }): ReactElement {
  return (
    <div className="sc-card-bar" aria-hidden="true">
      <div className="sc-bar-done" style={{ width: `${done * 100}%` }} />
      <div className={live ? 'sc-bar-active sc-bar-live' : 'sc-bar-active'} style={{ width: `${active * 100}%` }} />
      <div className="sc-bar-failed" style={{ width: `${failed * 100}%` }} />
    </div>
  )
}

/** The screen's work as cards in order: the plan, then each step with its counts, time, cost, and a bar. */
export function RunBoard({ plan, steps, work, now, inspectStepId, onInspectStep, spentUsd }: Props): ReactElement | null {
  if (!plan && steps.length === 0) return null
  return (
    <section className="sc-board" aria-label="The screen's steps">
      <ol className="sc-cards">
        {plan && (
          <li className={`sc-card sc-card-${plan.state === 'live' ? 'running' : plan.state === 'error' ? 'failed' : 'succeeded'}`}>
            <div className="sc-card-head">
              <span className="sc-card-mark" aria-hidden="true">
                {plan.state === 'done' ? '✓' : plan.state === 'error' ? '×' : ''}
              </span>
              <span className="sc-card-name">Plan</span>
              <span className="sc-card-time">{formatElapsed(plan.from, plan.to, now) ?? ''}</span>
            </div>
            <div className="sc-card-desc" title={plan.text}>
              {plan.text}
            </div>
            <Bar done={plan.state === 'live' ? 0 : 1} active={plan.state === 'live' ? 1 : 0} failed={0} live={plan.state === 'live'} />
          </li>
        )}
        {steps.map((step, idx) => {
          const stepWork = work[step.step_id] ?? null
          const bar = stepBar(step, stepWork)
          const open = inspectStepId === step.step_id
          const time = formatElapsed(step.started_at, step.status === 'running' ? null : step.finished_at, now)
          return (
            <li key={step.step_id} className={`sc-card sc-card-${step.status}${open ? ' sc-card-open' : ''}`}>
              <button
                type="button"
                className="sc-card-button"
                title={open ? 'Back to the final results' : 'Show what this step found'}
                onClick={() => onInspectStep(open ? null : step.step_id)}
              >
                <div className="sc-card-head">
                  <span className="sc-card-mark" aria-hidden="true">
                    {MARK[step.status]}
                  </span>
                  <span className="sc-card-name">
                    {idx + 1}. {step.label}
                  </span>
                  <span className="sc-card-time">
                    {step.status === 'pending' ? '' : (time ?? '')}
                    {step.cost_usd > 0 ? ` · $${step.cost_usd.toFixed(2)}` : ''}
                  </span>
                </div>
                <div className="sc-card-facts">{stepFacts(step, stepWork).join(' · ')}</div>
                {step.description && (
                  <div className="sc-card-desc" title={step.description}>
                    {step.description}
                  </div>
                )}
                <Bar {...bar} live={step.status === 'running'} />
              </button>
            </li>
          )
        })}
      </ol>
      {(inspectStepId || spentUsd > 0) && (
        <div className="sc-board-foot">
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
