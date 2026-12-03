import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import {
  useBridge,
  useData,
  usePanelState,
  usePublish,
  usePublishText,
  type Bridge,
  type PanelRef,
} from '@jaspers-ai/sdk'
import { EvidencePane, type ResolvedLocatorState } from './Evidence'
import { WorkCards, type CardLine, type WorkCard } from './WorkCards'
import { RunBoard, type PlanCard } from './RunBoard'
import { draftForRun, draftOf, nameOf, planForRun, planOf, planPublishText, stepNames, type Step } from './steps'
import { PlanEditor } from './PlanEditor'
import { PlanReview } from './PlanReview'
import { StepActivity } from './StepActivity'
import { Table } from './Table'
import {
  citationPublishText,
  coreActivity,
  emptyRunActivity,
  foldRunActivity,
  streamLines,
  workerDoing,
  workerResult,
  eventsTouchRun,
  extractRowLocators,
  fitOutput,
  followTurn,
  inferColumns,
  isActiveRunStatus,
  isRunLifecycleEvent,
  isTerminalRunStatus,
  latestGuideLine,
  mergeStepProgress,
  newTurnFollow,
  parseCitationPassage,
  parseGuideResponse,
  parseResultsPayload,
  parseRevisionRecord,
  parseRunRecord,
  parseRunResult,
  parseRunStatusPayload,
  parseSessionEvents,
  parseSessionSnapshot,
  parseStepDetailPayload,
  planSteps,
  stepLabel,
  type RunActivity,
  type CitationPassage,
  type GuideStep,
  type PlanStepInfo,
  type PublishedCitationItem,
  type ResultsPayload,
  type RevisionRecord,
  type RowData,
  type RunRecord,
  type SessionRecord,
  type SessionSnapshot,
  type SortSpec,
  type State,
  type StepDetailPayload,
  type TurnFollow,
  type TurnRecord,
} from './screener'
import './styles.css'

const CONNECTION_ID = 'screener-mcp/jaspers'
const PAGE_SIZE = 100
/** How often a running step's companies are read again while it is shown. */
const STEP_READ_EVERY_MS = 3000
// A Guide turn and a run report a step every few seconds; read the session's events often enough that each shows
// as it happens.
const EVENTS_POLL_MS = 1200
// A run's status is read again when its events say it changed; this is for when its events stop coming.
const RUN_FALLBACK_MS = 5000
const GUIDE_STEP_MAX_CHARS = 280
const EVENTS_PAGE = 200
const MAX_AUTO_CITATIONS = 12
const EMPTY_ROWS: RowData[] = []

