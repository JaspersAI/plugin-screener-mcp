import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  formatElapsed,
  byteLength,
  cellSign,
  citationPublishText,
  eventsTouchRun,
  columnLabel,
  extractRowLocators,
  fitOutput,
  followTurn,
  activitySentence,
  coreActivity,
  emptyRunActivity,
  foldRunActivity,
  streamLines,
  workerDoing,
  workerResult,
  shortLine,
  stepBar,
  guideStep,
  latestGuideLine,
  newTurnFollow,
  formatCell,
  inferColumns,
  isActiveRunStatus,
  isNumericColumn,
  isTerminalRunStatus,
  mergeStepProgress,
  OUTPUT_MAX_BYTES,
  parseCitationPassage,
  parseGuideResponse,
  parsePlanSteps,
  parseResultsPayload,
  parseRunResult,
  parseRunStatusPayload,
  parseSessionEvents,
  parseSessionSnapshot,
  parseStepDetailPayload,
  planSteps,
  stepLabel,
  summarize,
  type Output,
  type PlanStepInfo,
  type RevisionRecord,
  type SessionEvent,
} from './screener.ts'

describe('parseRunResult and typed payload decoders', () => {
  it('merges meta and rows for dataset results and parses JSON for text results', () => {
    const fromDataset = parseRunResult(
      { kind: 'dataset', datasetId: 'ds_1', rowCount: 2, meta: { screen_run_id: 'run_1', total_rows: 2 } },
      [
        { issuer_id: 101, ticker: 'MSFT', revenue: 245e9 },
        { issuer_id: 102, ticker: 'NVDA', revenue: 130e9 },
      ],
    )
    assert.equal(fromDataset.screen_run_id, 'run_1')
    assert.equal(Array.isArray(fromDataset.rows), true)
    assert.equal((fromDataset.rows as unknown[]).length, 2)

    const fromText = parseRunResult({
      kind: 'text',
      text: JSON.stringify({
        session_id: 'ses_1',
        reply: 'Drafted screen.',
        activated_skills: ['ownership-and-insiders'],
        created_revision_id: 'rev_1',
        screen_run_id: 'run_1',
      }),
    })
    const guide = parseGuideResponse(fromText)
    assert.equal(guide.session_id, 'ses_1')
    assert.equal(guide.reply, 'Drafted screen.')
    assert.deepEqual(guide.activated_skills, ['ownership-and-insiders'])
    assert.equal(guide.created_revision_id, 'rev_1')
    assert.equal(guide.screen_run_id, 'run_1')

    assert.deepEqual(parseRunResult({ kind: 'text', text: 'not json' }), {})
  })

  it('decodes session snapshot, run status, results with diff, step detail, and citations', () => {
    const snapshot = parseSessionSnapshot({
      session: { session_id: 'ses_1', title: 'Tech Moat', latest_revision_id: 'rev_2' },
      revisions: [
        {
          revision_id: 'rev_2',
          session_id: 'ses_1',
          version: 2,
          lifecycle_status: 'completed',
          compiled_plan: { steps: [{ id: 'qal_9999cccc', type: 'agent', depends_on: ['flt_2222bbbb'] }] },
        },
      ],
      runs: [
        {
          screen_run_id: 'run_2',
          session_id: 'ses_1',
          revision_id: 'rev_2',
          status: 'succeeded',
          matched_count: 18,
          matched_tickers: ['MSFT', 'NVDA'],
          spent_usd: 0,
        },
      ],
      turns: [
        {
          turn_id: 'trn_1',
          session_id: 'ses_1',
          role: 'assistant',
          status: 'completed',
          message: 'Found 18 companies.',
          activated_skills: ['quality-compounders'],
          metadata: { user_message: 'Find tech compounders', created_revision_id: 'rev_2', screen_run_id: 'run_2' },
        },
      ],
      last_event_seq: 9,
    })
    assert.equal(snapshot.session?.session_id, 'ses_1')
    assert.equal(snapshot.revisions[0]?.version, 2)
    assert.deepEqual(snapshot.revisions[0]?.reused_step_ids, [])
    assert.deepEqual(snapshot.revisions[0]?.compiled_plan?.steps, [
      { id: 'qal_9999cccc', type: 'agent', depends_on: ['flt_2222bbbb'] },
    ])
    assert.equal(snapshot.runs[0]?.matched_count, 18)
    assert.equal(snapshot.turns[0]?.user_message, 'Find tech compounders')
    assert.equal(snapshot.turns[0]?.screen_run_id, 'run_2')
    assert.equal(snapshot.last_event_seq, 9)

    const statusPayload = parseRunStatusPayload({
      screen_run_id: 'run_2',
      run: { screen_run_id: 'run_2', session_id: 'ses_1', revision_id: 'rev_2', status: 'running', spent_usd: 0.42 },
      reused_step_ids: ['u_1111aaaa'],
      steps: [
        {
          step: { id: 'u_1111aaaa', type: 'code', op: 'resolve_universe' },
          progress: { step_id: 'u_1111aaaa', total: 1, succeeded: 1, failed: 0, running: 0, pending: 0, ready: 0, cancelled: 0, blocked: 0, row_count: 520, cost_usd: 0 },
        },
        {
          step: { id: 'qal_9999cccc', type: 'agent' },
          progress: { step_id: 'qal_9999cccc', total: 18, succeeded: 6, failed: 0, running: 4, pending: 8, ready: 0, cancelled: 0, blocked: 0, row_count: 6, cost_usd: 0.42 },
        },
      ],
    })
    assert.equal(statusPayload.steps.length, 2)
    assert.equal(statusPayload.steps[0]!.status, 'succeeded')
    assert.equal(statusPayload.steps[0]!.label, 'u · resolve_universe')
    assert.equal(statusPayload.steps[0]!.reused, true)
    assert.equal(statusPayload.steps[1]!.status, 'running')
    assert.equal(statusPayload.steps[1]!.reused, false)
    assert.equal(isActiveRunStatus(statusPayload.run?.status), true)
    assert.equal(isTerminalRunStatus(statusPayload.run?.status), false)

    const results = parseResultsPayload({
      screen_run_id: 'run_2',
      total_rows: 120,
      offset: 0,
      limit: 100,
      rows: [{ issuer_id: 1, ticker: 'MSFT', legal_name: 'Microsoft Corp', revenue: 245e9 }],
      diff: { against_run_id: 'run_1', added_tickers: ['AVGO'], removed_tickers: ['ORCL'], retained_count: 2 },
    })
    assert.equal(results.total_rows, 120)
    assert.deepEqual(results.diff?.added_tickers, ['AVGO'])
    assert.deepEqual(results.diff?.removed_tickers, ['ORCL'])

    const detail = parseStepDetailPayload({
      run_id: 'core_1',
      step_id: 'flt_2222bbbb',
      row_count: 18,
      rows: [{ issuer_id: 1, ticker: 'MSFT' }],
    })
    assert.equal(detail.step_id, 'flt_2222bbbb')
    assert.equal(detail.row_count, 18)

    const citation = parseCitationPassage({
      locator: 'loc:v1:sec:v1:0000789019-25-000010:1:2:100-200',
      kind: 'filing',
      form_type: '10-K',
      filed_date: '2025-07-30',
      title: 'Item 7. MD&A',
      company: 'Microsoft Corp',
      source_url: 'https://www.sec.gov/Archives/edgar/data/789019/000078901925000010/msft-10k.htm',
      before: 'Cloud segment results. ',
      text: 'Intelligent Cloud revenue increased 21% year-over-year.',
      after: ' Driven primarily by Azure.',
    })
    assert.equal(citation.form_type, '10-K')
    assert.equal(citation.quote, 'Intelligent Cloud revenue increased 21% year-over-year.')
    assert.equal(citation.before, 'Cloud segment results. ')
    assert.equal(citation.source_url?.startsWith('https://'), true)
  })
})

