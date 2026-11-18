import { describe, it, expect } from 'vitest'
import { createProgress, quoted, queryKind, stepOf, finishedStep, TOOLS } from '../../src/utils/answerProgress.js'
import en from '../../src/locales/en.json'

const status = (tool, detail = '') => ['status', { phase: 'tool_use', tool, detail }]

describe('answer progress', () => {
  it('reads the argument out of a status detail', () => {
    expect(quoted('Searching entities: "Siemens AG"')).toBe('Siemens AG')
    expect(quoted('Calculating')).toBe('')
  })

  it('names what is searched for and whose record is read', () => {
    expect(stepOf(TOOLS.search, 'Searching entities: "Siemens"')).toEqual(
      { key: 'searching', params: { what: 'Siemens' } })
    expect(stepOf(TOOLS.record, 'Investigating: "Metro Mondego, S. A."')).toEqual(
      { key: 'investigating', params: { what: 'Metro Mondego, S. A.' } })
  })

  it('never shows an id where a name should be', () => {
    expect(stepOf(TOOLS.record, 'Investigating: "476cb1c2-6ef1-5b78-becc-03e2730b1562"'))
      .toEqual({ key: 'investigating_any' })
  })

  it('never shows a query, only what kind of reading it is', () => {
    const sql = 'Probing the data store: "SELECT value FROM observation WHERE dataset_code = \'x\'"'
    const step = stepOf(TOOLS.query, sql)
    expect(step).toEqual({ key: 'statistics' })
    expect(JSON.stringify(step)).not.toContain('SELECT')
    expect(queryKind('SELECT code, label FROM dataset WHERE label ILIKE \'%debt%\'')).toBe('catalogue')
    expect(queryKind('MATCH (c:Company)-[:AWARDED_TO]-(k:Contract) RETURN c')).toBe('graph')
    expect(queryKind('')).toBe('data')
  })

  it('keeps a long name to one line', () => {
    const step = stepOf(TOOLS.search, `Searching entities: "${'x'.repeat(200)}"`)
    expect(step.params.what.length).toBeLessThanOrEqual(60)
    expect(step.params.what.endsWith('…')).toBe(true)
  })

  it('notes the claims under the tool\'s new name and its old one, in neutral words', () => {
    expect(TOOLS.claims).toBe('mcp__gmr__ask_record_claims')
    expect(stepOf('mcp__gmr__ask_record_claims')).toEqual({ key: 'claims' })
    // Still sent by servers from before 2026-11-17 while they roll over.
    expect(stepOf('mcp__gmr__ask_record_verdicts')).toEqual({ key: 'claims' })
    expect(en.ask.progress.claims).toBe('Noting what the data shows for each claim')
    expect(en.ask.progress.verdicts).toBeUndefined()
  })

  it('gives a finished chart its name', () => {
    expect(finishedStep(TOOLS.chart, { name: 'Unemployment, 2015–2025' })).toEqual(
      { key: 'chart_named', params: { what: 'Unemployment, 2015–2025' } })
    expect(finishedStep(TOOLS.calculate, { expression: '1+1' })).toBeNull()
  })

  it('lists each step done once, in order, and not the passing moments', () => {
    const p = createProgress()
    for (const [name, data] of [
      ['ask_started', {}],
      status(TOOLS.query, 'Probing the data store: "SELECT * FROM dataset"'),
      ['chunk', { text: 'Let me check.' }],
      status(TOOLS.query, 'Probing the data store: "SELECT * FROM observation"'),
      status(TOOLS.query, 'Probing the data store: "SELECT * FROM observation"'),
      status(TOOLS.calculate, 'Calculating'),
      status(TOOLS.chart, 'Drawing the chart'),
      ['tool_result', { tool: TOOLS.chart, args: { name: 'Debt by country' } }],
      ['chunk', { text: 'Greece has' }],
    ]) p.onEvent(name, data)
    expect(p.state.done.map((s) => s.key)).toEqual(
      ['catalogue', 'statistics', 'calculating', 'chart_named'])
    expect(p.state.current).toEqual({ key: 'writing' })
  })

  it('says when a reply is being checked again', () => {
    const p = createProgress()
    p.onEvent(...status(TOOLS.calculate))
    p.onEvent('status', { phase: 'sent_back' })
    expect(p.state.current).toEqual({ key: 'rechecking' })
  })

  it('a new version starts where it starts', () => {
    expect(createProgress('starting').state.current).toEqual({ key: 'starting' })
  })
})
