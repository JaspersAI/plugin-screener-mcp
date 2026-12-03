import { useEffect, useRef, type ReactElement } from 'react'
import { formatElapsed } from './screener'

/** One line of a card's stream: when, and what, in a short sentence. */
export interface CardLine {
  key: string
  at: string | null
  text: string
  tone: 'plan' | 'thinking' | 'thought' | 'tool' | 'stage' | 'error' | 'done'
}

/** One worker as a card: the planning, a company a step reads, or a step working on its own. */
export interface WorkCard {
  key: string
  /** The company's ticker, the step's name, or Plan. */
  title: string
  /** The step it works for, when the title is a company. */
  step: string | null
  /** What it is doing now, while it works: its latest action. */
  doing: string | null
  state: 'working' | 'done' | 'failed'
  /** How it ended, once it has: "found, verified". */
  result: string | null
  from: string | null
  to: string | null
  lines: CardLine[]
  /** How far a step working through items has come. */
  progress: { phase: string; done: number; total: number } | null
}

const MARK: Record<WorkCard['state'], string> = { working: '', done: '✓', failed: '×' }

function clock(at: string | null): string {
  if (!at) return ''
  const t = new Date(at)
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleTimeString('en-US', { hour12: false })
}

function n(value: number): string {
  return value.toLocaleString('en-US')
}

function Card({ card, now }: { card: WorkCard; now: number }): ReactElement {
  const streamRef = useRef<HTMLOListElement | null>(null)
  // Whether the stream follows its newest line: it does until a person scrolls up to read, and again once they
  // scroll back to the bottom. Read before new lines land, so a batch of them never reads as scrolled away.
  const following = useRef(true)
  const lastKey = card.lines.at(-1)?.key

  useEffect(() => {
    const el = streamRef.current
    if (el && following.current) el.scrollTop = el.scrollHeight
  }, [lastKey])

  const elapsed = formatElapsed(card.from, card.state === 'working' ? null : card.to, now)
  return (
    <li className={`sc-wcard sc-wcard-${card.state}`}>
      <div className="sc-wcard-head">
        <span className="sc-card-mark" aria-hidden="true">
          {MARK[card.state]}
        </span>
        <span className="sc-wcard-title" title={card.step ?? undefined}>
          {card.title}
        </span>
        <span className="sc-wcard-doing" title={card.result ?? card.doing ?? undefined}>
          {card.state === 'working' ? card.doing : card.result}
        </span>
        <span className="sc-wcard-time">{elapsed}</span>
      </div>
      {card.progress && (
        <div className="sc-wcard-progress">
          <div className="sc-card-bar" aria-hidden="true">
            <div
              className="sc-bar-done"
              style={{ width: `${card.progress.total > 0 ? (card.progress.done / card.progress.total) * 100 : 0}%` }}
            />
          </div>
          <span>
            {card.progress.phase} {n(card.progress.done)} of {n(card.progress.total)}
          </span>
        </div>
      )}
      <ol
        className="sc-wcard-stream"
        ref={streamRef}
        onScroll={(event) => {
          const el = event.currentTarget
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8
        }}
      >
        {card.lines.map((line) => (
          <li key={line.key} className={`sc-wline sc-wline-${line.tone}`}>
            <span className="sc-wline-time">{clock(line.at)}</span>
            <span className="sc-wline-text">{line.text}</span>
          </li>
        ))}
      </ol>
    </li>
  )
}

/** Every worker of the screen as a card with its own stream: the ones working first, then the ones done. */
export function WorkCards({ cards, now }: { cards: WorkCard[]; now: number }): ReactElement {
  const working = cards.filter((c) => c.state === 'working').length
  return (
    <section className="sc-work" aria-label="What the screen is doing">
      <div className="sc-label">
        {working > 0 ? `Working · ${working}` : 'Waiting for the next step'}
        {cards.length > working ? ` · ${cards.length - working} done` : ''}
      </div>
      <ol className="sc-wcards">
        {cards.map((card) => (
          <Card key={card.key} card={card} now={now} />
        ))}
      </ol>
    </section>
  )
}