describe('inferColumns, columnLabel, and formatCell', () => {
  it('excludes internal/identity fields and hides empty sector while keeping informative sector', () => {
    const withoutSector = inferColumns([
      { issuer_id: 1, ticker: 'MSFT', legal_name: 'Microsoft', sic: '7372', fye: '0630', sector: '', revenue: 245e9, _locators: '{}' },
    ])
    assert.deepEqual(withoutSector, ['revenue'])

    const withSector = inferColumns([
      {
        issuer_id: 1,
        ticker: 'MSFT',
        legal_name: 'Microsoft',
        sic: '7372',
        sector: 'technology',
        revenue: 245e9,
        insider_ownership_pct: 1.4,
        has_moat: true,
        _locators: '{"revenue":["loc:v1:fact:1"]}',
      },
    ])
    assert.deepEqual(withSector, ['sector', 'revenue', 'insider_ownership_pct', 'has_moat'])
  })

  it('formats column labels with financial acronyms', () => {
    assert.equal(columnLabel('public_float_usd'), 'Public float USD')
    assert.equal(columnLabel('insider_ownership_pct'), 'Insider ownership %')
    assert.equal(columnLabel('revenue_growth_yoy'), 'Revenue growth YoY')
    assert.equal(columnLabel('stake_13dg_ownership_pct'), 'Stake 13D/G ownership %')
    assert.equal(columnLabel('operating_margin'), 'Operating margin')
  })

  it('formats USD, percentage points, ratio/margin fractions, booleans, and nulls', () => {
    assert.equal(formatCell('revenue', 1_250_000_000), '$1.25B')
    assert.equal(formatCell('public_float_usd', 420_000_000), '$420M')
    assert.equal(formatCell('free_cash_flow', 12_400), '$12.4K')
    assert.equal(formatCell('ebitda', 2_500_000_000_000), '$2.50T')
    assert.equal(formatCell('net_income', -45_600_000), '-$45.6M')

    assert.equal(formatCell('insider_ownership_pct', 25), '25.0%')
    assert.equal(formatCell('institutional_ownership_pct', 74.26), '74.3%')
    assert.equal(formatCell('pct_of_class', 8.5), '8.5%')

    assert.equal(formatCell('operating_margin', 0.214), '21.4%')
    assert.equal(formatCell('roe', 0.312), '31.2%')
    assert.equal(formatCell('revenue_growth_yoy', -0.052), '-5.2%')
    assert.equal(formatCell('debt_to_equity_ratio', 1.453), '1.45x')

    assert.equal(formatCell('has_recurring_revenue', true), 'Yes')
    assert.equal(formatCell('has_recurring_revenue', false), 'No')
    assert.equal(cellSign('has_recurring_revenue', true), 'up')
    assert.equal(cellSign('has_recurring_revenue', false), 'down')
    assert.equal(cellSign('revenue_growth_yoy', 0.15), 'up')
    assert.equal(cellSign('revenue_growth_yoy', -0.04), 'down')

    assert.equal(formatCell('revenue', null), '—')
    assert.equal(formatCell('revenue', undefined), '—')
    assert.equal(formatCell('moat_summary', '   '), '—')

    assert.equal(isNumericColumn('revenue', []), true)
    assert.equal(isNumericColumn('moat_summary', [{ moat_summary: 'Cloud lock-in' }]), false)
  })
})

