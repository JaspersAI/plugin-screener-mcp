import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addFactFilter, addQuestion, amountText, draftOf, parseAmount, removeAt, sameDraft, setAt, slugFor } from './draft.ts'

const saved = {
  title: 'Founder-led tech',
  query: 'founder-led tech',
  universe: { index_code: 'SP500', min_public_float_usd: 2e9 },
  quant_filters: [{ kind: 'xbrl_fact', alias: 'revenue', concept_query: 'revenue', tags: ['Revenues'], op: 'gt', value: 5e8 }],
  qual_columns: [{ column_id: 'founder_ceo', label: 'Founder CEO', question: 'Is the CEO a founder?' }],
}

describe('changing a plan in the editor', () => {
  it('edits the grounded draft, keeping what the editor does not show', () => {
    const draft = draftOf({ grounded_spec: { draft: saved, grounding: {} }, draft_spec: { title: 'asked' } })!
    const edited = setAt(draft, ['quant_filters', 0, 'value'], 1e9)
    assert.equal((edited.quant_filters as Record<string, unknown>[])[0]!.value, 1e9)
    assert.deepEqual((edited.quant_filters as Record<string, unknown>[])[0]!.tags, ['Revenues'])
    assert.equal((saved.quant_filters[0] as Record<string, unknown>).value, 5e8, 'the saved draft is not changed')
    assert.equal(sameDraft(edited, saved), false)
    assert.equal(sameDraft(setAt(edited, ['quant_filters', 0, 'value'], 5e8), saved), true)
  })

  it('leaves a cleared field out, so it is not sent empty', () => {
    const cleared = setAt(setAt(saved, ['universe', 'index_code'], ''), ['universe', 'min_public_float_usd'], undefined)
    assert.deepEqual(cleared.universe, {})
    const reset = setAt(cleared, ['universe', 'index_code'], 'SP500')
    assert.equal(sameDraft(setAt(reset, ['universe', 'min_public_float_usd'], 2e9), saved), true, 'key order does not matter')
  })

  it('adds and removes filters and questions with ids of their own', () => {
    const withFilter = addFactFilter(saved, 'Revenue', 'between', 1e8, 9e8)
    const added = (withFilter.quant_filters as Record<string, unknown>[])[1]!
    assert.deepEqual(added, { kind: 'xbrl_fact', alias: 'revenue_2', concept_query: 'Revenue', op: 'between', value: 1e8, upper_value: 9e8 })
    assert.equal((removeAt(withFilter, 'quant_filters', 0).quant_filters as unknown[]).length, 1)

    const withQuestion = addQuestion(saved, ' Founder CEO ', ' Who founded it? ')
    assert.deepEqual((withQuestion.qual_columns as unknown[])[1], {
      column_id: 'founder_ceo_2',
      label: 'Founder CEO',
      question: 'Who founded it?',
    })
    assert.equal(slugFor('!!!', []), 'field')
  })

  it('reads amounts as people type them, and writes them back the same way', () => {
    assert.equal(parseAmount('500M'), 5e8)
    assert.equal(parseAmount('1.5b'), 1.5e9)
    assert.equal(parseAmount('2,000'), 2000)
    assert.equal(parseAmount('0.2'), 0.2)
    assert.equal(parseAmount('12x'), null)
    assert.equal(parseAmount(''), null)
    assert.equal(amountText(5e8), '500M')
    assert.equal(amountText(1.5e9), '1.5B')
    assert.equal(amountText(0.2), '0.2')
    assert.equal(amountText(undefined), '')
  })
})
