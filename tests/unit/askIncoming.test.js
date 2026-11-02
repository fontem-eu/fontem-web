/**
 * What reaches /ask from the extension, the share sheet and links.
 */
import { describe, it, expect } from 'vitest'
import { MAX_QUOTE, cleanSource, readIncoming } from '../../src/utils/askIncoming.js'

describe('readIncoming', () => {
  it('reads the extension: the fragment, and only its "Is this correct?" asks at once', () => {
    const hash = `#${new URLSearchParams({ quote: 'Spain got the most.', source: 'https://news.example/a?utm=1#x', auto: '1' })}`
    expect(readIncoming('', hash)).toEqual({
      question: '', quote: 'Spain got the most.', source: 'https://news.example/a', auto: true, trimmed: false })
  })

  it('reads the phone share sheet: the text, and the page when it arrives on its own', () => {
    const got = readIncoming(`?${new URLSearchParams({ title: 'News', text: 'Spain got the most.', url: 'https://news.example/a' })}`)
    expect(got).toMatchObject({ quote: 'Spain got the most.', source: 'https://news.example/a', auto: false })
  })

  it('splits what Android sends for a selection: quoted text, then the page', () => {
    const text = '"Spain got the most."\nhttps://news.example/a?ref=share'
    expect(readIncoming(`?${new URLSearchParams({ text })}`)).toMatchObject({
      quote: 'Spain got the most.', source: 'https://news.example/a' })
  })

  it('a shared page with no selection is a source and nothing to check', () => {
    expect(readIncoming(`?${new URLSearchParams({ text: 'https://news.example/a' })}`)).toMatchObject({
      quote: '', source: 'https://news.example/a' })
  })

  it('a link can ask a question, but never asks by itself', () => {
    expect(readIncoming('?q=How%20many%20contracts%3F&auto=1')).toMatchObject({
      question: 'How many contracts?', auto: false })
  })

  it('keeps to what the API accepts, and says when it cut', () => {
    const got = readIncoming('', `#${new URLSearchParams({ quote: 'x'.repeat(MAX_QUOTE + 5) })}`)
    expect(got.quote).toHaveLength(MAX_QUOTE)
    expect(got.trimmed).toBe(true)
  })
})

describe('cleanSource', () => {
  it('drops the query and fragment, where tokens live', () => {
    expect(cleanSource('https://a.example/p?token=secret#frag')).toBe('https://a.example/p')
  })

  it('takes only http(s) addresses', () => {
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'about:blank', 'not a url', '']) {
      expect(cleanSource(bad)).toBe('')
    }
  })
})