describe('extractRowLocators', () => {
  it('parses both JSON string and object _locators and deduplicates loc:v1 entries', () => {
    const fromJsonString = extractRowLocators({
      ticker: 'MSFT',
      _locators: JSON.stringify({
        revenue: ['loc:v1:fact:101', 'loc:v1:fact:101'],
        insider_ownership_pct: ['loc:v1:insider:0001:1', 'loc:v1:fact:101'],
        bad: ['not-a-locator'],
      }),
    })
    assert.deepEqual(fromJsonString, [
      { column: 'revenue', locator: 'loc:v1:fact:101' },
      { column: 'insider_ownership_pct', locator: 'loc:v1:insider:0001:1' },
    ])

    const fromObject = extractRowLocators({
      ticker: 'NVDA',
      _locators: {
        moat_summary: ['loc:v1:sec:v1:0001045810-25-000011:1:4:10-80'],
        call_quote: 'loc:v1:call:call_42:turn:17',
      },
    })
    assert.deepEqual(fromObject, [
      { column: 'moat_summary', locator: 'loc:v1:sec:v1:0001045810-25-000011:1:4:10-80' },
      { column: 'call_quote', locator: 'loc:v1:call:call_42:turn:17' },
    ])

    assert.deepEqual(extractRowLocators({ ticker: 'AAPL' }), [])
  })
})

describe('stepLabel and reuse detection', () => {
  it('names a step as Core runs it: its id without the hash, and its op', () => {
    assert.equal(stepLabel('sem_top_a1b2c3d4'), 'sem_top')
    assert.equal(stepLabel({ step_id: 'sem_top_a1b2c3d4', op: 'compute' }), 'sem_top · compute')
    assert.equal(stepLabel({ step_id: 'qal_a1b2c3d4', type: 'agent' }), 'qal · agent')
    assert.equal(stepLabel({ step_id: 'compute', op: 'compute' }), 'compute')
  })

  it('marks reused steps from reused_step_ids', () => {
    const steps = parsePlanSteps(
      [
        { step: { id: 'u_1234', type: 'code', op: 'resolve_universe' }, progress: { total: 1, succeeded: 1, row_count: 100 } },
        { step: { id: 'flt_5678', type: 'code', op: 'compute' }, progress: { total: 1, succeeded: 1, row_count: 12 } },
      ],
      ['u_1234'],
    )
    assert.equal(steps[0]!.reused, true)
    assert.equal(steps[1]!.reused, false)
  })
})

