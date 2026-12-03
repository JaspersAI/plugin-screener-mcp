import type { ReactElement } from 'react'
import { formatElapsed, type PlanStepInfo, type StepDetailPayload, type StepInstance } from './screener'

interface Props {
  step: PlanStepInfo
  detail: StepDetailPayload | null
  /** The clock a running step's time is counted against, ticking while the run is active. */
  now: number
}

function instanceState(instance: StepInstance): string {
  if (instance.status === 'running') {
    const tools = instance.tool_calls === 1 ? '1 search' : `${instance.tool_calls} searches`
    return instance.tool_calls > 0 ? `reading · ${tools}${instance.last_tool ? `, last ${instance.last_tool}` : ''}` : 'reading'
  }
  if (instance.status === 'succeeded') return 'done'
  return instance.status
}

/** What a step was asked (its question or query) and, for an agent step, each company it reads. */
export function StepActivity({ step, detail, now }: Props): ReactElement | null {
  if (!detail || (!detail.description && detail.instances.length === 0)) return null
  return (
    <section className="sc-activity" aria-label={`${step.label} activity`}>
      {detail.description && <p className="sc-activity-desc">{detail.description}</p>}
      {detail.instances.length > 0 && (
        <ul className="sc-activity-list">
          {detail.instances.map((instance) => (
            <li key={instance.key} className={`sc-activity-item sc-activity-${instance.status}`}>
              <span className="sc-activity-company">{instance.company}</span>
              <span className="sc-activity-state">{instanceState(instance)}</span>
              <span className="sc-activity-time">
                {formatElapsed(instance.started_at, instance.finished_at, now) ?? ''}
              </span>
              <span className="sc-activity-cost">{instance.cost_usd > 0 ? `$${instance.cost_usd.toFixed(3)}` : ''}</span>
              <span className="sc-activity-note" title={instance.note ?? undefined}>
                {instance.note ?? ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
