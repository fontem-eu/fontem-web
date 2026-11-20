/**
 * A chart the story's text names before the chart exists.
 *
 * Production, 2026-11-19, the World Children's Day story. The assistant
 * wrote the body first, with `[[chart: <plot name>]]` where each of five
 * charts belonged, and proposed the charts after it. Applied in that order,
 * the body's markers had no charts to resolve to and stayed in the article
 * as literal brackets, and the charts went to the end.
 *
 * Driven through a REAL Tiptap editor, like widgetInsertionAppends: a
 * recording mock cannot show where ProseMirror actually put a node.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { WidgetNode } from '../../src/extensions/WidgetNode.js'
import {
  placeholderLabel, placeholderIndexFor, withoutPlaceholders,
} from '../../src/utils/chartPlaceholders.js'

const ensureProject = vi.fn()
const getPlot = vi.fn()
vi.mock('../../src/api/community.js', () => ({ updateReport: vi.fn().mockResolvedValue({}) }))
vi.mock('../../src/utils/sanitize.js', () => ({ sanitizeHtml: vi.fn((x) => x) }))
vi.mock('../../src/composables/useStudio.js', () => ({
  useStudio: () => ({ ensureProject, getPlot }),
}))

import { executeProposal } from '../../src/composables/useEditProposals.js'

const SPEC = {
  chart: 'bar_h', x: 'country', y: 'rate',
  sources: [{ name: 's', lang: 'sql', query: 'select 1' }],
  transform: 'SELECT * FROM s', series: [], corrCols: [],
}
const NAMES = ['Child poverty rate', 'Early school leavers', 'Childcare enrolment']
const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })

function blocks(editor) {
  const out = []
  editor.state.doc.forEach((node) => {
    out.push(node.type.name === 'widget' ? `chart:${node.attrs.title}` : node.textContent)
  })
  return out
}

beforeEach(() => {
  ensureProject.mockReset().mockResolvedValue({})
  getPlot.mockReset()
})

describe('a body written before its charts', () => {
  it('keeps a placeholder for each chart, and each chart fills its own', async () => {
    const editor = new Editor({ extensions: [StarterKit, WidgetNode], content: '<p>Draft.</p>' })
    const html = NAMES.map((n, i) => `<p>Point ${i + 1}.</p><p>[[chart: ${n}]]</p>`).join('')
    const body = await executeProposal('r1', {
      action: 'replace_body', params: { content: `${html}<p>Sources.</p>` },
    }, { editor })
    expect(body.ok).toBe(true)
    expect(blocks(editor)).toContain('[[chart: Early school leavers]]')

    // Applied in the reverse order, to show it is the name that places a
    // chart, not the order the cards come in.
    for (const name of [...NAMES].reverse()) {
      getPlot.mockReturnValue({ id: name, name, spec: SPEC })
      const res = await executeProposal('r1', {
        action: 'insert_studio_plot', params: { project_id: 'proj', plot_id: name },
      }, { editor })
      expect(res.ok).toBe(true)
    }
    expect(blocks(editor)).toEqual([
      'Point 1.', 'chart:Child poverty rate',
      'Point 2.', 'chart:Early school leavers',
      'Point 3.', 'chart:Childcare enrolment',
      'Sources.',
    ])
    editor.destroy()
  })

  it('places a chart no placeholder names as before, leaving the placeholders alone', async () => {
    const editor = new Editor({
      extensions: [StarterKit, WidgetNode],
      content: '<p>Intro.</p><p>[[chart: Something else]]</p>',
    })
    getPlot.mockReturnValue({ id: 'x', name: 'Child poverty rate', spec: SPEC })
    await executeProposal('r1', {
      action: 'insert_studio_plot', params: { project_id: 'proj', plot_id: 'x' },
    }, { editor })
    expect(blocks(editor)).toContain('[[chart: Something else]]')
    expect(blocks(editor)).toContain('chart:Child poverty rate')
    editor.destroy()
  })
})

describe('a chart keeps its name', () => {
  it('survives the editor, so its marker and its placeholder can find it', async () => {
    const editor = new Editor({ extensions: [StarterKit, WidgetNode], content: '<p>x</p>' })
    getPlot.mockReturnValue({ id: 'p', name: 'Child poverty rate', spec: SPEC })
    await executeProposal('r1', {
      action: 'insert_studio_plot', params: { project_id: 'proj', plot_id: 'p' },
    }, { editor })
    const widget = editor.getJSON().content.find((n) => n.type === 'widget')
    expect(widget.attrs.title).toBe('Child poverty rate')
    // A label for the text, not a tooltip over the chart.
    expect(editor.getHTML()).not.toContain('title=')
    editor.destroy()
  })
})

describe('placeholders as data', () => {
  it('is a paragraph holding only an unnumbered marker', () => {
    expect(placeholderLabel(p('[[chart: Child poverty]]'))).toBe('Child poverty')
    expect(placeholderLabel(p('[[chart 2: Child poverty]]'))).toBeNull()
    expect(placeholderLabel(p('See [[chart: Child poverty]] below'))).toBeNull()
    expect(placeholderLabel({ type: 'heading', content: [{ type: 'text', text: '[[chart: x]]' }] }))
      .toBeNull()
  })

  it('matches a shortened name only when nothing else could match', () => {
    const labels = [null, 'Child poverty rate', null, 'Early school leavers']
    expect(placeholderIndexFor(labels, 'child poverty rate')).toBe(1)
    expect(placeholderIndexFor(labels, 'Child poverty rate by country, 2015-2024')).toBe(1)
    // Two placeholders both inside the name: a guess, so neither.
    expect(placeholderIndexFor(['Child rate EU', 'Child rate'], 'Child rate EU, 2024')).toBeNull()
  })

  it('never reaches a reader', () => {
    const doc = { type: 'doc', content: [p('Text.'), p('[[chart: Missing]]'), p('More.')] }
    expect(withoutPlaceholders(doc).content).toEqual([p('Text.'), p('More.')])
    // Unchanged documents come back as they were, not as copies.
    const plain = { type: 'doc', content: [p('Text.')] }
    expect(withoutPlaceholders(plain)).toBe(plain)
  })
})
