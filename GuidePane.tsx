import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import {
  extractPlanSummary,
  type GuideSkillInfo,
  type GuideStep,
  type RevisionRecord,
  type TurnRecord,
} from './screener'

interface Props {
  skills: GuideSkillInfo[]
  activeSkill: string | null
  onToggleSkill: (skillId: string | null) => void
  revision: RevisionRecord | null
  turns: TurnRecord[]
  /** What each turn's Guide did, step by step, as far as this view has followed it. */
  stepsByTurn: Record<string, GuideStep[]>
  /** The turn the Guide is working on, if any. */
  workingTurnId: string | null
  busyAction: string | null
  onSendGuide: (message: string) => void
  /** Change the plan and run it. */
  onSendEdit: (instruction: string) => void
}

export function GuidePane({
  skills,
  activeSkill,
  onToggleSkill,
  revision,
  turns,
  stepsByTurn,
  workingTurnId,
  busyAction,
  onSendGuide,
  onSendEdit,
}: Props): ReactElement {
  const [mode, setMode] = useState<'guide' | 'edit'>('guide')
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const plan = extractPlanSummary(revision)
  const effectiveMode = revision ? mode : 'guide'
  const isBusy = busyAction !== null || workingTurnId !== null
  const stepCount = Object.values(stepsByTurn).reduce((n, steps) => n + steps.length, 0)

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [turns.length, stepCount])

  function submit(): void {
    const cleaned = draft.trim()
    if (!cleaned || isBusy) return
    setDraft('')
    if (effectiveMode === 'edit' && revision) {
      onSendEdit(cleaned)
    } else {
      onSendGuide(cleaned)
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <aside className="sc-guide" aria-label="Screening Guide">
      <div className="sc-guide-head">
        <span className="sc-guide-title">Guide</span>
        {revision && <span className="sc-badge">v{revision.version} · {revision.lifecycle_status}</span>}
      </div>

      {skills.length > 0 && (
        <div className="sc-guide-section">
          <div className="sc-label">Guide skills</div>
          <div className="sc-skill-list">
            {skills.map((skill) => {
              const selected = activeSkill === skill.id
              return (
                <button
                  key={skill.id}
                  type="button"
                  className={selected ? 'sc-skill-pill sc-on' : 'sc-skill-pill'}
                  title={skill.description || skill.name}
                  onClick={() => onToggleSkill(selected ? null : skill.id)}
                >
                  {skill.name}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {plan && (
        <div className="sc-guide-section sc-plan">
          <div className="sc-plan-head">
            <span className="sc-label" style={{ marginBottom: 0 }}>
              Plan
            </span>
            {revision && revision.reused_step_ids.length > 0 && (
              <span className="sc-badge sc-badge-reused">
                {revision.reused_step_ids.length} reused
              </span>
            )}
          </div>
          {plan.title && <div className="sc-plan-title">{plan.title}</div>}
          {plan.universe.length > 0 && (
            <div className="sc-plan-group">
              {plan.universe.map((item) => (
                <span key={item} className="sc-chip sc-plan-chip">
                  {item}
                </span>
              ))}
            </div>
          )}
          {plan.quantFilters.length > 0 && (
            <ul className="sc-plan-list">
              {plan.quantFilters.map((flt, idx) => (
                <li key={`${flt}-${idx}`}>{flt}</li>
              ))}
            </ul>
          )}
          {plan.qualColumns.length > 0 && (
            <div className="sc-plan-qual">
              <div className="sc-label">Qualitative columns</div>
              <ul className="sc-plan-list">
                {plan.qualColumns.map((col) => (
                  <li key={col.id} title={col.question}>
                    <strong>{col.label}:</strong> {col.question}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="sc-turns" ref={scrollRef}>
        {turns.length === 0 && (
          <div className="sc-turn-empty">
            Describe a US equity screen in plain English. The Guide plans it and runs it, and each step shows above the
            results as it runs.
          </div>
        )}
        {turns.map((turn) => (
          <div key={turn.turn_id} className="sc-turn">
            {turn.user_message && <div className="sc-turn-user">{turn.user_message}</div>}
            {turn.activated_skills.length > 0 && (
              <div className="sc-turn-skills">
                {turn.activated_skills.map((skill) => (
                  <span key={skill} className="sc-badge">
                    skill: {skill}
                  </span>
                ))}
              </div>
            )}
            <TurnSteps steps={stepsByTurn[turn.turn_id] ?? []} working={turn.turn_id === workingTurnId} />
            {turn.status !== 'running' && turn.message && <div className="sc-turn-reply">{turn.message}</div>}
            {turn.error && <div className="sc-error">{turn.error}</div>}
          </div>
        ))}
        {busyAction && (
          <div className="sc-turn sc-turn-working">
            <span className="sc-status">{busyAction}</span>
          </div>
        )}
      </div>

      <div className="sc-composer">
        <div className="sc-mode-row">
          <button
            type="button"
            className={effectiveMode === 'guide' ? 'sc-btn sc-toggle sc-on' : 'sc-btn sc-toggle'}
            onClick={() => setMode('guide')}
          >
            Guide chat
          </button>
          <button
            type="button"
            className={effectiveMode === 'edit' ? 'sc-btn sc-toggle sc-on' : 'sc-btn sc-toggle'}
            disabled={!revision}
            title={
              revision ? 'Change the plan and run it, reusing the steps that did not change.' : 'Start a screen first.'
            }
            onClick={() => setMode('edit')}
          >
            Edit plan
          </button>
        </div>
        <div className="sc-composer-box">
          <textarea
            className="sc-input sc-textarea"
            rows={2}
            value={draft}
            disabled={isBusy}
            placeholder={
              effectiveMode === 'edit'
                ? 'Tighten filters, add columns, or change qualitative criteria…'
                : 'e.g. US tech companies with revenue > $500M and insider ownership >= 10%'
            }
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button type="button" className="sc-btn sc-primary" disabled={isBusy || !draft.trim()} onClick={submit}>
            {effectiveMode === 'edit' ? 'Edit and run' : 'Send'}
          </button>
        </div>
      </div>
    </aside>
  )
}

/**
 * A turn's steps as the Guide reported them. A bare "Thinking" only marks a model round begun, so it shows only
 * while it is the latest step of the working turn; the reasoning summary that follows it says more.
 */
function TurnSteps({ steps, working }: { steps: GuideStep[]; working: boolean }): ReactElement | null {
  const shown = steps.filter((step, idx) => step.kind !== 'thinking' || (working && idx === steps.length - 1))
  if (shown.length === 0 && !working) return null
  return (
    <ol className="sc-turn-steps">
      {shown.map((step, idx) => {
        const live = working && idx === shown.length - 1
        const [mark, symbol] =
          step.kind === 'error'
            ? ['sc-step-mark sc-mark-error', '×']
            : live
              ? ['sc-step-mark sc-mark-working', '']
              : step.kind === 'step'
                ? ['sc-step-mark sc-mark-done', '✓']
                : ['sc-step-mark', '']
        return (
          <li key={step.seq} className={`sc-turn-step sc-turn-step-${step.kind}`}>
            <span className={mark} aria-hidden="true">
              {symbol}
            </span>
            <span>{step.kind === 'thinking' ? 'Thinking…' : step.text}</span>
          </li>
        )
      })}
      {working && shown.length === 0 && (
        <li className="sc-turn-step">
          <span className="sc-step-mark sc-mark-working" aria-hidden="true" />
          <span>Starting…</span>
        </li>
      )}
    </ol>
  )
}