async function callSource(
  bridge: Bridge,
  source: string,
  args: Record<string, unknown>,
  options?: { fresh?: boolean },
): Promise<Record<string, unknown>> {
  const result = await bridge.runSource(source, args, options)
  if (result.kind === 'dataset') {
    const rows = await bridge.datasetRows(result.datasetId)
    return parseRunResult(result, rows)
  }
  return parseRunResult(result)
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function upsertById<T>(items: readonly T[], next: T, getId: (item: T) => string, prepend = true): T[] {
  const targetId = getId(next)
  const idx = items.findIndex((item) => getId(item) === targetId)
  if (idx >= 0) {
    const copy = [...items]
    copy[idx] = next
    return copy
  }
  return prepend ? [next, ...items] : [...items, next]
}

export function ScreenerView({ panel }: { panel: PanelRef }): ReactElement {
  const state = useData(`workspaces/${panel.workspaceId}/panels/${panel.id}/state`) as Partial<State> | undefined
  if (state === undefined) {
    return (
      <div className="sc-root">
        <div className="sc-bar sc-top">
          <span className="sc-status">Loading…</span>
        </div>
      </div>
    )
  }
  return <Screener panel={panel} initial={state} />
}

function Screener({ panel, initial }: { panel: PanelRef; initial: Partial<State> }): ReactElement {
  const bridge = useBridge()
  const ref = useMemo(() => ({ id: panel.id, workspaceId: panel.workspaceId }), [panel.id, panel.workspaceId])

  const [prompt, setPrompt] = usePanelState<string>(panel, 'prompt', initial.prompt ?? '')
  const [guideSkill] = usePanelState<string | null>(panel, 'guideSkill', initial.guideSkill ?? null)
  const [sessionId, setSessionId] = usePanelState<string | null>(panel, 'sessionId', initial.sessionId ?? null)
  const [revisionId, setRevisionId] = usePanelState<string | null>(panel, 'revisionId', initial.revisionId ?? null)
  const [runId, setRunId] = usePanelState<string | null>(panel, 'runId', initial.runId ?? null)
  const [diffAgainstRunId, setDiffAgainstRunId] = usePanelState<string | null>(
    panel,
    'diffAgainstRunId',
    initial.diffAgainstRunId ?? null,
  )
  const [inspectStepId, setInspectStepId] = usePanelState<string | null>(
    panel,
    'inspectStepId',
    initial.inspectStepId ?? null,
  )
  const [sort, setSort] = usePanelState<SortSpec | null>(panel, 'sort', initial.sort ?? null)
  const [page, setPage] = usePanelState<number>(panel, 'page', initial.page ?? 0)
  const [openTicker, setOpenTicker] = usePanelState<string>(panel, 'openTicker', initial.openTicker ?? '')
  const [openLocator, setOpenLocator] = usePanelState<string>(panel, 'openLocator', initial.openLocator ?? '')
  const [editorOpen, setEditorOpen] = usePanelState<boolean>(panel, 'planShown', initial.planShown ?? false)

  const connections = useData('connections') as Record<string, { status?: string; error?: string | null }> | undefined
  const conn = connections?.[CONNECTION_ID]
  const connStatus = conn?.status ?? null
  const connBlocked =
    connStatus === 'needs-sign-in' ||
    connStatus === 'needs-auth' ||
    connStatus === 'error' ||
    connStatus === 'connecting'
  const connReady = !connBlocked

  const [session, setSession] = useState<SessionRecord | null>(null)
  const [revisions, setRevisions] = useState<RevisionRecord[]>([])
  const [runs, setRuns] = useState<RunRecord[]>([])
  const [turns, setTurns] = useState<TurnRecord[]>([])
  // What the latest status read reported of each step, for the run it was read for.
  const [progress, setProgress] = useState<{ runId: string; steps: PlanStepInfo[] } | null>(null)
  const [activatedSkills, setActivatedSkills] = useState<string[]>([])
  const [lastReply, setLastReply] = useState<string>('')
  const [stepsByTurn, setStepsByTurn] = useState<Record<string, GuideStep[]>>({})
  const [workingTurnId, setWorkingTurnId] = useState<string | null>(null)
  // The turn whose planning the panel shows: the latest one it followed.
  const [planTurnId, setPlanTurnId] = useState<string | null>(null)
  // What each run's agents reported as they worked (Core's `agent_activity`), by screen run id.
  const [runActivity, setRunActivity] = useState<Record<string, RunActivity>>({})
  const followRef = useRef<TurnFollow | null>(null)
  // The last session event seq read, for the session it was read in.
  const eventCursorRef = useRef<{ sessionId: string | null; seq: number }>({ sessionId: null, seq: 0 })
  // One run status read at a time: a read asked for while one is out is made once that one is back.
  const statusReadRef = useRef<{ inFlight: boolean; again: boolean; lastAt: number }>({
    inFlight: false,
    again: false,
    lastAt: 0,
  })

  const [resultsPayload, setResultsPayload] = useState<ResultsPayload | null>(null)
  const [resultsLoading, setResultsLoading] = useState<boolean>(false)
  const [resultsNonce, setResultsNonce] = useState<number>(0)
  const [stepDetail, setStepDetail] = useState<StepDetailPayload | null>(null)
  const [stepLoading, setStepLoading] = useState<boolean>(false)
  // Why the shown step could not be read: the step's own, so it goes when another step (or none) is shown.
  const [stepError, setStepError] = useState<{ stepId: string; message: string } | null>(null)

  // What the panel itself is doing (checking a plan, starting a run), and since when.
  const [busy, setBusy] = useState<{ text: string; since: string } | null>(null)
  const setBusyAction = useCallback(
    (text: string | null): void => setBusy(text ? { text, since: new Date().toISOString() } : null),
    [],
  )
  const busyAction = busy?.text ?? null
  const [error, setError] = useState<string | null>(null)

  const citationCacheRef = useRef<Map<string, CitationPassage>>(new Map())
  const [resolvedCitations, setResolvedCitations] = useState<Map<string, ResolvedLocatorState>>(new Map())
  const promptInFlightRef = useRef<boolean>(false)
  const sessionIdRef = useRef<string | null>(sessionId)
  const revisionIdRef = useRef<string | null>(revisionId)
  const runIdRef = useRef<string | null>(runId)
  sessionIdRef.current = sessionId
  revisionIdRef.current = revisionId
  runIdRef.current = runId

  const writeState = useCallback(
    async (patch: Partial<State>): Promise<void> => {
      const current = (await bridge.get(`workspaces/${ref.workspaceId}/panels/${ref.id}/state`)) as
        Partial<State> | undefined
      await bridge.setState(ref, [], { ...current, ...patch })
    },
    [bridge, ref],
  )

  const refreshSession = useCallback(
    async (targetSessionId: string, syncSelection = false): Promise<SessionSnapshot | null> => {
      try {
        const raw = await callSource(bridge, 'screener-mcp/session', { session_id: targetSessionId }, { fresh: true })
        const snap = parseSessionSnapshot(raw)
        if (snap.session) setSession(snap.session)
        setRevisions(snap.revisions)
        setRuns(snap.runs)
        setTurns(snap.turns)
        // Events before the first snapshot of a session are what it already shows.
        if (eventCursorRef.current.sessionId !== targetSessionId) {
          eventCursorRef.current = { sessionId: targetSessionId, seq: snap.last_event_seq }
        }

        const latestTurn = snap.turns.at(-1)
        // A running turn's message is still the user's own; its reply comes when it ends.
        if (latestTurn && latestTurn.status !== 'running') {
          if (latestTurn.message) setLastReply(latestTurn.message)
          if (latestTurn.activated_skills.length > 0) setActivatedSkills(latestTurn.activated_skills)
        }

        if (syncSelection) {
          const curRev = revisionIdRef.current
          const curRun = runIdRef.current
          const pickedRev = curRev ?? snap.session?.latest_revision_id ?? snap.revisions[0]?.revision_id ?? null
          const pickedRun =
            curRun ??
            snap.runs.find((r) => r.revision_id === pickedRev)?.screen_run_id ??
            snap.runs[0]?.screen_run_id ??
            null
          const patch: Partial<State> = {}
          if (pickedRev && pickedRev !== curRev) patch.revisionId = pickedRev
          if (pickedRun && pickedRun !== curRun) patch.runId = pickedRun
          if (Object.keys(patch).length > 0) void writeState(patch)
        }
        return snap
      } catch {
        // Gracefully tolerate missing/unreplicated session restore.
        return null
      }
    },
    [bridge, writeState],
  )

  const startFollowing = useCallback((turnId: string, cursor = 0): void => {
    followRef.current = newTurnFollow(turnId, cursor)
    setStepsByTurn((prev) => ({ ...prev, [turnId]: prev[turnId] ?? [] }))
    setWorkingTurnId(turnId)
    setPlanTurnId(turnId)
  }, [])

  // Restore session snapshot when sessionId is present on mount or changes, and go on following a Guide
  // turn still running in it (one started before the panel was reloaded).
  useEffect(() => {
    if (!connReady || !sessionId) return
    void refreshSession(sessionId, true).then((snap) => {
      const running = snap?.turns.find((t) => t.status === 'running')
      if (running && !followRef.current) startFollowing(running.turn_id)
    })
  }, [connReady, sessionId, refreshSession, startFollowing])

  const activeRevision = useMemo(() => {
    if (revisionId) {
      const found = revisions.find((r) => r.revision_id === revisionId)
      if (found) return found
    }
    return revisions[0] ?? null
  }, [revisions, revisionId])

  const activeRun = useMemo(() => {
    if (runId) {
      const found = runs.find((r) => r.screen_run_id === runId)
      if (found) return found
    }
    return resultsPayload?.run ?? runs[0] ?? null
  }, [runs, runId, resultsPayload?.run])

  const runIsActive = isActiveRunStatus(activeRun?.status)

  const savedSteps = useMemo(() => planOf(activeRevision, revisions), [activeRevision, revisions])

  // The plan's steps, each as the run has reported it so far, named as the plan view names them: step 1, step 2.
  const funnelSteps = useMemo(() => {
    const names = stepNames(savedSteps)
    return mergeStepProgress(planSteps(activeRevision), progress && progress.runId === runId ? progress.steps : []).map(
      (step) => ({ ...step, label: stepLabel(step, nameOf(names, step.step_id)) }),
    )
  }, [activeRevision, progress, runId, savedSteps])

  // Read the panel's run's status (`screen_run_status`): its steps' progress, the run, and its revision. Reads asked
  // for while one is out become one read after it, so a burst of events costs one or two reads.
  const refreshRunStatus = useCallback(async (): Promise<void> => {
    const gate = statusReadRef.current
    if (gate.inFlight) {
      gate.again = true
      return
    }
    gate.inFlight = true
    try {
      do {
        gate.again = false
        const targetSessionId = sessionIdRef.current
        const targetRunId = runIdRef.current
        if (!targetSessionId || !targetRunId) break
        gate.lastAt = Date.now()
        try {
          const raw = await callSource(
            bridge,
            'screener-mcp/run-status',
            { session_id: targetSessionId, screen_run_id: targetRunId },
            { fresh: true },
          )
          if (runIdRef.current !== targetRunId) continue
          const payload = parseRunStatusPayload(raw)
          setProgress({ runId: targetRunId, steps: payload.steps })
          if (payload.revision) {
            const revision = payload.revision
            setRevisions((prev) => upsertById(prev, revision, (r) => r.revision_id))
          }
          if (payload.run) {
            const run = payload.run
            setRuns((prev) => upsertById(prev, run, (r) => r.screen_run_id))
            if (run.error) setError(run.error)
          }
          if (isTerminalRunStatus(payload.run?.status)) setResultsNonce((n) => n + 1)
        } catch (err) {
          if (runIdRef.current === targetRunId) setError(errorMessage(err))
        }
      } while (gate.again)
    } finally {
      gate.inFlight = false
    }
  }, [bridge])

  // Show a run as the panel's: its revision's plan, its steps as they run, then its results.
  const showRun = useCallback(
    (screenRunId: string, targetRevisionId: string | null, patch: Partial<State> = {}): Promise<void> =>
      writeState({
        runId: screenRunId,
        ...(targetRevisionId ? { revisionId: targetRevisionId } : {}),
        inspectStepId: null,
        page: 0,
        ...patch,
      }),
    [writeState],
  )

  // What a finished Guide turn produced: its revision and run become the panel's, its reply the last reply.
  const applyFinishedTurn = useCallback(
    async (targetSessionId: string, turnId: string): Promise<void> => {
      const snap = await refreshSession(targetSessionId, false)
      const turn = snap?.turns.find((t) => t.turn_id === turnId)
      if (!turn) return
      if (turn.status === 'failed') {
        setError(turn.error ?? 'The Guide stopped before it finished.')
        return
      }
      if (turn.message) setLastReply(turn.message)
      if (turn.activated_skills.length > 0) setActivatedSkills(turn.activated_skills)
      if (turn.screen_run_id && turn.screen_run_id !== runIdRef.current) {
        await showRun(turn.screen_run_id, turn.created_revision_id)
      } else if (turn.created_revision_id && turn.created_revision_id !== revisionIdRef.current) {
        await writeState({ revisionId: turn.created_revision_id })
      }
      void refreshRunStatus()
      setResultsNonce((n) => n + 1)
    },
    [refreshRunStatus, refreshSession, showRun, writeState],
  )

  // Start a Guide turn (`screen_guide`). It answers at once; the turn is followed by its events below.
  const handleSendGuide = useCallback(
    async (message: string): Promise<void> => {
      const cleaned = message.trim()
      if (!cleaned) return
      setError(null)
      setBusyAction('Sending the request to the Guide')
      try {
        // The turn's events all come after what this panel had read before it asked.
        const before = sessionId && eventCursorRef.current.sessionId === sessionId ? eventCursorRef.current.seq : 0
        const args: Record<string, unknown> = { message: cleaned }
        if (sessionId) args.session_id = sessionId
        if (guideSkill) args.guide_skill = guideSkill
        const raw = await callSource(bridge, 'screener-mcp/guide', args, { fresh: true })
        const res = parseGuideResponse(raw)
        const nextSessionId = res.session_id ?? sessionId
        if (!res.turn || !nextSessionId) throw new Error('The Guide did not start a turn.')
        const turn = res.turn
        setTurns((prev) => upsertById(prev, turn, (t) => t.turn_id, false))
        if (turn.status === 'running') startFollowing(turn.turn_id, before)
        if (nextSessionId !== sessionId) await writeState({ sessionId: nextSessionId })
        if (turn.status !== 'running') await applyFinishedTurn(nextSessionId, turn.turn_id)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setBusyAction(null)
      }
    },
    [applyFinishedTurn, bridge, guideSkill, sessionId, startFollowing, writeState],
  )

  // Follow the session's events while the Guide works or a run is active. A Guide turn's steps show as it reports
  // them, and the run it starts becomes the panel's at once; each event of the panel's run reads its status again,
  // so every step's status changes on screen as Research Core reports it; a run starting or ending reads the
  // snapshot again; and the turn's result is applied when it ends.
  const followingEvents = workingTurnId !== null || runIsActive
  useEffect(() => {
    if (!connReady || !sessionId || !followingEvents) return
    const targetSessionId = sessionId
    const turnId = workingTurnId
    let live = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const pollOnce = async (): Promise<void> => {
      const follow = turnId ? (followRef.current?.turnId === turnId ? followRef.current : newTurnFollow(turnId)) : null
      const cursor = eventCursorRef.current.sessionId === targetSessionId ? eventCursorRef.current.seq : 0
      try {
        const raw = await callSource(
          bridge,
          'screener-mcp/events',
          { session_id: targetSessionId, after_seq: follow ? follow.cursor : cursor, limit: EVENTS_PAGE },
          { fresh: true },
        )
        if (!live) return
        const events = parseSessionEvents(raw)
        const fresh = events.filter((e) => e.seq > cursor)
        if (fresh.length > 0) eventCursorRef.current = { sessionId: targetSessionId, seq: fresh[fresh.length - 1]!.seq }
        const activity = new Map<string, ReturnType<typeof coreActivity>[]>()
        for (const event of fresh) {
          const runOf = typeof event.payload.screen_run_id === 'string' ? event.payload.screen_run_id : null
          const item = coreActivity(event, runOf)
          if (item && runOf) activity.set(runOf, [...(activity.get(runOf) ?? []), item])
        }
        if (activity.size > 0) {
          setRunActivity((prev) => {
            const next = { ...prev }
            for (const [runOf, items] of activity) {
              next[runOf] = foldRunActivity(
                next[runOf] ?? emptyRunActivity(runOf),
                items.filter((i) => i !== null),
              )
            }
            return next
          })
        }
        if (eventsTouchRun(fresh, runIdRef.current)) void refreshRunStatus()
        if (fresh.some((e) => isRunLifecycleEvent(e.kind))) void refreshSession(targetSessionId, false)
        if (follow) {
          const next = followTurn(follow, events)
          followRef.current = next
          setStepsByTurn((prev) => ({ ...prev, [follow.turnId]: next.steps }))
          if (next.run && next.run.screenRunId !== follow.run?.screenRunId) {
            void showRun(next.run.screenRunId, next.run.revisionId)
          }
          if (next.ended) {
            await applyFinishedTurn(targetSessionId, follow.turnId)
            if (!live) return
            followRef.current = null
            setWorkingTurnId(null)
            return
          }
        }
        // A full page means more is waiting (a long session's earlier events): read on at once.
        if (events.length >= EVENTS_PAGE) {
          timer = setTimeout(() => void pollOnce(), 0)
          return
        }
      } catch {
        // A failed read is tried again on the next tick; the turn and the run go on server-side either way.
      }
      if (live) timer = setTimeout(() => void pollOnce(), EVENTS_POLL_MS)
    }
    void pollOnce()
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
  }, [
    applyFinishedTurn,
    bridge,
    connReady,
    followingEvents,
    refreshRunStatus,
    refreshSession,
    sessionId,
    showRun,
    workingTurnId,
  ])

  // Watch state.prompt: when Terminal's assistant (or initial placement) sets it, clear immediately and submit.
  useEffect(() => {
    const cleaned = prompt.trim()
    // A prompt set while the Guide works waits for the turn to end: a session runs one turn at a time.
    if (!connReady || !cleaned || promptInFlightRef.current || workingTurnId) return
    promptInFlightRef.current = true
    setPrompt('')
    void handleSendGuide(cleaned).finally(() => {
      promptInFlightRef.current = false
    })
  }, [connReady, prompt, setPrompt, handleSendGuide, workingTurnId])

  // Run a revision's plan (`screen_run`): it starts at once, and the panel follows it like any run.
  const startRun = useCallback(
    async (targetSessionId: string, targetRevisionId: string, patch: Partial<State> = {}): Promise<void> => {
      const raw = await callSource(
        bridge,
        'screener-mcp/run',
        { session_id: targetSessionId, revision_id: targetRevisionId },
        { fresh: true },
      )
      const started = parseRunStatusPayload(raw)
      if (started.revision) {
        const revision = started.revision
        setRevisions((prev) => upsertById(prev, revision, (r) => r.revision_id))
      }
      if (started.run) {
        const run = started.run
        setRuns((prev) => upsertById(prev, run, (r) => r.screen_run_id))
      }
      if (!started.screen_run_id) throw new Error('The run did not start.')
      await showRun(started.screen_run_id, targetRevisionId, patch)
    },
    [bridge, showRun],
  )

  // Run the steps as the editor left them: changed steps are saved as a new revision (`screen_edit`) whose custom
  // plan names the steps that did not change by the ids they ran with, so the run reuses them; unchanged steps that
  // have not run run as they are.
  const handleRunSteps = useCallback(
    async (edited: Step[] | null): Promise<void> => {
      if (!sessionId || !activeRevision) return
      setError(null)
      try {
        const steps = edited ? planForRun(savedSteps, edited) : null
        const draft = draftOf(activeRevision)
        if (!steps || !draft) {
          setBusyAction('Starting the run')
          await startRun(sessionId, activeRevision.revision_id)
          return
        }
        setBusyAction('Checking the changed plan')
        const editRaw = await callSource(
          bridge,
          'screener-mcp/edit',
          {
            session_id: sessionId,
            parent_revision_id: activeRevision.revision_id,
            draft_spec: draftForRun(draft, steps),
            ...(runId ? { parent_run_id: runId } : {}),
          },
          { fresh: true },
        )
        const nextRev = parseRevisionRecord(editRaw)
        if (!nextRev) throw new Error('The changed plan was not saved.')
        setRevisions((prev) => upsertById(prev, nextRev, (r) => r.revision_id))
        setBusyAction('Starting the run')
        await startRun(sessionId, nextRev.revision_id, { diffAgainstRunId: runId ?? null })
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setBusyAction(null)
      }
    },
    [activeRevision, bridge, runId, savedSteps, sessionId, setBusyAction, startRun],
  )

  const handleCancelRun = useCallback(async (): Promise<void> => {
    if (!sessionId || !runId) return
    setError(null)
    setBusyAction('Stopping the run')
    try {
      const raw = await callSource(
        bridge,
        'screener-mcp/cancel',
        { session_id: sessionId, screen_run_id: runId },
        { fresh: true },
      )
      const cancelledRun = parseRunRecord(raw.run)
      if (cancelledRun) setRuns((prev) => upsertById(prev, cancelledRun, (r) => r.screen_run_id))
      await refreshSession(sessionId, false)
      void refreshRunStatus()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }, [bridge, refreshRunStatus, refreshSession, runId, sessionId])

  const handleRetryRun = useCallback(async (): Promise<void> => {
    if (!sessionId || !runId) return
    setError(null)
    setBusyAction('Retrying the companies that failed')
    try {
      const raw = await callSource(
        bridge,
        'screener-mcp/retry',
        { session_id: sessionId, screen_run_id: runId },
        { fresh: true },
      )
      const retriedRun = parseRunRecord(raw.run)
      if (retriedRun) setRuns((prev) => upsertById(prev, retriedRun, (r) => r.screen_run_id))
      await refreshSession(sessionId, false)
      void refreshRunStatus()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }, [bridge, refreshRunStatus, refreshSession, runId, sessionId])

  // Read the run's status when the panel's run changes, and again every few seconds while it is active and its
  // events have gone quiet; its events read it as they come (above).
  useEffect(() => {
    if (!connReady || !sessionId || !runId) return
    void refreshRunStatus()
  }, [connReady, sessionId, runId, refreshRunStatus])

  useEffect(() => {
    if (!connReady || !runIsActive) return
    const timer = setInterval(() => {
      if (Date.now() - statusReadRef.current.lastAt >= RUN_FALLBACK_MS) void refreshRunStatus()
    }, RUN_FALLBACK_MS)
    return () => clearInterval(timer)
  }, [connReady, runIsActive, refreshRunStatus])

  // Fetch final cited results (`screen_results`) with server-backed sort, paging, and diff.
  useEffect(() => {
    if (!connReady || !sessionId || !runId || inspectStepId) return
    let live = true
    setResultsLoading(true)
    void (async () => {
      try {
        const args: Record<string, unknown> = {
          session_id: sessionId,
          screen_run_id: runId,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        }
        if (sort) {
          args.sort_by = sort.column
          args.sort_dir = sort.direction
        }
        if (diffAgainstRunId && diffAgainstRunId !== runId) {
          args.diff_against_run_id = diffAgainstRunId
        }
        const raw = await callSource(bridge, 'screener-mcp/results', args, { fresh: true })
        if (!live) return
        const parsed = parseResultsPayload(raw)
        setResultsPayload(parsed)
        if (parsed.run) {
          setRuns((prev) => upsertById(prev, parsed.run!, (r) => r.screen_run_id))
        }
        if (page > 0 && page * PAGE_SIZE >= parsed.total_rows) {
          setPage(0)
        }
      } catch (err) {
        if (!live) return
        const msg = errorMessage(err)
        // While a run is still submitting before core_run_id exists, don't overwrite the view with noise.
        if (!/has no Research Core run|202/.test(msg)) {
          setError(msg)
        }
      } finally {
        if (live) setResultsLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [bridge, connReady, sessionId, runId, inspectStepId, page, sort, diffAgainstRunId, resultsNonce, setPage])

  // A clock for live lines' time, ticking only while something is planning, running, or being done.
  const [now, setNow] = useState<number>(() => Date.now())
  const ticking = runIsActive || workingTurnId !== null || busy !== null
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])

  // The step whose work is shown: the one picked, or while the run is active the one running (an agent read first).
  const shownStep = useMemo(() => {
    if (inspectStepId) return funnelSteps.find((s) => s.step_id === inspectStepId) ?? null
    if (!runIsActive) return null
    const running = funnelSteps.filter((s) => s.status === 'running')
    return running.find((s) => s.type === 'agent') ?? running[0] ?? null
  }, [funnelSteps, inspectStepId, runIsActive])
  const shownStepId = shownStep?.step_id ?? null
  const shownStepRunning = shownStep?.status === 'running'
  const shownStepStatus = shownStep?.status ?? null

  // Read the shown step (`screen_inspect_step`): its rows, and each company an agent step reads. While it runs it is
  // read again every few seconds, so companies move from reading to done as they finish.
  useEffect(() => {
    if (!connReady || !sessionId || !runId || !shownStepId) {
      setStepDetail(null)
      return
    }
    let live = true
    setStepDetail((prev) => (prev?.step_id === shownStepId ? prev : null))
    setStepLoading(true)
    const read = async (): Promise<void> => {
      try {
        const raw = await callSource(
          bridge,
          'screener-mcp/inspect-step',
          {
            session_id: sessionId,
            screen_run_id: runId,
            step_id: shownStepId,
            limit: PAGE_SIZE,
          },
          { fresh: true },
        )
        if (!live) return
        setStepDetail(parseStepDetailPayload(raw))
        setStepError(null)
      } catch (err) {
        if (live) setStepError({ stepId: shownStepId, message: errorMessage(err) })
      } finally {
        if (live) setStepLoading(false)
      }
    }
    void read()
    const timer = shownStepRunning ? setInterval(() => void read(), STEP_READ_EVERY_MS) : null
    return () => {
      live = false
      if (timer) clearInterval(timer)
    }
  }, [bridge, connReady, sessionId, runId, shownStepId, shownStepRunning, shownStepStatus])

  // The plan's card: what the panel itself is doing (checking a changed plan, starting its run), else the latest
  // turn's planning while it is this run's or has found none yet.
  const planTurn = turns.find((t) => t.turn_id === planTurnId) ?? null
  const planTurnRun = followRef.current?.turnId === planTurnId ? (followRef.current?.run?.screenRunId ?? null) : null
  const planRunId = planTurn?.screen_run_id ?? planTurnRun
  const planning = planTurnId !== null && workingTurnId === planTurnId
  const planShown = planTurnId !== null && (planRunId === null || planRunId === runId)
  const planNotes = useMemo(
    () =>
      planTurnId
        ? (stepsByTurn[planTurnId] ?? []).filter((step) => step.kind !== 'thinking' && step.kind !== 'reply')
        : [],
    [planTurnId, stepsByTurn],
  )
  const planCard = useMemo((): PlanCard | null => {
    if (busy) return { state: 'live', text: busy.text, from: busy.since, to: null }
    if (!planShown) return null
    const latest = planNotes.at(-1)
    const from = planTurn?.created_at ?? planNotes[0]?.at ?? null
    if (planning) return { state: 'live', text: latest?.text ?? 'Starting the Guide', from, to: null }
    if (planTurn?.status === 'failed') {
      return {
        state: 'error',
        text: planTurn.error ?? 'The Guide stopped before it finished.',
        from,
        to: planTurn.finished_at,
      }
    }
    return {
      state: 'done',
      text: latest?.text ?? 'Planned',
      from,
      to: planRunId ? (latest?.at ?? null) : (planTurn?.finished_at ?? null),
    }
  }, [busy, planRunId, planShown, planNotes, planTurn, planning])

  // The run's steps show once the run is the one the panel's turn started (or no turn is planning).
  const boardSteps = runId && (!planning || planRunId === runId) ? funnelSteps : planning ? [] : funnelSteps
  const activity = runId ? (runActivity[runId] ?? null) : null
  const stepLabelOf = useMemo(() => new Map(funnelSteps.map((s) => [s.step_id, s.label])), [funnelSteps])

  // Every worker as a card with its own stream: the planning, each company a step reads, and a step working on its
  // own; the ones working first.
  const workCards = useMemo((): WorkCard[] => {
    const cards: WorkCard[] = []
    if (planCard && planShown) {
      cards.push({
        key: 'plan',
        title: 'Plan',
        step: null,
        doing: planCard.text,
        state: planCard.state === 'live' ? 'working' : planCard.state === 'error' ? 'failed' : 'done',
        result: null,
        from: planCard.from,
        to: planCard.to,
        lines: planNotes.map((n) => ({
          key: `g${n.seq}`,
          at: n.at,
          text: n.text,
          tone: n.kind === 'error' ? 'error' : 'plan',
        })),
        progress: null,
      })
    }
    const statusOf = new Map(funnelSteps.map((step) => [step.step_id, step.status]))
    const reporting = new Set<string>()
    for (const worker of Object.values(activity?.workers ?? {})) {
      reporting.add(worker.step_id)
      const stepStatus = statusOf.get(worker.step_id)
      const ended =
        worker.done !== null || (stepStatus !== undefined && stepStatus !== 'running' && stepStatus !== 'pending')
      const failed = worker.done?.status === 'failed' || worker.done?.status === 'error'
      const label = stepLabelOf.get(worker.step_id) ?? worker.step_id
      cards.push({
        key: worker.key,
        title: worker.who || label,
        step: worker.who ? label : null,
        doing: workerDoing(worker),
        state: !ended ? 'working' : failed ? 'failed' : 'done',
        result: workerResult(worker),
        from: worker.lines[0]?.at ?? null,
        to: worker.lines.at(-1)?.at ?? null,
        lines: streamLines(worker.lines).map((a): CardLine => ({
          key: `a${a.seq}`,
          at: a.at,
          text: a.text ?? '',
          tone:
            a.kind === 'tool_error'
              ? 'error'
              : a.kind === 'done' || a.kind === 'thought' || a.kind === 'stage' || a.kind === 'thinking'
                ? a.kind
                : 'tool',
        })),
        progress: activity?.work[worker.step_id] ?? null,
      })
    }
    // A step working on its own that says nothing but how far it has come (a filing search) is a card of its own.
    for (const step of funnelSteps) {
      if (step.status !== 'running' || reporting.has(step.step_id)) continue
      cards.push({
        key: `step:${step.step_id}`,
        title: step.label,
        step: null,
        doing: step.description,
        state: 'working',
        result: null,
        from: step.started_at,
        to: null,
        lines: step.description ? [{ key: 'asked', at: step.started_at, text: step.description, tone: 'stage' }] : [],
        progress: activity?.work[step.step_id] ?? null,
      })
    }
    return [...cards.filter((c) => c.state === 'working'), ...cards.filter((c) => c.state !== 'working')]
  }, [activity, funnelSteps, planCard, planNotes, planShown, stepLabelOf])

  const showLive = !inspectStepId && (planCard?.state === 'live' || runIsActive)

  // The table waits on a step's read only when it shows that step's rows.
  const stepRowsLoading = inspectStepId !== null && stepLoading
  const displayedRows = inspectStepId ? (stepDetail?.rows ?? EMPTY_ROWS) : (resultsPayload?.rows ?? EMPTY_ROWS)
  const displayedColumns = useMemo(() => inferColumns(displayedRows), [displayedRows])

  const openRow = useMemo(() => {
    if (!openTicker) return null
    const upper = openTicker.toUpperCase()
    return displayedRows.find((r) => typeof r.ticker === 'string' && r.ticker.trim().toUpperCase() === upper) ?? null
  }, [displayedRows, openTicker])

  const openRowLocators = useMemo(() => {
    const base = openRow ? extractRowLocators(openRow) : []
    if (openLocator && openLocator.startsWith('loc:v1:') && !base.some((l) => l.locator === openLocator)) {
      return [{ column: 'citation', locator: openLocator }, ...base]
    }
    return base
  }, [openRow, openLocator])

  // Resolve loc:v1 citations for the open company via `screen_citation` with an in-memory cache.
  useEffect(() => {
    if (!connReady || !openTicker || openRowLocators.length === 0) {
      setResolvedCitations(new Map())
      return
    }
    let live = true
    const prioritized = [...openRowLocators].sort((a, b) =>
      a.locator === openLocator ? -1 : b.locator === openLocator ? 1 : 0,
    )
    const targets = prioritized.slice(0, MAX_AUTO_CITATIONS)

    const initialMap = new Map<string, ResolvedLocatorState>()
    for (const item of targets) {
      const cached = citationCacheRef.current.get(item.locator)
      initialMap.set(item.locator, {
        passage: cached ?? null,
        loading: cached === undefined,
        error: null,
      })
    }
    setResolvedCitations(initialMap)

    void (async () => {
      for (const item of targets) {
        if (!live) return
        if (citationCacheRef.current.has(item.locator)) continue
        try {
          const raw = await callSource(bridge, 'screener-mcp/citation', {
            locator: item.locator,
            context_chars: 1200,
          })
          if (!live) return
          const passage = parseCitationPassage(raw, item.locator)
          citationCacheRef.current.set(item.locator, passage)
          setResolvedCitations((prev) => {
            const next = new Map(prev)
            next.set(item.locator, { passage, loading: false, error: null })
            return next
          })
        } catch (err) {
          if (!live) return
          setResolvedCitations((prev) => {
            const next = new Map(prev)
            next.set(item.locator, { passage: null, loading: false, error: errorMessage(err) })
            return next
          })
        }
      }
    })()

    return () => {
      live = false
    }
  }, [bridge, connReady, openTicker, openLocator, openRowLocators])

  // Publish structured OutputSchema (always <= 4,096 bytes) to Terminal's orchestrator.
  const publishedOutput = useMemo(() => {
    const tickers = displayedRows
      .map((r) => (typeof r.ticker === 'string' ? r.ticker.trim() : ''))
      .filter((t) => t.length > 0)
    const title =
      (activeRevision?.draft_spec && typeof activeRevision.draft_spec.title === 'string'
        ? activeRevision.draft_spec.title
        : null) ??
      session?.title ??
      ''
    return fitOutput({
      session_id: sessionId,
      revision_id: activeRevision?.revision_id ?? revisionId,
      version: activeRevision?.version ?? null,
      lifecycle_status: activeRevision?.lifecycle_status ?? null,
      title,
      run_id: activeRun?.screen_run_id ?? runId,
      run_status: activeRun?.status ?? null,
      matched_count: inspectStepId
        ? (stepDetail?.row_count ?? displayedRows.length)
        : (resultsPayload?.total_rows ?? activeRun?.matched_count ?? null),
      tickers,
      columns: displayedColumns,
      steps: funnelSteps.map((s) => ({
        id: s.step_id,
        op: s.type === 'agent' ? 'agent' : s.op,
        label: s.label,
        status: s.status,
        row_count: s.row_count,
        reused: s.reused,
      })),
      diff: inspectStepId ? null : (resultsPayload?.diff ?? null),
      reused_step_ids: funnelSteps.filter((s) => s.reused).map((s) => s.step_id),
      activated_skills: activatedSkills,
      inspect_step_id: inspectStepId,
      open_ticker: openTicker,
      last_reply: lastReply,
      guide_status: workingTurnId ? 'working' : 'idle',
      guide_step: workingTurnId ? latestGuideLine(stepsByTurn[workingTurnId] ?? []).slice(0, GUIDE_STEP_MAX_CHARS) : '',
      error,
    })
  }, [
    displayedRows,
    activeRevision,
    session?.title,
    sessionId,
    revisionId,
    activeRun,
    runId,
    inspectStepId,
    stepDetail?.row_count,
    resultsPayload?.total_rows,
    resultsPayload?.diff,
    displayedColumns,
    funnelSteps,
    activatedSkills,
    openTicker,
    lastReply,
    workingTurnId,
    stepsByTurn,
    error,
  ])

  usePublish(panel, { ...publishedOutput })

  // Publish the plan, whole, and the open company's verified citations (`[^loc:v1:...]`) as text for the assistant.
  const publishedPlanText = useMemo(
    () => planPublishText(activeRevision?.revision_id ?? null, savedSteps),
    [activeRevision, savedSteps],
  )
  const publishedCitationText = useMemo(() => {
    if (!openTicker) return null
    const items: PublishedCitationItem[] = []
    for (const loc of openRowLocators) {
      const passage = resolvedCitations.get(loc.locator)?.passage
      if (passage) items.push({ column: loc.column, citation: passage })
    }
    if (items.length === 0) return null
    const companyName = openRow && typeof openRow.legal_name === 'string' ? openRow.legal_name : null
    return citationPublishText(openTicker, companyName, items)
  }, [openTicker, openRow, openRowLocators, resolvedCitations])

  const publishedText = [publishedPlanText, publishedCitationText].filter(Boolean).join('\n\n') || null
  usePublishText(panel, publishedText)

  function handleSort(column: string): void {
    const nextDir: 'asc' | 'desc' = sort?.column === column && sort.direction === 'desc' ? 'asc' : 'desc'
    void writeState({ sort: { column, direction: nextDir }, page: 0 })
  }

  function handleSelectRevision(nextRevisionId: string): void {
    const latestRunForRev = runs.find((r) => r.revision_id === nextRevisionId)?.screen_run_id ?? null
    void writeState({
      revisionId: nextRevisionId,
      runId: latestRunForRev,
      inspectStepId: null,
      page: 0,
    })
  }

  function runLabel(run: RunRecord): string {
    const version = revisions.find((r) => r.revision_id === run.revision_id)?.version
    const count = run.matched_count !== null ? ` (${run.matched_count})` : ''
    return `${version ? `v${version} run` : 'Run'} · ${run.status}${count}`
  }

  function handleSelectRun(nextRunId: string): void {
    const targetRun = runs.find((r) => r.screen_run_id === nextRunId)
    void writeState({
      runId: nextRunId,
      ...(targetRun ? { revisionId: targetRun.revision_id } : {}),
      inspectStepId: null,
      page: 0,
    })
  }

  // Connection / Sign-in gate.
  if (connBlocked) {
    return (
      <div className="sc-root">
        <div className="sc-bar sc-top">
          <span className="sc-title">Jaspers Screener</span>
        </div>
        <div className="sc-gate">
          <div className="sc-gate-card">
            <div className="sc-gate-head">
              <span className="sc-gate-mark" aria-hidden="true">
                □
              </span>
              <span>Sign in with Jaspers</span>
            </div>
            <div className="sc-gate-body">
              {connStatus === 'needs-sign-in' || connStatus === 'needs-auth' ? (
                'Sign in with Jaspers in Settings to use the Screener.'
              ) : connStatus === 'error' ? (
                <span className="sc-error">
                  Could not connect to Jaspers Screener{conn?.error ? `: ${conn.error}` : '.'}
                </span>
              ) : (
                'Connecting to Jaspers Screener…'
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  const totalRows = inspectStepId ? (stepDetail?.row_count ?? displayedRows.length) : (resultsPayload?.total_rows ?? 0)
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE))
  const hasNext = !inspectStepId && (page + 1) * PAGE_SIZE < totalRows
  const revisionHasRun = activeRevision !== null && runs.some((r) => r.revision_id === activeRevision.revision_id)
  // The Guide's plan waits for the person to agree to it (or change it) before it runs.
  const planWaiting =
    activeRevision !== null && !revisionHasRun && !showLive && !inspectStepId && workingTurnId === null && !runIsActive
  const inspectedLabel = inspectStepId
    ? (funnelSteps.find((s) => s.step_id === inspectStepId)?.label ?? stepLabel(inspectStepId))
    : ''
  const runCanRetry = activeRun?.status === 'partial' || activeRun?.status === 'failed'
  const comparableRuns = runs.filter((r) => r.screen_run_id !== runId && isTerminalRunStatus(r.status))
  const screenTitle = publishedOutput.title || 'Jaspers Screener'

  return (
    <div className="sc-root">
      <header className="sc-bar sc-top">
        <button
          type="button"
          className={editorOpen ? 'sc-btn sc-on' : 'sc-btn'}
          onClick={() => setEditorOpen(!editorOpen)}
          title={editorOpen ? 'Hide the plan' : 'Show the plan'}
        >
          {editorOpen ? 'Hide plan' : 'Plan'}
        </button>

        <span className="sc-title" title={screenTitle}>
          {screenTitle}
        </span>

        {revisions.length > 0 && (
          <select
            className="sc-input sc-select"
            aria-label="Revision"
            value={activeRevision?.revision_id ?? ''}
            onChange={(event) => handleSelectRevision(event.target.value)}
          >
            {revisions.map((rev) => (
              <option key={rev.revision_id} value={rev.revision_id}>
                v{rev.version} · {rev.lifecycle_status}
              </option>
            ))}
          </select>
        )}

        {runs.length > 0 && (
          <select
            className="sc-input sc-select"
            aria-label="Run"
            value={activeRun?.screen_run_id ?? ''}
            onChange={(event) => handleSelectRun(event.target.value)}
          >
            {runs.map((r) => (
              <option key={r.screen_run_id} value={r.screen_run_id}>
                {runLabel(r)}
              </option>
            ))}
          </select>
        )}

        {comparableRuns.length > 0 && !inspectStepId && (
          <label className="sc-diff-picker">
            <span className="sc-status">Diff vs</span>
            <select
              className="sc-input sc-select"
              aria-label="Diff against run"
              value={diffAgainstRunId ?? ''}
              onChange={(event) => setDiffAgainstRunId(event.target.value || null)}
            >
              <option value="">None</option>
              {comparableRuns.map((r) => (
                <option key={r.screen_run_id} value={r.screen_run_id}>
                  {runLabel(r)}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="sc-actions">
          {runIsActive && (
            <button
              type="button"
              className="sc-btn sc-btn-danger"
              disabled={busyAction !== null}
              onClick={() => void handleCancelRun()}
            >
              Stop
            </button>
          )}
          {runCanRetry && (
            <button
              type="button"
              className="sc-btn sc-primary"
              disabled={busyAction !== null}
              onClick={() => void handleRetryRun()}
            >
              Retry
            </button>
          )}
        </div>

        <span className="sc-count">
          {inspectStepId
            ? `${inspectedLabel} · ${displayedRows.length.toLocaleString('en-US')} rows`
            : totalRows > 0
              ? `${displayedRows.length.toLocaleString('en-US')} of ${totalRows.toLocaleString('en-US')}`
              : activeRun
                ? `${activeRun.status}`
                : 'No screen'}
        </span>
      </header>

      <div className="sc-body">
        {editorOpen && !planWaiting && (
          <PlanEditor
            key={activeRevision?.revision_id ?? 'none'}
            saved={savedSteps}
            hasRun={revisionHasRun}
            canRun={busy === null && workingTurnId === null && !runIsActive}
            onRun={(edited) => void handleRunSteps(edited)}
          />
        )}

        <main className="sc-main">
          {!planWaiting && (
            <RunBoard
              plan={planCard}
              steps={boardSteps}
              work={activity?.work ?? {}}
              now={now}
              inspectStepId={inspectStepId}
              onInspectStep={(stepId) => setInspectStepId(stepId)}
              spentUsd={activeRun ? activeRun.spent_usd : 0}
            />
          )}
          {inspectStepId && shownStep && (
            <StepActivity
              step={shownStep}
              detail={stepDetail?.step_id === shownStep.step_id ? stepDetail : null}
              now={now}
            />
          )}
          {inspectStepId && stepError?.stepId === shownStepId && (
            <div className="sc-banner-error">{stepError.message}</div>
          )}
          {error && <div className="sc-banner-error">{error}</div>}
          {showLive && <WorkCards cards={workCards} now={now} />}
          {planWaiting && activeRevision && (
            <PlanReview
              key={activeRevision.revision_id}
              title={typeof draftOf(activeRevision)?.title === 'string' ? String(draftOf(activeRevision)?.title) : null}
              guideText={lastReply}
              saved={savedSteps}
              canRun={busy === null}
              onRun={(edited) => void handleRunSteps(edited)}
            />
          )}

          {!inspectStepId && resultsPayload?.diff && (
            <div className="sc-diff-strip">
              <span className="sc-up">+{resultsPayload.diff.added_tickers.length} added</span>
              {' · '}
              <span className="sc-down">−{resultsPayload.diff.removed_tickers.length} removed</span>
              {' · '}
              <span>{resultsPayload.diff.retained_count} retained</span>
              <button
                type="button"
                className="sc-chip-x"
                style={{ marginLeft: 'auto' }}
                onClick={() => setDiffAgainstRunId(null)}
                aria-label="Clear run diff"
              >
                ×
              </button>
            </div>
          )}

          {!showLive && !planWaiting && (
            <Table
              rows={displayedRows}
              columns={displayedColumns}
              sort={sort}
              sortable={!inspectStepId}
              onSort={handleSort}
              loading={(resultsLoading || stepRowsLoading) && displayedRows.length === 0}
              stale={(resultsLoading || stepRowsLoading) && displayedRows.length > 0}
              empty={
                !sessionId
                  ? "Ask for a screen in this room's chat."
                  : runIsActive || workingTurnId
                    ? 'The companies come in here when the run finishes.'
                    : activeRevision && !revisionHasRun
                      ? 'This plan has not run yet.'
                      : 'No companies match this screen.'
              }
              diff={inspectStepId ? null : (resultsPayload?.diff ?? null)}
              openTicker={openTicker}
              onOpenTicker={(ticker) => {
                if (ticker === openTicker) {
                  void writeState({ openTicker: '', openLocator: '' })
                } else {
                  void writeState({ openTicker: ticker, openLocator: '' })
                }
              }}
            />
          )}

          <footer className="sc-bar sc-foot">
            <button
              type="button"
              className="sc-btn"
              disabled={inspectStepId !== null || page === 0}
              onClick={() => setPage(page - 1)}
            >
              Prev
            </button>
            <button
              type="button"
              className="sc-btn"
              disabled={inspectStepId !== null || !hasNext}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
            <span className="sc-status">{inspectStepId ? 'Step rows' : `Page ${page + 1} of ${totalPages}`}</span>
          </footer>
        </main>

        {openTicker && (
          <EvidencePane
            ticker={openTicker}
            row={openRow}
            locators={openRowLocators}
            focusedLocator={openLocator}
            onFocusLocator={setOpenLocator}
            resolved={resolvedCitations}
            onClose={() => void writeState({ openTicker: '', openLocator: '' })}
            onOpenLink={(url) => void bridge.openLink(url)}
          />
        )}
      </div>
    </div>
  )
}
