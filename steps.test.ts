import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  draftForRun,
  moveStep,
  nameOf,
  newStep,
  planForRun,
  planOf,
  planPublishText,
  shortId,
  stepNames,
  stepRefs,
  stepSummary,
  type Step,
} from './steps.ts'

const U = 'u_0a1b2c3d'
const SEM = 'sem_1a2b3c4d'
const TOP = 'sem_top_2a3b4c5d'
const QAL = 'qal_3a4b5c6d'

const ran: Step[] = [
  {
    id: U,
    type: 'code',
    op: 'resolve_universe',
    params: { sector: 'healthcare' },
  },
  {
    id: SEM,
    type: 'code',
    op: 'search_chunks',
    depends_on: [U],
    params: { issuer_ids_from: U, query: 'raised guidance' },
  },
  {
    id: TOP,
    type: 'code',
    op: 'compute',
    depends_on: [U, SEM],
    params: {
      sql: `SELECT ${U}.issuer_id FROM ${U} JOIN ${SEM} USING (issuer_id) LIMIT 40`,
      key_columns: ['issuer_id'],
    },
  },
  {
    id: QAL,
    type: 'agent',
    foreach: TOP,
    depends_on: [TOP],
    instruction: 'Did it raise guidance?',
  },
]

function revision(steps: Step[], draft: Record<string, unknown> = { title: 'Pharma' }) {
  return {
    grounded_spec: { draft },
    draft_spec: null,
    compiled_plan: { steps },
  }
}

function edit(steps: Step[], id: string, change: (step: Step) => Step): Step[] {
  return steps.map((step) => (step.id === id ? change(structuredClone(step)) : step))
}

describe('a plan as its Core steps', () => {
  it('names a step by its id without the compiler hash', () => {
    assert.equal(shortId(TOP), 'sem_top')
    assert.equal(shortId('cagr'), 'cagr')
  })

  it('reads what a step depends on, runs for each of, and takes companies from', () => {
    assert.deepEqual(stepRefs(ran[1]!), [U])
    assert.deepEqual(stepRefs(ran[3]!), [TOP])
  })

  it('is the compiled steps, with an earlier run’s reused steps taken from the revision that ran them', () => {
    const first = revision(ran)
    const edited = revision([{ ...ran[3]!, id: 'qal_9a9b9c9d', instruction: 'Raised or cut?' }])
    const plan = planOf(edited, [first, edited])
    assert.deepEqual(
      plan.map((s) => s.id),
      [U, SEM, TOP, 'qal_9a9b9c9d'],
    )
    assert.deepEqual(
      planOf(edited, []).map((s) => s.id),
      [TOP, 'qal_9a9b9c9d'],
    )
    assert.deepEqual(planOf(edited, [])[0], { id: TOP })
  })

  it('fills a custom plan’s steps named only by id from the revisions that wrote them out', () => {
    const first = revision(ran)
    const custom = revision([], { title: 'x', custom_plan: { summary: 's', steps: [{ id: U }, { id: SEM }] } })
    assert.deepEqual(planOf(custom, [first, custom]), [ran[0], ran[1]])
    assert.deepEqual(planOf(custom, []), [{ id: U }, { id: SEM }])
  })

  it('is a custom plan’s own steps when the draft has one', () => {
    const custom = [{ id: 'mine', type: 'code', op: 'resolve_universe', params: {} }]
    assert.deepEqual(
      planOf(
        revision(ran, {
          title: 'x',
          custom_plan: { summary: 's', steps: custom },
        }),
      ),
      custom,
    )
  })
})

