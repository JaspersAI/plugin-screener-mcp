import { useEffect, useRef, type ReactElement } from 'react'
import { formatElapsed } from './screener'

/** One line of what happened: when, who did it (a step and the company it reads), and what, in a short sentence. */
export interface FeedLine {
  key: string
  at: string | null
  who: string
  text: string
  tone: 'plan' | 'thinking' | 'thought' | 'tool' | 'stage' | 'error' | 'done'
}

interface Props {
  /** What each worker is on right now: the Guide while it plans, each company an agent reads. */
  working: FeedLine[]
  feed: FeedLine[]
  now: number
}

function clock(at: string | null): string {
  if (!at) return ''
  const t = new Date(at)
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleTimeString('en-US', { hour12: false })
}

/** Who is working on what right now, then everything done so far, newest at the bottom. */
export function LivePanel({ working, feed, now }: Props): ReactElement {
  const feedRef = useRef<HTMLOListElement | null>(null)
  const lastKey = feed.at(-1)?.key

  // A new line comes into view as it is added; a person scrolled back to read stays where they are.
  useEffect(() => {
    const el = feedRef.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight
  }, [lastKey])

  return (
    <section className="sc-live" aria-label="What the screen is doing">
      <div className="sc-live-now">
        <div className="sc-label">Working now{working.length > 0 ? ` · ${working.length}` : ''}</div>
        {working.length === 0 ? (
          <div className="sc-live-empty">Waiting for the next step to start.</div>
        ) : (
          <ul className="sc-now-list">
            {working.map((line) => (
              <li key={line.key} className="sc-now-row">
                <span className="sc-now-who">{line.who}</span>
                <span className="sc-now-text" title={line.text}>
                  {line.text}
                </span>
                <span className="sc-now-time">{formatElapsed(line.at, null, now) ?? ''}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="sc-live-feed">
        <div className="sc-label">Activity</div>
        <ol className="sc-feed" ref={feedRef}>
          {feed.map((line) => (
            <li key={line.key} className={`sc-feed-line sc-feed-${line.tone}`}>
              <span className="sc-feed-time">{clock(line.at)}</span>
              <span className="sc-feed-who">{line.who}</span>
              <span className="sc-feed-text">{line.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
