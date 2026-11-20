/**
 * Chart placeholders: `[[chart: <plot name>]]` on a line of its own, where a
 * story's text says a chart belongs that the story has not got yet.
 *
 * The assistant writes the prose of a story first and inserts its charts
 * after. A marker for a chart that is not there yet used to be dropped (so
 * every chart went to the end of the article) or, when the article had no
 * charts at all, left as literal brackets. It is now kept as a placeholder,
 * which the chart inserted next fills — the same rule the server applies to
 * the edits it saves itself (fontem-community-api assistant/doc_edit.py).
 *
 * The author sees an unfilled placeholder in the editor, which is the point:
 * it says a chart is missing. A reader never does — see withoutPlaceholders.
 */

/** A paragraph that is only a marker with no number. Mirrors
 * doc_edit._placeholder_label. No `\s*` before the label, for the reason
 * useEditProposals gives for CHART_MARKER; the label is trimmed in code. */
const PLACEHOLDER = /^\[\[chart ?:([^\]]*)\]\]$/

function textOf(node) {
  if (!node) return ''
  if (node.type === 'text') return node.text || ''
  return (node.content || []).map(textOf).join('')
}

/** The label of a placeholder paragraph (TipTap JSON), or null. */
export function placeholderLabel(node) {
  if (node?.type !== 'paragraph') return null
  const m = PLACEHOLDER.exec(textOf(node).trim())
  const label = m ? m[1].trim() : ''
  return label || null
}

/** The paragraph that stands in for a chart called `label`. */
export function placeholderNode(label) {
  return { type: 'paragraph', content: [{ type: 'text', text: `[[chart: ${label}]]` }] }
}

function normalised(text) {
  return String(text || '').split(/\s+/).filter(Boolean).join(' ').toLowerCase()
}

/**
 * Which of `labels` (one per top-level block, null for non-placeholders) a
 * chart called `name` fills: the same name first, then — only when it is
 * the only candidate — one that contains the name or is contained in it.
 * Mirrors doc_edit._placeholder_index.
 */
export function placeholderIndexFor(labels, name) {
  const wanted = normalised(name)
  if (!wanted) return null
  const found = labels.map((l, i) => [i, l ? normalised(l) : null]).filter(([, l]) => l)
  const exact = found.find(([, l]) => l === wanted)
  if (exact) return exact[0]
  const loose = found.filter(([, l]) => l.includes(wanted) || wanted.includes(l))
  return loose.length === 1 ? loose[0][0] : null
}

/** A story document as a reader should see it: no unfilled placeholders. */
export function withoutPlaceholders(doc) {
  if (!doc || !Array.isArray(doc.content)) return doc
  if (!doc.content.some((n) => placeholderLabel(n))) return doc
  return { ...doc, content: doc.content.filter((n) => !placeholderLabel(n)) }
}