describe('running an edited plan', () => {
  it('sends nothing new when nothing changed', () => {
    assert.equal(planForRun(ran, structuredClone(ran)), null)
  })

  it('reuses the steps before an edit and renames the edited step and those reading it', () => {
    const edited = edit(ran, TOP, (s) => ({
      ...s,
      params: {
        ...(s.params as object),
        sql: String((s.params as { sql: string }).sql).replace('40', '20'),
      },
    }))
    const plan = planForRun(ran, edited)!
    assert.deepEqual(
      plan.map((s) => s.id),
      [U, SEM, 'sem_top', 'qal'],
    )
    assert.deepEqual(plan[0], ran[0])
    assert.deepEqual(plan[1], ran[1])
    assert.match(String((plan[2]!.params as { sql: string }).sql), new RegExp(`FROM ${U} JOIN ${SEM} .*LIMIT 20`))
    assert.equal(plan[3]!.foreach, 'sem_top')
    assert.deepEqual(plan[3]!.depends_on, ['sem_top'])
  })

  it('reruns from the first step changed, through every step after it that reads it', () => {
    const plan = planForRun(
      ran,
      edit(ran, U, (s) => ({ ...s, params: { sector: 'technology' } })),
    )!
    assert.deepEqual(
      plan.map((s) => s.id),
      ['u', 'sem', 'sem_top', 'qal'],
    )
    assert.equal((plan[1]!.params as { issuer_ids_from: string }).issuer_ids_from, 'u')
    assert.match(String((plan[2]!.params as { sql: string }).sql), /SELECT u\.issuer_id FROM u JOIN sem USING/)
  })

  it('keeps a short name free of a step already called that', () => {
    const withSem: Step[] = [
      ...ran,
      {
        id: 'sem_top',
        type: 'code',
        op: 'compute',
        depends_on: [QAL],
        params: {},
      },
    ]
    const plan = planForRun(
      withSem,
      edit(withSem, TOP, (s) => ({
        ...s,
        params: { sql: 'x', key_columns: ['issuer_id'] },
      })),
    )!
    assert.equal(plan[2]!.id, 'sem_top_2')
  })

  it('puts the steps in the draft as its custom plan, keeping the rest of the draft', () => {
    const draft = draftForRun({ title: 'Pharma', universe: { sector: 'healthcare' } }, ran)
    assert.deepEqual(draft.universe, { sector: 'healthcare' })
    assert.deepEqual(draft.custom_plan, { summary: 'Pharma', steps: ran })
  })
})

describe('adding and moving steps', () => {
  it('adds a step reading the last one', () => {
    assert.deepEqual(newStep('compute', ran), {
      id: 'step5',
      type: 'code',
      op: 'compute',
      params: {},
      depends_on: [QAL],
    })
    const agent = newStep('agent', ran)
    assert.equal(agent.foreach, QAL)
    assert.deepEqual(agent.output_schema, { answer: 'string' })
  })

  it('moves a step within the list', () => {
    assert.deepEqual(
      moveStep(ran, 3, -1).map((s) => s.id),
      [U, SEM, QAL, TOP],
    )
    assert.deepEqual(
      moveStep(ran, 0, -1).map((s) => s.id),
      [U, SEM, TOP, QAL],
    )
  })
})

describe('the plan for the assistant', () => {
  it('is every step, whole, as JSON', () => {
    const text = planPublishText('rev_1', ran)!
    assert.match(text, /^Screener plan \(revision rev_1\)/)
    assert.deepEqual(JSON.parse(text.slice(text.indexOf('['))), ran)
    assert.equal(planPublishText('rev_1', []), null)
  })
})

describe('a step as a person reads it', () => {
  it('says what each step does, the words it works from, and its settings', () => {
    assert.deepEqual(stepSummary(ran[0]!), {
      what: 'Picks the companies to start from',
      detail: null,
      detailIsCode: false,
      facts: [['sector', 'healthcare']],
    })
    assert.equal(stepSummary(ran[1]!).detail, '“raised guidance”')
    assert.equal(stepSummary(ran[2]!).detailIsCode, true)
    const agent = stepSummary({ ...ran[3]!, output_schema: { verified: 'boolean', quote: 'string' } })
    assert.equal(agent.detail, 'Did it raise guidance?')
    assert.deepEqual(agent.facts, [
      ['answers', 'verified, quote'],
      ['verified', 'yes'],
    ])
    const schema = stepSummary({
      ...ran[3]!,
      output_schema: { type: 'object', properties: { is_founder_led: { type: 'boolean' }, founder_name: {} } },
    })
    assert.deepEqual(schema.facts[0], ['answers', 'is_founder_led, founder_name'])
    const sized = stepSummary({
      id: 'pf',
      type: 'code',
      op: 'query_facts',
      params: { min: 2e9, concepts: [{ alias: 'public_float' }] },
    })
    assert.deepEqual(sized.facts, [
      ['min', '2B'],
      ['concepts', 'public_float'],
    ])
  })
})

describe('naming steps', () => {
  it('calls each step by its place in the plan, by id or short id', () => {
    const names = stepNames(ran)
    assert.equal(nameOf(names, U), 'step 1')
    assert.equal(nameOf(names, 'sem_top'), 'step 3')
    assert.equal(nameOf(names, 'pivoted'), 'pivoted')
  })
})