describe('citationPublishText, fitOutput, and summarize', () => {
  it('formats citation publish text with [^locator] markers', () => {
    const text = citationPublishText('MSFT', 'Microsoft Corp', [
      {
        column: 'moat_summary',
        citation: {
          locator: 'loc:v1:sec:v1:acc1:1:2:10-50',
          kind: 'filing',
          title: 'Item 1. Business',
          form_type: '10-K',
          filed_date: '2025-07-30',
          company: 'Microsoft Corp',
          source_url: 'https://www.sec.gov/example',
          before: '',
          quote: 'Azure enterprise commitments grew 21%.',
          after: '',
        },
      },
    ])
    assert.match(text, /^Screener citations for MSFT \(Microsoft Corp\)/)
    assert.match(text, /"Azure enterprise commitments grew 21%\." \[\^loc:v1:sec:v1:acc1:1:2:10-50\]/)
    assert.match(text, /Source: https:\/\/www\.sec\.gov\/example/)
  })

  it('guarantees fitOutput always stays at or below 4,096 UTF-8 bytes', () => {
    const huge: Output = {
      session_id: 'ses_1234567890',
      revision_id: 'rev_1234567890',
      version: 3,
      lifecycle_status: 'completed',
      title: 'Oversized Screen Output',
      run_id: 'run_1234567890',
      run_status: 'succeeded',
      matched_count: 800,
      tickers: Array.from({ length: 800 }, (_, i) => `T${String(i).padStart(4, '0')}`),
      columns: ['revenue', 'operating_margin', 'insider_ownership_pct', 'moat_summary'],
      steps: Array.from({ length: 40 }, (_, i) => ({
        id: `flt_${String(i).padStart(8, '0')}`,
        op: 'compute',
        label: 'flt · compute',
        status: 'succeeded' as const,
        row_count: 100 - i,
        reused: i < 10,
      })),
      diff: {
        against_run_id: 'run_prev',
        added_tickers: Array.from({ length: 200 }, (_, i) => `ADD${i}`),
        removed_tickers: Array.from({ length: 200 }, (_, i) => `REM${i}`),
        retained_count: 50,
      },
      reused_step_ids: ['u_12345678'],
      activated_skills: ['ownership-and-insiders'],
      inspect_step_id: null,
      open_ticker: 'MSFT',
      last_reply: 'A very long explanation '.repeat(250),
      guide_status: 'working',
      guide_step: 'Weighing insider purchases against float. '.repeat(40),
      error: null,
    }
    assert.ok(byteLength(JSON.stringify(huge)) > OUTPUT_MAX_BYTES)
    const fitted = fitOutput(huge)
    assert.ok(byteLength(JSON.stringify(fitted)) <= OUTPUT_MAX_BYTES)
  })

  it('produces concise summaries for empty and active screens', () => {
    assert.equal(summarize({}, {}), 'Screener · ready for a prompt')
    const line = summarize(
      { openTicker: 'MSFT' },
      {
        title: 'Tech Compounders',
        version: 2,
        run_status: 'running',
        matched_count: 24,
        steps: [
          { id: 'u_1', op: 'resolve_universe', label: 'u · resolve_universe', status: 'succeeded', row_count: 500, reused: true },
          { id: 'qf_2', op: 'query_facts', label: 'qf · query_facts', status: 'succeeded', row_count: 80, reused: true },
          { id: 'qal_3', op: 'agent', label: 'qal · agent', status: 'running', row_count: null, reused: false },
        ],
        reused_step_ids: ['u_1', 'qf_2'],
        open_ticker: 'MSFT',
      },
    )
    assert.match(line, /Screener: "Tech Compounders" \(v2\)/)
    assert.match(line, /run running/)
    assert.match(line, /24 matches/)
    assert.match(line, /2\/3 steps done/)
    assert.match(line, /2 reused steps/)
    assert.match(line, /citations open for MSFT/)
  })
})

