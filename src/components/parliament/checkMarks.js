/**
 * Where a speech's checked claims stand in its text, so the page can mark them.
 *
 * The fact checks (community-api src/parliament_checks) quote each claim as
 * said and in the Parliament's English. A quote is found whatever its spacing,
 * its curly or straight quotation marks and its case; one that cannot be found
 * is simply not marked (the speech's list of checks still has it), and where
 * two would overlap the first one found keeps its words.
 *
 * The result is the speech's paragraphs, as SpeechText shows them (one per
 * line, empty lines dropped), each a list of parts: plain words, or words
 * marked with the check they belong to; the last part of a mark has `end`,
 * where the page puts the mark's button.
 */

const QUOTES = {
  '‘': "'", '’': "'", '‚': "'", '′': "'",
  '“': '"', '”': '"', '„': '"', '«': '"', '»': '"', '″': '"',
}

/** The text as it is compared, with where each of its characters came from. */
function fold(text) {
  let folded = ''
  const from = []
  let blank = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (/\s/.test(ch)) {
      blank = folded.length > 0
      continue
    }
    if (blank) {
      folded += ' '
      from.push(i)
      blank = false
    }
    const lower = (QUOTES[ch] || ch).toLowerCase()
    // A character whose lower case is longer ("İ") is compared as it is.
    folded += lower.length === 1 ? lower : ch
    from.push(i)
  }
  return { folded, from }
}

/** Where `quote` stands in `text`: [start, end) in the text, or null. */
export function locate(text, quote) {
  const q = fold(quote || '').folded
  if (!q) return null
  const t = fold(text || '')
  const at = t.folded.indexOf(q)
  if (at < 0) return null
  return [t.from[at], t.from[at + q.length - 1] + 1]
}

/**
 * The text's paragraphs, each a list of parts `{ text, check }` (`check` is
 * null for plain words). `quoteOf(check)` says which words to look for.
 */
export function markParagraphs(text, checks, quoteOf) {
  const spans = []
  for (const check of checks || []) {
    const span = locate(text, quoteOf(check))
    if (span && !spans.some(([s, e]) => span[0] < e && s < span[1])) spans.push([...span, check])
  }
  spans.sort((a, b) => a[0] - b[0])

  const parts = []
  let at = 0
  for (const [start, end, check] of spans) {
    if (start > at) parts.push({ text: text.slice(at, start), check: null })
    parts.push({ text: text.slice(start, end), check })
    at = end
  }
  if (at < (text || '').length) parts.push({ text: text.slice(at), check: null })

  // Split at the line breaks, as the page shows one paragraph per line.
  const paragraphs = [[]]
  for (const part of parts) {
    const pieces = part.text.split('\n')
    pieces.forEach((piece, i) => {
      if (i > 0) paragraphs.push([])
      const end = Boolean(part.check) && i === pieces.length - 1
      if (piece) paragraphs.at(-1).push({ text: piece, check: part.check, end })
    })
  }
  return paragraphs.filter((p) => p.length)
}
