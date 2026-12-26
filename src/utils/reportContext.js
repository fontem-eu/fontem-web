/**
 * Build a plain-text "report context block" for the assistant agent.
 *
 * The assistant module is self-contained and takes this string as an
 * opaque blob — it will budget/truncate it internally. Our job here is
 * just to render the user's in-memory editor state into something the
 * LLM can read.
 *
 * Shape in:
 *   { title, abstract, sections: [{ id, html } | { markdownMode: true, markdownText }] }
 *
 * Shape out:
 *   A markdown-ish string like:
 *     # Siemens investigation
 *
 *     Brief abstract.
 *
 *     ## Section 1
 *     Body text.
 *
 *     ## Section 2
 *     More text.
 *
 * HTML in section bodies is stripped to plain text (preserving widget
 * code fences which carry structured data the LLM may want to reason
 * about).
 */

/**
 * What `s.replaceAll(/<[^>]+>/g, '')` leaves, found with indexOf: that
 * pattern backtracks over text full of unclosed "<" (javascript:S8786).
 * A "<" followed at once by ">" is no tag, as the pattern wants a
 * character between them.
 */
function dropTags(s) {
  let out = ''
  let from = 0
  let lt = s.indexOf('<')
  while (lt !== -1) {
    const gt = s.indexOf('>', lt + 1)
    if (gt === -1) break
    if (gt > lt + 1) {
      out += s.slice(from, lt)
      from = gt + 1
    }
    lt = s.indexOf('<', gt + 1)
  }
  return out + s.slice(from)
}

function stripHtml(html) {
  if (!html || typeof html !== 'string') return ''
  // Turn <br> and block closes into newlines so paragraphs survive.
  // `(?:\/\s*)?` rather than `\/?\s*`: two `\s*` either side of an optional
  // slash compete for the same spaces and backtrack.
  let out = html
    .replaceAll(/<\s*br\s*(?:\/\s*)?>/gi, '\n')
    .replaceAll(/<\/(p|div|h[1-6]|li)>/gi, '\n')
  // Drop everything else tag-ish
  out = dropTags(out)
  // Decode the handful of entities tiptap emits
  out = out
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
  // Collapse excessive whitespace
  return out.replaceAll(/\n{3,}/g, '\n\n').trim()
}

function sectionToText(section) {
  if (!section) return ''
  if (section.markdownMode) {
    return (section.markdownText || '').trim()
  }
  return stripHtml(section.html || section.content || '')
}

export function buildReportContext(report) {
  if (!report || typeof report !== 'object') return ''

  const parts = []

  if (report.title?.trim()) {
    parts.push(`# ${report.title.trim()}`)
  }

  if (report.abstract?.trim()) {
    parts.push(report.abstract.trim())
  }

  const sections = Array.isArray(report.sections) ? report.sections : []
  sections.forEach((section, idx) => {
    const body = sectionToText(section)
    parts.push(`## Section ${idx + 1}`)
    if (body) parts.push(body)
  })

  return parts.join('\n\n').trim()
}