describe('following a Guide turn by its session events', () => {
  const ev = (seq: number, kind: string, payload: Record<string, unknown> = {}): SessionEvent => ({ seq, kind, payload })

  it('parses screen_events and orders by seq, skipping malformed entries', () => {
    const events = parseSessionEvents({
      events: [
        { seq: 3, event_kind: 'turn_completed', payload: { turn_id: 't1' } },
        { seq: 1, event_kind: 'turn_started', payload: { turn_id: 't1' } },
        { event_kind: 'no_seq' },
        'junk',
      ],
    })
    assert.deepEqual(
      events.map((e) => [e.seq, e.kind]),
      [
        [1, 'turn_started'],
        [3, 'turn_completed'],
      ],
    )
  })

  it('describes what the Guide did, and says nothing for events a person does not read', () => {
    assert.equal(guideStep(ev(1, 'guide_thought', { text: 'Pharma first' }))?.text, 'Pharma first')
    assert.equal(guideStep(ev(2, 'skill_activated', { skill_id: 'insider-cluster' }))?.text, 'Using the insider-cluster skill')
    assert.equal(
      guideStep(ev(3, 'tool_called', { tool: 'plan_and_run', args: { instruction: 'Mid-cap pharma' } }))?.text,
      'Planning the screen',
    )
    assert.equal(guideStep(ev(4, 'tool_called', { tool: 'load_guide_skill', args: { skill_id: 'x' } })), null)
    assert.equal(guideStep(ev(5, 'plan_note', { text: 'Checking the plan with Research Core' }))?.text, 'Checking the plan with Research Core')
    assert.equal(guideStep(ev(6, 'guide_tool_error', { tool: 'plan_and_run', error: 'timeout' }))?.kind, 'error')
    assert.deepEqual(guideStep({ ...ev(7, 'assistant_delta', { text: 'Done' }), at: '2026-12-02T10:00:00Z' }), {
      seq: 7,
      kind: 'reply',
      text: 'Done',
      at: '2026-12-02T10:00:00Z',
    })
    assert.equal(guideStep(ev(8, 'session_created')), null)
    // The run's own steps say what they do: its start and end are not the Guide's lines.
    assert.equal(guideStep(ev(9, 'run_started', { screen_run_id: 'run_1' })), null)
    assert.equal(guideStep(ev(10, 'core_step_succeeded', { data: { payload: { step_id: 'u_1', row_count: 1 } } })), null)
  })

  it('counts steps from the turn\'s own start, across pages, and ends on its own completion', () => {
    let follow = newTurnFollow('t2')
    follow = followTurn(follow, [
      ev(1, 'turn_started', { turn_id: 't1' }),
      ev(2, 'tool_called', { tool: 'plan_and_run', turn_id: 't1' }),
      ev(3, 'turn_completed', { turn_id: 't1' }),
      ev(4, 'turn_started', { turn_id: 't2' }),
      ev(5, 'guide_thinking', { turn_id: 't2' }),
    ])
    assert.equal(follow.started, true)
    assert.equal(follow.ended, null)
    assert.deepEqual(follow.steps.map((s) => s.kind), ['thinking'])
    assert.equal(latestGuideLine(follow.steps), 'Thinking')

    follow = followTurn(follow, [
      ev(5, 'guide_thinking', { turn_id: 't2' }), // a repeat of a page already read is passed over
      ev(6, 'guide_thought', { text: 'Ground pharma by SIC.', turn_id: 't2' }),
      ev(7, 'run_started', { screen_run_id: 'run_7', revision_id: 'rev_7' }),
      ev(8, 'guide_thinking', { turn_id: 't2' }),
      ev(9, 'turn_completed', { turn_id: 't2' }),
      ev(10, 'tool_called', { tool: 'plan_and_run', turn_id: 't3' }),
    ])
    assert.equal(follow.ended, 'completed')
    assert.equal(follow.cursor, 9)
    assert.deepEqual(follow.run, { screenRunId: 'run_7', revisionId: 'rev_7' })
    assert.deepEqual(
      follow.steps.map((s) => s.text),
      ['Thinking', 'Ground pharma by SIC.', 'Thinking'],
    )
    assert.equal(latestGuideLine(follow.steps), 'Ground pharma by SIC.')
  })

  it('follows a turn from a cursor read before it began, and leaves an earlier run alone', () => {
    const follow = followTurn(newTurnFollow('t5', 40), [
      ev(39, 'run_started', { screen_run_id: 'run_old' }),
      ev(41, 'turn_started', { turn_id: 't5' }),
      ev(42, 'run_started', { screen_run_id: 'run_new', revision_id: 'rev_new' }),
    ])
    assert.equal(follow.cursor, 42)
    assert.deepEqual(follow.run, { screenRunId: 'run_new', revisionId: 'rev_new' })
  })

  it('tells which events say something new of the panel\'s run', () => {
    const events = [
      ev(1, 'core_step_started', { screen_run_id: 'run_a' }),
      ev(2, 'guide_thought', { screen_run_id: 'run_b' }),
    ]
    assert.equal(eventsTouchRun(events, 'run_a'), true)
    assert.equal(eventsTouchRun(events, 'run_b'), false)
    assert.equal(eventsTouchRun([ev(3, 'run_completed', { screen_run_id: 'run_b' })], 'run_b'), true)
    assert.equal(eventsTouchRun(events, null), false)
  })

  it('ends a turn that failed, even one lost before it recorded its start', () => {
    const follow = followTurn(newTurnFollow('t9'), [
      ev(1, 'turn_failed', { turn_id: 't9', error: 'The Guide stopped before it finished.' }),
    ])
    assert.equal(follow.ended, 'failed')
    assert.equal(follow.error, 'The Guide stopped before it finished.')
  })

  it('names a working Guide in the summary', () => {
    assert.equal(
      summarize({}, { guide_status: 'working', guide_step: 'Planning and running the screen' }),
      'Screener · Guide working: Planning and running the screen',
    )
  })
})

