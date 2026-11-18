/**
 * What a reader sees while an answer is written: the step it is on, in plain
 * words, from the stream's own events. No model summarises anything, so it
 * costs nothing and can't make a step up.
 *
 * A tool call arrives as a `status` event with the tool's name and a detail
 * (community-api `_tool_detail`: `Label: "argument"`). The quoted argument is
 * shown only where it is the reader's kind of text: a name searched for, an
 * entity being read. A data query's argument is SQL or Cypher, which is never
 * shown; it only says what kind of reading this is.
 */

const P = 'mcp__gmr__'
export const TOOLS = {
  search: `${P}search_entities`,
  record: `${P}investigate_entity`,
  query: `${P}query_graph`,
  calculate: `${P}calculate`,
  chart: `${P}ask_add_chart`,
  claims: `${P}ask_record_claims`,
  // The same tool under its name before 2026-11-17, while servers still
  // running it roll over. Shown as the same neutral step.
  verdicts: `${P}ask_record_verdicts`,
  gap: `${P}ask_log_gap`,
}
const DOCS = new Set(['get_doc', 'get_schema', `${P}get_doc`, `${P}get_schema`])

// Long enough for a company's name, short enough for one line on a phone.
const MAX_SHOWN = 60
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The quoted argument of a status detail, or ''. */
export function quoted(detail) {
  const m = /:\s*"([\s\S]*)"\s*$/.exec(detail || '')
  return m ? m[1].trim() : ''
}

function clip(text) {
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN - 1)}…` : text
}

/** What kind of reading a data query is, from its text. */
export function queryKind(text) {
  const q = (text || '').toLowerCase()
  if (/\bobservation\b/.test(q)) return 'statistics'
  if (/\bdataset\b/.test(q)) return 'catalogue'
  if (/\bmatch\b/.test(q)) return 'graph'
  return 'data'
}

/** The step a tool call is, as an i18n key under ask.progress and its params. */
export function stepOf(tool, detail = '') {
  const what = quoted(detail)
  switch (tool) {
    case TOOLS.search:
      return what ? { key: 'searching', params: { what: clip(what) } } : { key: 'searching_any' }
    case TOOLS.record:
      return what && !UUID.test(what)
        ? { key: 'investigating', params: { what: clip(what) } }
        : { key: 'investigating_any' }
    case TOOLS.query: return { key: queryKind(what || detail) }
    case TOOLS.calculate: return { key: 'calculating' }
    case TOOLS.chart: return { key: 'chart' }
    case TOOLS.claims:
    case TOOLS.verdicts: return { key: 'claims' }
    case TOOLS.gap: return { key: 'gap' }
    default: return { key: DOCS.has(tool) ? 'docs' : 'data' }
  }
}

/** What a finished call tells that its start did not: the chart's name. */
export function finishedStep(tool, args) {
  if (tool === TOOLS.chart && args?.name) {
    return { key: 'chart_named', params: { what: clip(String(args.name)) } }
  }
  return null
}

// Moments rather than steps: shown while they last, never listed as done.
const PASSING = new Set(['reading_question', 'starting', 'writing'])

function same(a, b) {
  return a?.key === b?.key && JSON.stringify(a?.params || {}) === JSON.stringify(b?.params || {})
}

/**
 * The progress of one turn: the step now, the steps finished, in order.
 * `onEvent` takes the stream's events as they come.
 */
export function createProgress(first = 'reading_question') {
  const state = { current: { key: first }, done: [] }

  function move(next) {
    const now = state.current
    if (same(now, next)) return
    if (now && !PASSING.has(now.key) && !same(state.done.at(-1), now)) state.done.push(now)
    state.current = next
  }

  function onEvent(name, data = {}) {
    if (name === 'ask_started') move({ key: 'starting' })
    else if (name === 'status' && data.phase === 'tool_use') move(stepOf(data.tool, data.detail))
    else if (name === 'status' && data.phase === 'sent_back') move({ key: 'rechecking' })
    else if (name === 'tool_result') {
      const named = finishedStep(data.tool, data.args)
      if (named) state.current = named
    } else if (name === 'chunk' && (data.text || '').trim()) move({ key: 'writing' })
  }

  return { state, onEvent }
}
