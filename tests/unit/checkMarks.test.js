/** Where a speech's checked claims stand in its text. */
import { describe, it, expect } from 'vitest'
import { locate, markParagraphs } from '../../src/components/parliament/checkMarks.js'

const quote = (c) => c.quote
const marked = (paragraphs) => paragraphs.map((p) => p.map((part) => (part.check ? `[${part.text}]` : part.text)).join(''))

describe('locate', () => {
  it('finds the words whatever their spacing, quotation marks and case', () => {
    const text = 'She said: “Prices  rose\nby 30%.” Thanks.'
    const [start, end] = locate(text, 'prices rose by 30%')
    expect(text.slice(start, end)).toBe('Prices  rose\nby 30%')
    expect(locate("It’s 6% now", "it's 6%")).toEqual([0, 7])
  })

  it('finds nothing for words that are not there, or for no words', () => {
    expect(locate('Prices rose.', 'prices fell')).toBeNull()
    expect(locate('Prices rose.', '  ')).toBeNull()
    expect(locate('', 'x')).toBeNull()
  })
})

describe('markParagraphs', () => {
  it('marks each claim in the text and keeps the rest as it is', () => {
    const text = 'Unemployment is 6%. Prices rose by 30%. Thank you.'
    const checks = [{ quote: 'Prices rose by 30%.' }, { quote: 'Unemployment is 6%.' }]
    expect(marked(markParagraphs(text, checks, quote))).toEqual(
      ['[Unemployment is 6%.] [Prices rose by 30%.] Thank you.'])
  })

  it('splits paragraphs at the line breaks, a mark across two becoming two marks', () => {
    const text = 'First line.\n\nPrices rose\nby 30%. End.'
    const p = markParagraphs(text, [{ quote: 'Prices rose by 30%.' }], quote)
    expect(marked(p)).toEqual(['First line.', '[Prices rose]', '[by 30%.] End.'])
    expect(p[1][0].check).toBe(p[2][0].check)
  })

  it('leaves out a claim it cannot find, and one that would overlap the first', () => {
    const text = 'Prices rose by 30% last year.'
    const checks = [{ quote: 'rose by 30%' }, { quote: 'by 30% last' }, { quote: 'nowhere' }]
    expect(marked(markParagraphs(text, checks, quote))).toEqual(['Prices [rose by 30%] last year.'])
  })

  it('gives the text back whole when nothing was checked', () => {
    expect(marked(markParagraphs('One.\nTwo.', [], quote))).toEqual(['One.', 'Two.'])
  })
})