describe('the plan\'s steps and their progress', () => {
  const revision = (plan: Record<string, unknown> | null, reused: string[] = []): RevisionRecord => ({
    revision_id: 'rev_1',
    session_id: 'ses_1',
    version: 1,
    parent_revision_id: null,
    lifecycle_status: 'grounded',
    draft_spec: null,
    grounded_spec: null,
    compiled_plan: plan,
    reused_step_ids: reused,
    created_at: null,
    updated_at: null,
  })
  const plan = {
    steps: [
      { id: 'universe_a1b2c3d4', type: 'code', op: 'resolve_universe' },
      { id: 'facts_0f0f0f0f', type: 'code', op: 'query_facts', depends_on: ['universe_a1b2c3d4'] },
      {
        id: 'moat_12345678',
        type: 'agent',
        depends_on: ['facts_0f0f0f0f'],
        instruction: 'Read the latest 10-K and say whether the company describes switching costs that lock customers in',
      },
    ],
    max_cost_usd: 5,
    context: {},
  }

  it('lists a plan\'s steps in order, pending, each with a label', () => {
    const steps = planSteps(revision(plan))
    assert.deepEqual(
      steps.map((s) => [s.step_id, s.status, s.reused]),
      [
        ['universe_a1b2c3d4', 'pending', false],
        ['facts_0f0f0f0f', 'pending', false],
        ['moat_12345678', 'pending', false],
      ],
    )
    assert.equal(steps[0]!.label, 'universe · resolve_universe')
    assert.equal(steps[1]!.label, 'facts · query_facts')
    assert.equal(steps[2]!.type, 'agent')
    assert.equal(steps[2]!.label, 'moat · agent')
    assert.deepEqual(planSteps(null), [])
    assert.deepEqual(planSteps(revision(null)), [])
  })

  it('puts the steps reused from the parent run first, done', () => {
    const edited = {
      steps: [{ id: 'qal_9999cccc', type: 'agent', depends_on: ['flt_2222bbbb'] }],
      parent_run_id: 'core_1',
    }
    const fromEdit = planSteps(revision(edited, ['u_1111aaaa', 'flt_2222bbbb']))
    assert.deepEqual(
      fromEdit.map((s) => [s.step_id, s.label, s.status, s.reused]),
      [
        ['u_1111aaaa', 'u', 'succeeded', true],
        ['flt_2222bbbb', 'flt', 'succeeded', true],
        ['qal_9999cccc', 'qal · agent', 'pending', false],
      ],
    )
  })

  it('lays the run\'s progress over the plan by step id and adds steps the plan does not hold', () => {
    const planned = planSteps(revision({ steps: plan.steps }, ['seed_deadbeef']))
    const progress: PlanStepInfo[] = [
      {
        ...planned[1]!,
        label: 'resolve_universe',
        status: 'succeeded',
        total: 1,
        succeeded: 1,
        row_count: 5120,
      },
      { ...planned[3]!, label: 'moat', status: 'running', total: 40, succeeded: 12, running: 4, cost_usd: 0.31 },
      { ...planned[0]!, reused: false, status: 'pending' },
      { ...planned[2]!, step_id: 'extra_00000000', label: 'Extra', status: 'pending' },
    ]
    const merged = mergeStepProgress(planned, progress)
    assert.deepEqual(
      merged.map((s) => [s.step_id, s.status, s.reused]),
      [
        ['seed_deadbeef', 'succeeded', true],
        ['universe_a1b2c3d4', 'succeeded', false],
        ['facts_0f0f0f0f', 'pending', false],
        ['moat_12345678', 'running', false],
        ['extra_00000000', 'pending', false],
      ],
    )
    assert.equal(merged[1]!.label, 'universe · resolve_universe')
    assert.equal(merged[1]!.row_count, 5120)
    assert.equal(merged[3]!.succeeded, 12)
    assert.equal(merged[3]!.cost_usd, 0.31)
    assert.deepEqual(mergeStepProgress([], progress), progress)
  })

  it('labels a planner-named step by its name, and its op when it has one', () => {
    assert.equal(stepLabel('insider_buys_a1b2c3d4'), 'insider_buys')
    assert.equal(stepLabel({ step_id: 'calc_a1b2c3d4', op: 'compute' }), 'calc · compute')
  })
})

