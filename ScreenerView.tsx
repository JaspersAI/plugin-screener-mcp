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
import { Funnel } from './Funnel'
import { GuidePane } from './GuidePane'
import { Table } from './Table'
import {
  citationPublishText,
  extractRowLocators,
  fitOutput,
  inferColumns,
  isActiveRunStatus,
  isTerminalRunStatus,
  parseCitationPassage,
  parseGuideResponse,
  parsePreparedFullRun,
  parseResultsPayload,
  parseRevisionRecord,
  parseRunRecord,
  parseRunResult,
  parseRunStatusPayload,
  parseSessionSnapshot,
  parseSkillsCatalog,
  parseStepDetailPayload,
  stepLabel,
  type CitationPassage,
  type CostEstimate,
  type GuideSkillInfo,
  type PlanStepInfo,
  type PreparedFullRun,
  type PublishedCitationItem,
  type ResultsPayload,
  type RevisionRecord,
  type RowData,
  type RunRecord,
  type SessionRecord,
  type SortSpec,
  type State,
  type StepDetailPayload,
  type TurnRecord,
} from './screener'
import './styles.css'

const CONNECTION_ID = 'screener-mcp/jaspers'
const PAGE_SIZE = 100
const POLL_INTERVAL_MS = 2500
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
  const [guideSkill, setGuideSkill] = usePanelState<string | null>(panel, 'guideSkill', initial.guideSkill ?? null)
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
  const [guideFolded, setGuideFolded] = usePanelState<boolean>(panel, 'guideFolded', initial.guideFolded ?? false)

  const connections = useData('connections') as
    | Record<string, { status?: string; error?: string | null }>
    | undefined
  const conn = connections?.[CONNECTION_ID]
  const connStatus = conn?.status ?? null
  const connBlocked =
    connStatus === 'needs-sign-in' ||
    connStatus === 'needs-auth' ||
    connStatus === 'error' ||
    connStatus === 'connecting'
  const connReady = !connBlocked

  const [skills, setSkills] = useState<GuideSkillInfo[]>([])
  const [session, setSession] = useState<SessionRecord | null>(null)
  const [revisions, setRevisions] = useState<RevisionRecord[]>([])
  const [runs, setRuns] = useState<RunRecord[]>([])
  const [turns, setTurns] = useState<TurnRecord[]>([])
  const [steps, setSteps] = useState<PlanStepInfo[]>([])
  const [reusedStepIds, setReusedStepIds] = useState<string[]>([])
  const [activatedSkills, setActivatedSkills] = useState<string[]>([])
  const [lastReply, setLastReply] = useState<string>('')
  const [pendingConfirmation, setPendingConfirmation] = useState<PreparedFullRun | null>(null)

  const [resultsPayload, setResultsPayload] = useState<ResultsPayload | null>(null)
  const [resultsLoading, setResultsLoading] = useState<boolean>(false)
  const [resultsNonce, setResultsNonce] = useState<number>(0)
  const [stepDetail, setStepDetail] = useState<StepDetailPayload | null>(null)
  const [stepLoading, setStepLoading] = useState<boolean>(false)

  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const citationCacheRef = useRef<Map<string, CitationPassage>>(new Map())
  const [resolvedCitations, setResolvedCitations] = useState<Map<string, ResolvedLocatorState>>(new Map())
  const promptInFlightRef = useRef<boolean>(false)
  const pollNonceRef = useRef<number>(0)
  const [pollTrigger, setPollTrigger] = useState<number>(0)
  const revisionIdRef = useRef<string | null>(revisionId)
  const runIdRef = useRef<string | null>(runId)
  revisionIdRef.current = revisionId
  runIdRef.current = runId

  const writeState = useCallback(
    async (patch: Partial<State>): Promise<void> => {
      const current = (await bridge.get(
        `workspaces/${ref.workspaceId}/panels/${ref.id}/state`,
      )) as Partial<State> | undefined
      await bridge.setState(ref, [], { ...current, ...patch })
    },
    [bridge, ref],
  )

  // Load Tier 1 Guide Skills once connection is available.
  useEffect(() => {
    if (!connReady) return
    let live = true
    void (async () => {
      try {
        const raw = await callSource(bridge, 'screener-mcp/skills', {})
        if (!live) return
        setSkills(parseSkillsCatalog(raw).guide)
      } catch {
        // Guide skills are optional; keep UI responsive if unavailable.
      }
    })()
    return () => {
      live = false
    }
  }, [bridge, connReady])

  const refreshSession = useCallback(
    async (targetSessionId: string, syncSelection = false): Promise<void> => {
      try {
        const raw = await callSource(bridge, 'screener-mcp/session', { session_id: targetSessionId }, { fresh: true })
        const snap = parseSessionSnapshot(raw)
        if (snap.session) setSession(snap.session)
        setRevisions(snap.revisions)
        setRuns(snap.runs)
        setTurns(snap.turns)

        const latestTurn = snap.turns.at(-1)
        const activeRevId = revisionIdRef.current ?? snap.session?.latest_revision_id ?? snap.revisions[0]?.revision_id ?? null
        const activeRevSnap = activeRevId ? snap.revisions.find((r) => r.revision_id === activeRevId) : snap.revisions[0]
        if (latestTurn) {
          if (latestTurn.message) setLastReply(latestTurn.message)
          if (latestTurn.activated_skills.length > 0) setActivatedSkills(latestTurn.activated_skills)
          if (
            latestTurn.pending_confirmation &&
            activeRevSnap?.lifecycle_status === 'confirming_cost' &&
            latestTurn.pending_confirmation.revision_id === activeRevSnap.revision_id
          ) {
            setPendingConfirmation(latestTurn.pending_confirmation)
          }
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
      } catch {
        // Gracefully tolerate missing/unreplicated session restore.
      }
    },
    [bridge, writeState],
  )

  // Restore session snapshot when sessionId is present on mount or changes.
  useEffect(() => {
    if (!connReady || !sessionId) return
    void refreshSession(sessionId, true)
  }, [connReady, sessionId, refreshSession])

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

  const latestPreviewRunId = useMemo(() => {
    const revTarget = activeRevision?.revision_id
    const match = runs.find(
      (r) => r.run_kind === 'preview' && r.status === 'succeeded' && (!revTarget || r.revision_id === revTarget),
    )
    return match?.screen_run_id ?? runs.find((r) => r.run_kind === 'preview' && r.status === 'succeeded')?.screen_run_id ?? null
  }, [runs, activeRevision?.revision_id])

  // Submit a message to the Screening Guide Agent (`screen_guide`).
  const handleSendGuide = useCallback(
    async (message: string): Promise<void> => {
      const cleaned = message.trim()
      if (!cleaned) return
      setError(null)
      setBusyAction('Guide agent drafting and previewing…')
      try {
        const args: Record<string, unknown> = { message: cleaned }
        if (sessionId) args.session_id = sessionId
        if (guideSkill) args.guide_skill = guideSkill
        const raw = await callSource(bridge, 'screener-mcp/guide', args, { fresh: true })
        const res = parseGuideResponse(raw)
        const nextSessionId = res.session_id ?? sessionId

        if (res.reply) setLastReply(res.reply)
        if (res.activated_skills.length > 0) setActivatedSkills(res.activated_skills)
        if (res.pending_confirmation) setPendingConfirmation(res.pending_confirmation)

        if (res.turn) {
          setTurns((prev) => upsertById(prev, res.turn!, (t) => t.turn_id, false))
        } else {
          const synthetic: TurnRecord = {
            turn_id: `local_${Date.now()}`,
            session_id: nextSessionId ?? '',
            role: 'assistant',
            status: 'completed',
            message: res.reply,
            user_message: cleaned,
            activated_skills: res.activated_skills,
            created_revision_id: res.created_revision_id,
            preview_run_id: res.preview_run_id,
            pending_confirmation: res.pending_confirmation,
            error: null,
            created_at: new Date().toISOString(),
            finished_at: new Date().toISOString(),
          }
          setTurns((prev) => [...prev, synthetic])
        }

        const patch: Partial<State> = {}
        if (nextSessionId && nextSessionId !== sessionId) patch.sessionId = nextSessionId
        if (res.created_revision_id) patch.revisionId = res.created_revision_id
        if (res.preview_run_id) {
          patch.runId = res.preview_run_id
          patch.inspectStepId = null
          patch.page = 0
        }
        if (Object.keys(patch).length > 0) await writeState(patch)
        if (nextSessionId) await refreshSession(nextSessionId, false)
        setPollTrigger((n) => n + 1)
        setResultsNonce((n) => n + 1)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setBusyAction(null)
      }
    },
    [bridge, guideSkill, refreshSession, sessionId, writeState],
  )

  // Watch state.prompt: when Terminal's assistant (or initial placement) sets it, clear immediately and submit.
  useEffect(() => {
    const cleaned = prompt.trim()
    if (!connReady || !cleaned || promptInFlightRef.current) return
    promptInFlightRef.current = true
    setPrompt('')
    void handleSendGuide(cleaned).finally(() => {
      promptInFlightRef.current = false
    })
  }, [connReady, prompt, setPrompt, handleSendGuide])

  // Edit plan directly (`screen_edit`) and immediately run a $0 preview (`screen_preview`).
  const handleSendEdit = useCallback(
    async (instruction: string): Promise<void> => {
      if (!sessionId || !activeRevision) return
      const cleaned = instruction.trim()
      if (!cleaned) return
      setError(null)
      setBusyAction('Editing plan and running $0 preview…')
      try {
        const editRaw = await callSource(
          bridge,
          'screener-mcp/edit',
          {
            session_id: sessionId,
            parent_revision_id: activeRevision.revision_id,
            instruction: cleaned,
            ...(runId ? { parent_run_id: runId } : {}),
          },
          { fresh: true },
        )
        const nextRev = parseRevisionRecord(editRaw)
        if (!nextRev) throw new Error('Edit did not return a revision_id.')
        setRevisions((prev) => upsertById(prev, nextRev, (r) => r.revision_id))
        setReusedStepIds(nextRev.reused_step_ids)
        setPendingConfirmation(null)

        const previewRaw = await callSource(
          bridge,
          'screener-mcp/preview',
          {
            session_id: sessionId,
            revision_id: nextRev.revision_id,
            wait: true,
          },
          { fresh: true },
        )
        const previewStatus = parseRunStatusPayload(previewRaw, nextRev.reused_step_ids)
        if (previewStatus.revision) {
          setRevisions((prev) => upsertById(prev, previewStatus.revision!, (r) => r.revision_id))
        }
        if (previewStatus.run) {
          setRuns((prev) => upsertById(prev, previewStatus.run!, (r) => r.screen_run_id))
        }
        if (previewStatus.steps.length > 0) setSteps(previewStatus.steps)
        const nextRunId = previewStatus.screen_run_id ?? previewStatus.run?.screen_run_id ?? null

        await writeState({
          revisionId: nextRev.revision_id,
          runId: nextRunId,
          inspectStepId: null,
          diffAgainstRunId: runId ?? null,
          page: 0,
        })
        await refreshSession(sessionId, false)
        setPollTrigger((n) => n + 1)
        setResultsNonce((n) => n + 1)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setBusyAction(null)
      }
    },
    [activeRevision, bridge, refreshSession, runId, sessionId, writeState],
  )

  const handleRunPreview = useCallback(async (): Promise<void> => {
    if (!sessionId || !activeRevision) return
    setError(null)
    setBusyAction('Running $0 preview…')
    try {
      const raw = await callSource(
        bridge,
        'screener-mcp/preview',
        { session_id: sessionId, revision_id: activeRevision.revision_id, wait: true },
        { fresh: true },
      )
      const parsed = parseRunStatusPayload(raw, activeRevision.reused_step_ids)
      if (parsed.revision) setRevisions((prev) => upsertById(prev, parsed.revision!, (r) => r.revision_id))
      if (parsed.run) setRuns((prev) => upsertById(prev, parsed.run!, (r) => r.screen_run_id))
      if (parsed.steps.length > 0) setSteps(parsed.steps)
      const nextRunId = parsed.screen_run_id ?? parsed.run?.screen_run_id ?? null
      await writeState({ runId: nextRunId, inspectStepId: null, page: 0 })
      await refreshSession(sessionId, false)
      setPollTrigger((n) => n + 1)
      setResultsNonce((n) => n + 1)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }, [activeRevision, bridge, refreshSession, sessionId, writeState])

  const handlePrepareFullRun = useCallback(async (): Promise<void> => {
    if (!sessionId || !activeRevision) return
    setError(null)
    setBusyAction('Compiling full plan and estimating cost…')
    try {
      const parentId = latestPreviewRunId ?? runId ?? undefined
      const raw = await callSource(
        bridge,
        'screener-mcp/prepare',
        {
          session_id: sessionId,
          revision_id: activeRevision.revision_id,
          ...(parentId ? { parent_run_id: parentId } : {}),
        },
        { fresh: true },
      )
      const prepared = parsePreparedFullRun(raw)
      if (!prepared) throw new Error('Could not parse cost estimate for full run.')
      setPendingConfirmation(prepared)
      setReusedStepIds(prepared.reused_step_ids)
      if (guideFolded) setGuideFolded(false)
      await refreshSession(sessionId, false)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }, [activeRevision, bridge, guideFolded, latestPreviewRunId, refreshSession, runId, sessionId, setGuideFolded])

  // Explicit user confirmation button handler: NEVER called automatically.
  const handleConfirmFullRun = useCallback(
    async (estimate: CostEstimate, targetRevisionId: string): Promise<void> => {
      if (!sessionId) return
      setError(null)
      setBusyAction('Dispatching full qualitative run…')
      try {
        const parentId = latestPreviewRunId ?? runId ?? undefined
        const raw = await callSource(
          bridge,
          'screener-mcp/run',
          {
            session_id: sessionId,
            revision_id: targetRevisionId,
            confirm_cost_usd: estimate.full_estimated_cost_usd,
            ...(parentId ? { parent_run_id: parentId } : {}),
            wait: false,
          },
          { fresh: true },
        )
        const parsed = parseRunStatusPayload(raw, estimate.reused_step_ids)
        const nextRunId = parsed.screen_run_id ?? parsed.run?.screen_run_id ?? null
        if (parsed.revision) setRevisions((prev) => upsertById(prev, parsed.revision!, (r) => r.revision_id))
        if (parsed.run) setRuns((prev) => upsertById(prev, parsed.run!, (r) => r.screen_run_id))
        if (parsed.reused_step_ids.length > 0) setReusedStepIds(parsed.reused_step_ids)
        setPendingConfirmation(null)
        await writeState({
          revisionId: targetRevisionId,
          runId: nextRunId,
          inspectStepId: null,
          page: 0,
        })
        await refreshSession(sessionId, false)
        setPollTrigger((n) => n + 1)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setBusyAction(null)
      }
    },
    [bridge, latestPreviewRunId, refreshSession, runId, sessionId, writeState],
  )

  const handleCancelRun = useCallback(async (): Promise<void> => {
    if (!sessionId || !runId) return
    setError(null)
    setBusyAction('Cancelling run…')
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
      setPollTrigger((n) => n + 1)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }, [bridge, refreshSession, runId, sessionId])

  const handleRetryRun = useCallback(async (): Promise<void> => {
    if (!sessionId || !runId) return
    setError(null)
    setBusyAction('Retrying failed items…')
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
      setPollTrigger((n) => n + 1)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }, [bridge, refreshSession, runId, sessionId])

  // Poll `screen_run_status` every 2.5s while active; stop once terminal and trigger `screen_results`.
  useEffect(() => {
    if (!connReady || !sessionId || !runId) {
      setSteps([])
      return
    }
    let live = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const myEpoch = ++pollNonceRef.current

    const pollOnce = async (): Promise<void> => {
      try {
        const raw = await callSource(
          bridge,
          'screener-mcp/run-status',
          { session_id: sessionId, screen_run_id: runId },
          { fresh: true },
        )
        if (!live || myEpoch !== pollNonceRef.current) return
        const payload = parseRunStatusPayload(raw, reusedStepIds)
        setSteps(payload.steps)
        if (payload.reused_step_ids.length > 0) setReusedStepIds(payload.reused_step_ids)
        if (payload.revision) {
          setRevisions((prev) => upsertById(prev, payload.revision!, (r) => r.revision_id))
        }
        if (payload.run) {
          setRuns((prev) => upsertById(prev, payload.run!, (r) => r.screen_run_id))
          if (payload.run.error) setError(payload.run.error)
        }

        const status = payload.run?.status ?? null
        if (isActiveRunStatus(status)) {
          timer = setTimeout(() => {
            if (live) void pollOnce()
          }, POLL_INTERVAL_MS)
        } else if (isTerminalRunStatus(status)) {
          setResultsNonce((n) => n + 1)
        }
      } catch (err) {
        if (!live || myEpoch !== pollNonceRef.current) return
        const msg = errorMessage(err)
        // If run_status is not available yet, fall back to loading results directly.
        if (/unknown tool|not found/i.test(msg)) {
          setResultsNonce((n) => n + 1)
          return
        }
        setError(msg)
      }
    }

    void pollOnce()
    return () => {
      live = false
      if (timer !== null) clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, connReady, sessionId, runId, pollTrigger])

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

  // Inspect an intermediate step (`screen_inspect_step`) when `inspectStepId` is selected.
  useEffect(() => {
    if (!connReady || !sessionId || !runId || !inspectStepId) {
      setStepDetail(null)
      return
    }
    let live = true
    setStepLoading(true)
    void (async () => {
      try {
        const raw = await callSource(
          bridge,
          'screener-mcp/inspect-step',
          {
            session_id: sessionId,
            screen_run_id: runId,
            step_id: inspectStepId,
            limit: PAGE_SIZE,
          },
          { fresh: true },
        )
        if (!live) return
        setStepDetail(parseStepDetailPayload(raw))
      } catch (err) {
        if (live) setError(errorMessage(err))
      } finally {
        if (live) setStepLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [bridge, connReady, sessionId, runId, inspectStepId])

  const displayedRows = inspectStepId ? (stepDetail?.rows ?? EMPTY_ROWS) : (resultsPayload?.rows ?? EMPTY_ROWS)
  const displayedColumns = useMemo(() => inferColumns(displayedRows), [displayedRows])

  const openRow = useMemo(() => {
    if (!openTicker) return null
    const upper = openTicker.toUpperCase()
    return (
      displayedRows.find((r) => typeof r.ticker === 'string' && r.ticker.trim().toUpperCase() === upper) ?? null
    )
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
    const costEstimate = pendingConfirmation?.cost_estimate ?? activeRevision?.cost_estimate ?? null
    return fitOutput({
      session_id: sessionId,
      revision_id: activeRevision?.revision_id ?? revisionId,
      version: activeRevision?.version ?? null,
      lifecycle_status: activeRevision?.lifecycle_status ?? null,
      title,
      run_id: activeRun?.screen_run_id ?? runId,
      run_kind: activeRun?.run_kind ?? null,
      run_status: activeRun?.status ?? null,
      matched_count: inspectStepId
        ? (stepDetail?.row_count ?? displayedRows.length)
        : (resultsPayload?.total_rows ?? activeRun?.matched_count ?? null),
      tickers,
      columns: displayedColumns,
      steps: steps.map((s) => ({
        id: s.step_id,
        label: stepLabel(s),
        status: s.status,
        row_count: s.row_count,
        reused: s.reused,
      })),
      cost_estimate: costEstimate,
      diff: inspectStepId ? null : (resultsPayload?.diff ?? null),
      reused_step_ids: reusedStepIds.length > 0 ? reusedStepIds : (activeRevision?.reused_step_ids ?? []),
      activated_skills: activatedSkills,
      inspect_step_id: inspectStepId,
      open_ticker: openTicker,
      last_reply: lastReply,
      error,
    })
  }, [
    displayedRows,
    activeRevision,
    session?.title,
    pendingConfirmation?.cost_estimate,
    sessionId,
    revisionId,
    activeRun,
    runId,
    inspectStepId,
    stepDetail?.row_count,
    resultsPayload?.total_rows,
    resultsPayload?.diff,
    displayedColumns,
    steps,
    reusedStepIds,
    activatedSkills,
    openTicker,
    lastReply,
    error,
  ])

  usePublish(panel, { ...publishedOutput })

  // Publish verified citations for the open company as text (`[^loc:v1:...]`) for the assistant.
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

  usePublishText(panel, publishedCitationText)

  function handleSort(column: string): void {
    const nextDir: 'asc' | 'desc' = sort?.column === column && sort.direction === 'desc' ? 'asc' : 'desc'
    void writeState({ sort: { column, direction: nextDir }, page: 0 })
  }

  function handleSelectRevision(nextRevisionId: string): void {
    const latestRunForRev = runs.find((r) => r.revision_id === nextRevisionId)?.screen_run_id ?? null
    setPendingConfirmation(null)
    void writeState({
      revisionId: nextRevisionId,
      runId: latestRunForRev,
      inspectStepId: null,
      page: 0,
    })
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
  const runIsActive = isActiveRunStatus(activeRun?.status)
  const runCanRetry = activeRun?.status === 'partial' || activeRun?.status === 'failed'
  const comparableRuns = runs.filter((r) => r.screen_run_id !== runId && isTerminalRunStatus(r.status))
  const screenTitle = publishedOutput.title || 'Jaspers Screener'

  return (
    <div className="sc-root">
      <header className="sc-bar sc-top">
        <button
          type="button"
          className={guideFolded ? 'sc-btn' : 'sc-btn sc-on'}
          onClick={() => setGuideFolded(!guideFolded)}
          title={guideFolded ? 'Show Guide drawer' : 'Hide Guide drawer'}
        >
          {guideFolded ? 'Guide' : 'Hide guide'}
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
                {r.run_kind} · {r.status}
                {r.matched_count !== null ? ` (${r.matched_count})` : ''}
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
                  {r.run_kind} · {r.matched_count ?? '?'} ({r.screen_run_id.slice(0, 10)})
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="sc-actions">
          {activeRevision && !runIsActive && (
            <button
              type="button"
              className="sc-btn"
              disabled={busyAction !== null}
              onClick={() => void handleRunPreview()}
              title="Run the $0 quantitative preview for this revision"
            >
              $0 Preview
            </button>
          )}
          {activeRevision && !runIsActive && activeRun?.run_kind !== 'full' && (
            <button
              type="button"
              className="sc-btn sc-primary"
              disabled={busyAction !== null}
              onClick={() => void handlePrepareFullRun()}
              title="Compile full plan and review USD cost estimate before running"
            >
              Prepare full run
            </button>
          )}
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
            ? `${stepLabel(inspectStepId)} · ${displayedRows.length.toLocaleString('en-US')} rows`
            : totalRows > 0
              ? `${displayedRows.length.toLocaleString('en-US')} of ${totalRows.toLocaleString('en-US')}`
              : activeRun
                ? `${activeRun.status}`
                : 'No screen'}
        </span>
      </header>

      <div className="sc-body">
        {!guideFolded && (
          <GuidePane
            skills={skills}
            activeSkill={guideSkill}
            onToggleSkill={setGuideSkill}
            revision={activeRevision}
            activeRun={activeRun}
            turns={turns}
            pendingConfirmation={pendingConfirmation}
            busyAction={busyAction}
            onSendGuide={(msg) => void handleSendGuide(msg)}
            onSendEdit={(inst) => void handleSendEdit(inst)}
            onPrepareFullRun={() => void handlePrepareFullRun()}
            onConfirmFullRun={(est, revId) => void handleConfirmFullRun(est, revId)}
            onDismissConfirmation={() => setPendingConfirmation(null)}
          />
        )}

        <main className="sc-main">
          <Funnel
            steps={steps}
            run={activeRun}
            inspectStepId={inspectStepId}
            onInspectStep={(stepId) => setInspectStepId(stepId)}
          />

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

          <Table
            rows={displayedRows}
            columns={displayedColumns}
            sort={sort}
            sortable={!inspectStepId}
            onSort={handleSort}
            loading={(resultsLoading || stepLoading) && displayedRows.length === 0}
            stale={(resultsLoading || stepLoading) && displayedRows.length > 0}
            empty={
              !sessionId
                ? 'Start a screen in the Guide pane or ask the assistant for companies to screen.'
                : runIsActive
                  ? `Running ${activeRun?.run_kind ?? 'screen'}… step results update automatically.`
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
            <span className="sc-status">
              {inspectStepId ? 'Step preview' : `Page ${page + 1} of ${totalPages}`}
            </span>
            <span className={error ? 'sc-error' : 'sc-status'} style={{ marginLeft: 'auto' }}>
              {error ?? busyAction ?? (resultsLoading || stepLoading ? 'Loading…' : '')}
            </span>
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
