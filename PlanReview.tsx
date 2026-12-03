import { useState, type ReactElement } from 'react'
import { StepFields } from './PlanEditor'
import { SqlReader } from './SqlReader'
import {
  isReusedOnly,
  nameOf,
  sameSteps,
  stepId,
  stepNames,
  stepOp,
  stepRefs,
  stepSummary,
  withParam,
  type Step,
} from './steps'

interface Props {
  title: string | null
  /** The Guide's presentation of the plan, in its words. */
  guideText: string
  /** The plan's steps, as the Guide wrote them. */
  saved: Step[]
  /** Whether a plan can run now: nothing else is planning or running. */
  canRun: boolean
  /** Run the edited steps, or the plan as the Guide wrote it when null. */
  onRun: (edited: Step[] | null) => void
}

function FlowStep({
  step,
  index,
  names,
  onChange,
  onRemove,
}: {
  step: Step
  index: number
  names: ReadonlyMap<string, string>
  onChange: (step: Step) => void
  onRemove: () => void
}): ReactElement {
  const [editing, setEditing] = useState(false)
  const [asJson, setAsJson] = useState(false)
  const reused = isReusedOnly(step)
  const op = stepOp(step)
  const summary = stepSummary(step)
  const refs = stepRefs(step)
  const name = `step ${index + 1}`

  return (
    <li className={`sc-flow-step${op === 'agent' ? ' sc-flow-agent' : ''}${reused ? ' sc-flow-reused' : ''}`}>
      <span className="sc-flow-n" aria-hidden="true" title={stepId(step)}>
        {index + 1}
      </span>
      <div className="sc-flow-card">
        <div className="sc-flow-head">
          <span className="sc-flow-what">{summary.what}</span>
          <span className="sc-step-op">{reused ? 'ran earlier' : op}</span>
          {!reused && (
            <span className="sc-flow-tools">
              {editing && (
                <button
                  type="button"
                  className={`sc-icon-btn${asJson ? ' sc-on' : ''}`}
                  aria-pressed={asJson}
                  onClick={() => setAsJson(!asJson)}
                >
                  JSON
                </button>
              )}
              <button
                type="button"
                className={`sc-icon-btn${editing ? ' sc-on' : ''}`}
                aria-pressed={editing}
                onClick={() => setEditing(!editing)}
              >
                {editing ? 'Done' : 'Edit'}
              </button>
              <button type="button" className="sc-icon-btn" aria-label={`Remove ${name}`} onClick={onRemove}>
                ×
              </button>
            </span>
          )}
        </div>
        {editing ? (
          <StepFields step={step} asJson={asJson} names={names} onChange={onChange} />
        ) : (
          <>
            {summary.detail &&
              (summary.detailIsCode ? (
                <SqlReader
                  sql={summary.detail}
                  names={names}
                  onChange={(sql) => onChange(withParam(step, 'sql', sql))}
                />
              ) : (
                <p className="sc-flow-detail">{summary.detail}</p>
              ))}
            {(summary.facts.length > 0 || refs.length > 0) && (
              <div className="sc-flow-facts">
                {refs.length > 0 && (
                  <span className="sc-fact">
                    <span className="sc-fact-name">from</span> {refs.map((ref) => nameOf(names, ref)).join(', ')}
                  </span>
                )}
                {summary.facts.map(([key, value]) => (
                  <span key={key} className="sc-fact">
                    <span className="sc-fact-name">{key}</span> {value}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </li>
  )
}

/** The Guide's plan before it runs: each step as a card in order, to read, change in place, and run. */
export function PlanReview({ title, guideText, saved, canRun, onRun }: Props): ReactElement {
  const [steps, setSteps] = useState<Step[]>(saved)
  const [undos, setUndos] = useState(0)
  const changed = !sameSteps(steps, saved)
  const names = stepNames(steps)

  return (
    <section className="sc-review" aria-label="The plan, waiting to run">
      <div className="sc-review-scroll">
        <div className="sc-label">
          Plan · {steps.length} {steps.length === 1 ? 'step' : 'steps'} · not run yet
        </div>
        {title && <h2 className="sc-review-title">{title}</h2>}
        {guideText && <p className="sc-review-guide">{guideText}</p>}
        <ol className="sc-flow" key={undos}>
          {steps.map((step, idx) => (
            <FlowStep
              key={`${idx}:${stepId(step)}`}
              step={step}
              index={idx}
              names={names}
              onChange={(next) => setSteps(steps.map((s, i) => (i === idx ? next : s)))}
              onRemove={() => setSteps(steps.filter((_, i) => i !== idx))}
            />
          ))}
        </ol>
      </div>
      <div className="sc-review-foot">
        <button
          type="button"
          className="sc-btn sc-primary sc-run"
          disabled={!canRun || steps.length === 0}
          onClick={() => onRun(changed ? steps : null)}
        >
          {changed ? 'Run with changes' : 'Run'}
        </button>
        {changed && (
          <button
            type="button"
            className="sc-btn"
            onClick={() => {
              setSteps(saved)
              setUndos((n) => n + 1)
            }}
          >
            Undo changes
          </button>
        )}
        <span className="sc-status">
          {changed ? 'Changed here' : 'Edit a step here, or tell the room’s chat what to change.'}
        </span>
      </div>
    </section>
  )
}