describe('a running step\'s work', () => {
  it('lists the companies an agent step reads, those being read first, with their searches', () => {
    const detail = parseStepDetailPayload({
      run_id: 'run_1',
      step_id: 'qal_1',
      step: {
        id: 'qal_1',
        type: 'agent',
        instruction:
          'Start from the pre-retrieved passages in your input row. Fill each field:\n- founder_name: Who? Read further only to confirm and cite.',
      },
      instances: [
        {
          instance_key: '102402',
          company: 'UI',
          status: 'succeeded',
          cost_usd: 0.021,
          output_json: { ticker: 'UI', _notes: 'Pera founded it.' },
          started_at: '2026-12-02T18:57:30Z',
          finished_at: '2026-12-02T18:57:50Z',
        },
        { instance_key: '4104', company: 'NTWK', status: 'running', started_at: '2026-12-02T18:58:00Z' },
        { instance_key: '777', status: 'pending' },
        { instance_key: '_', status: 'succeeded' },
      ],
      tool_calls: [
        { item_key: '4104', tool_name: 'search_chunks', created_at: '2026-12-02T18:58:01Z' },
        { item_key: '4104', tool_name: 'fetch_section', created_at: '2026-12-02T18:58:05Z' },
      ],
      rows: null,
    })
    assert.equal(detail.description, 'Fill each field:\n- founder_name: Who?')
    assert.deepEqual(
      detail.instances.map((i) => [i.company, i.status, i.tool_calls, i.last_tool]),
      [
        ['NTWK', 'running', 2, 'fetch_section'],
        ['UI', 'succeeded', 0, null],
        ['777', 'pending', 0, null],
      ],
    )
    assert.equal(detail.instances[1]!.note, 'Pera founded it.')
  })

  it('says what a search step looks for', () => {
    const detail = parseStepDetailPayload({
      step: {
        id: 'sem_1',
        op: 'search_chunks',
        params: { query: 'founder CEO', form_types: ['DEF 14A', '10-K'], since: '2024-01-01' },
      },
    })
    assert.equal(detail.description, 'Searching DEF 14A, 10-K filings since 2024-01-01 for “founder CEO”')
    assert.deepEqual(detail.instances, [])
  })

  it('counts time as seconds, minutes, and hours', () => {
    const start = '2026-12-02T18:00:00Z'
    const at = (s: number): number => Date.parse(start) + s * 1000
    assert.equal(formatElapsed(start, null, at(45)), '45s')
    assert.equal(formatElapsed(start, null, at(151)), '2:31')
    assert.equal(formatElapsed(start, null, at(3723)), '1:02:03')
    assert.equal(formatElapsed(start, '2026-12-02T18:00:20Z', at(999)), '20s')
    assert.equal(formatElapsed(null, null, at(1)), null)
  })
})

describe('what a run\'s agents are doing, as Core reports it', () => {
  const activityEvent = (seq: number, payload: Record<string, unknown>, run = 'run_1') => ({
    seq,
    kind: 'core_agent_activity',
    payload: { screen_run_id: run, data: { event_id: seq, created_at: '2026-12-03T05:00:00Z', payload } },
  })

  it('says each action in a short sentence, and leaves out what a person does not read', () => {
    assert.equal(activitySentence({ kind: 'tool', tool: 'search_chunks', args: { query: 'raised full-year guidance' } }), 'Searching filings for “raised full-year guidance”')
    assert.equal(activitySentence({ kind: 'tool', tool: 'get_transcript', args: {} }), 'Reading an earnings call')
    assert.equal(activitySentence({ kind: 'tool', tool: 'new_tool' }), 'Calling new_tool')
    assert.equal(activitySentence({ kind: 'thought', text: '**Checking the guidance**\n\nThe Q3 call says...' }), 'Checking the guidance')
    assert.equal(activitySentence({ kind: 'done', status: 'succeeded', verification: 'verified' }), 'Finished: succeeded, verified')
    assert.equal(activitySentence({ kind: 'usage', tokens_in: 10 }), null)
    assert.equal(shortLine('One. Two.'), 'One')
  })

  it('reads a run\'s activity from its session events, by company', () => {
    const a = coreActivity(activityEvent(5, { step_id: 'qal_1', instance_key: '1045810', ticker: 'NVDA', kind: 'tool', tool: 'list_filings' }), 'run_1')
    assert.deepEqual(a && [a.step_id, a.who, a.text, a.at], ['qal_1', 'NVDA', 'Listing its filings', '2026-12-03T05:00:00Z'])
    assert.equal(coreActivity(activityEvent(6, { step_id: 'qal_1', kind: 'thinking' }), 'run_2'), null)
    assert.equal(coreActivity({ seq: 7, kind: 'core_step_succeeded', payload: { screen_run_id: 'run_1' } }, 'run_1'), null)
    const sweep = coreActivity(activityEvent(8, { step_id: 'sem_1', instance_key: '_', kind: 'progress', phase: 'searching', done: 40, total: 100 }), 'run_1')
    assert.deepEqual(sweep?.work, { phase: 'searching', done: 40, total: 100 })
    assert.equal(sweep?.who, '')
  })

  it('keeps each company\'s own stream of what it did, and how it ended', () => {
    const items = [
      { step_id: 'q', instance_key: '1', ticker: 'NVDA', kind: 'thinking' },
      { step_id: 'q', instance_key: '2', ticker: 'MSFT', kind: 'tool', tool: 'get_transcript' },
      { step_id: 'q', instance_key: '1', ticker: 'NVDA', kind: 'tool', tool: 'search_chunks', args: { query: 'guidance' } },
      { step_id: 'q', instance_key: '2', ticker: 'MSFT', kind: 'done', status: 'succeeded' },
      { step_id: 'q', instance_key: '1', ticker: 'NVDA', kind: 'usage', tokens_in: 5 },
      { step_id: 's', instance_key: '_', kind: 'progress', phase: 'searching', done: 3, total: 9 },
    ].map((p, i) => coreActivity(activityEvent(i + 1, p), 'run_1')!)
    const folded = foldRunActivity(emptyRunActivity('run_1'), items)
    const nvda = folded.workers['q|NVDA']!
    const msft = folded.workers['q|MSFT']!
    assert.deepEqual(Object.keys(folded.workers), ['q|NVDA', 'q|MSFT'])
    assert.deepEqual(nvda.lines.map((a) => a.text), ['Thinking', 'Searching filings for “guidance”'], 'usage is not a line')
    assert.equal(nvda.done, null)
    assert.equal(msft.done?.status, 'succeeded')
    assert.equal(msft.lines.length, 2)
    assert.deepEqual(folded.work.s, { phase: 'searching', done: 3, total: 9 })
  })

  it('shows Thinking only as a worker\'s latest line, and how it ended', () => {
    const lines = [
      { kind: 'thinking', text: 'Thinking' },
      { kind: 'tool', text: 'Reading an earnings call' },
      { kind: 'thinking', text: 'Thinking' },
    ].map((p, i) => ({ seq: i, at: null, step_id: 'q', who: 'NVDA', item: '', work: null, status: null, ...p }))
    assert.deepEqual(streamLines(lines).map((a) => a.text), ['Reading an earnings call', 'Thinking'])
    assert.deepEqual(streamLines(lines.slice(0, 2)).map((a) => a.text), ['Reading an earnings call'])
    const done = { ...lines[0]!, kind: 'done', text: 'Finished: found, verified', status: 'found' }
    assert.equal(workerResult({ key: 'q|NVDA', step_id: 'q', who: 'NVDA', lines, done }), 'found, verified')
    assert.equal(workerDoing({ key: 'q|NVDA', step_id: 'q', who: 'NVDA', lines, done: null }), 'Reading an earnings call')
    assert.equal(workerDoing({ key: 'q|NVDA', step_id: 'q', who: 'NVDA', lines: lines.slice(0, 1), done: null }), 'Thinking')
  })

  it('fills a step\'s bar from its counts, or from the progress it reports', () => {
    const step = {
      step_id: 'q', type: 'agent', op: null, label: 'Qualitative read', description: null, status: 'running' as const,
      total: 100, succeeded: 25, failed: 5, running: 10, pending: 60, cancelled: 0, row_count: null, cost_usd: 0,
      reused: false, started_at: null, finished_at: null,
    }
    assert.deepEqual(stepBar(step, null), { done: 0.25, active: 0.7, failed: 0.05 })
    const search = { ...step, type: 'code', total: 1, succeeded: 0, failed: 0, running: 1, pending: 0 }
    assert.deepEqual(stepBar(search, null), { done: 0, active: 1, failed: 0 })
    assert.deepEqual(stepBar(search, { done: 25, total: 100 }), { done: 0.25, active: 0.75, failed: 0 })
    assert.deepEqual(stepBar({ ...search, status: 'succeeded' }, null), { done: 1, active: 0, failed: 0 })
  })
})
