import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { downloadElementAsImage, elementToPngBlob, exportFormats } from '../../src/utils/downloadViz.js'

// The module reaches straight for DOM download plumbing, so capture what it
// hands the browser rather than mocking the module's own internals: the
// filename a user ends up with, and the bytes inside the Blob, are the
// contract worth pinning.
let downloads
let blobs

function lastBlobText() {
  return blobs.length ? blobs[blobs.length - 1] : ''
}

beforeEach(() => {
  downloads = []
  blobs = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
    downloads.push({ href: this.href, filename: this.download })
  })
  global.URL.createObjectURL = vi.fn((blob) => {
    blobs.push(blob && blob.__text != null ? blob.__text : '')
    return 'blob:stub'
  })
  global.URL.revokeObjectURL = vi.fn()
  // jsdom ships no 2D context; the module composites onto a canvas it
  // creates itself, so the stub has to live on the prototype.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
    fillRect() {}, drawImage() {}, scale() {}, fillText() {}, beginPath() {}, arc() {}, fill() {},
    fillStyle: '', font: '', textAlign: '',
  }))
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockImplementation(() => 'data:image/png;base64,AAA')
  // jsdom's Blob does not expose its contents synchronously; keep the text.
  const RealBlob = global.Blob
  global.Blob = class extends RealBlob {
    constructor(parts, opts) {
      super(parts, opts)
      this.__text = (parts || []).join('')
    }
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

function elWith(html) {
  const el = document.createElement('div')
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('downloadElementAsImage — filename sanitisation', () => {
  // The name comes from a user-editable chart title and lands in the
  // Downloads folder, so anything path-like or exotic has to be neutralised.
  it('replaces characters that are unsafe in a filename', () => {
    downloadElementAsImage(elWith('<svg></svg>'), 'Q1/2026 spend: PT & ES')
    expect(downloads[0].filename).toBe('Q1_2026_spend_PT_ES.svg')
  })

  it('strips path traversal rather than preserving it', () => {
    downloadElementAsImage(elWith('<svg></svg>'), '../../etc/passwd')
    expect(downloads[0].filename).toBe('_etc_passwd.svg')
    expect(downloads[0].filename).not.toContain('..')
    expect(downloads[0].filename).not.toContain('/')
  })

  it('caps the length so the download does not break on long titles', () => {
    downloadElementAsImage(elWith('<svg></svg>'), 'a'.repeat(200))
    expect(downloads[0].filename).toBe(`${'a'.repeat(60)}.svg`)
  })

  it('falls back to "chart" when there is no usable name', () => {
    downloadElementAsImage(elWith('<svg></svg>'), '')
    downloadElementAsImage(elWith('<svg></svg>'), null)
    expect(downloads[0].filename).toBe('chart.svg')
    expect(downloads[1].filename).toBe('chart.svg')
  })

  it('collapses an all-unsafe name to a single underscore', () => {
    // Not the "chart" fallback: the substitution yields "_", which is
    // truthy, so it stands. Harmless, but pinned so the distinction is
    // deliberate rather than accidental.
    downloadElementAsImage(elWith('<svg></svg>'), '///')
    expect(downloads[0].filename).toBe('_.svg')
  })
})

describe('downloadElementAsImage — format dispatch', () => {
  // Documented contract at the top of the module: canvas wins over svg,
  // because a chart that has both renders its pixels in the canvas.
  it('prefers canvas (png) over an svg present in the same element', () => {
    const el = elWith('<svg></svg><canvas></canvas>')
    const canvas = el.querySelector('canvas')
    canvas.width = 10
    canvas.height = 10
    downloadElementAsImage(el, 'both')
    expect(downloads[0].filename).toBe('both.png')
  })

  it('exports an inline svg as .svg', () => {
    downloadElementAsImage(elWith('<svg><rect/></svg>'), 'vector')
    expect(downloads[0].filename).toBe('vector.svg')
  })

  it('declares the svg namespace so the file opens standalone', () => {
    downloadElementAsImage(elWith('<svg><rect/></svg>'), 'vector')
    expect(lastBlobText()).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(lastBlobText()).toContain('<?xml version="1.0" encoding="UTF-8"?>')
  })

  it('does nothing for a non-element', () => {
    downloadElementAsImage(null, 'x')
    downloadElementAsImage({}, 'x')
    expect(downloads).toHaveLength(0)
  })

  it('skips canvases with no dimensions instead of emitting a blank file', () => {
    const el = elWith('<canvas></canvas>')
    const canvas = el.querySelector('canvas')
    canvas.width = 0
    canvas.height = 0
    downloadElementAsImage(el, 'empty')
    expect(downloads).toHaveLength(0)
  })
})

describe('downloadElementAsImage — a map', () => {
  it('carries the credit the map shows for its basemap', () => {
    const texts = []
    HTMLCanvasElement.prototype.getContext.mockImplementation(() => ({
      fillRect() {}, drawImage() {}, scale() {}, beginPath() {}, arc() {}, fill() {},
      fillText: (text) => { texts.push(text) }, fillStyle: '', font: '', textAlign: '',
    }))
    const el = elWith('<canvas></canvas><div class="maplibregl-ctrl-attrib-inner"> © OpenStreetMap </div>')
    const canvas = el.querySelector('canvas')
    canvas.width = 300
    canvas.height = 200
    downloadElementAsImage(el, 'map', { title: 'Contracts per country' })
    expect(downloads[0].filename).toBe('map.png')
    expect(texts).toContain('Contracts per country')
    expect(texts).toContain(`${location.hostname} · © OpenStreetMap`)
  })

  // The owner, 2026-11-21: a two-variable map's scale was not in the picture.
  function drawn() {
    const ops = { texts: [], rects: [], dots: [] }
    HTMLCanvasElement.prototype.getContext.mockImplementation(() => {
      const ctx = {
        drawImage() {}, scale() {}, beginPath() {}, fill() {}, font: '', textAlign: '', fillStyle: '',
        arc: () => { ops.dots.push(ctx.fillStyle) },
        fillText: (text) => { ops.texts.push(text) },
        fillRect: (x, y, w, h) => { ops.rects.push({ x, y, w, h, color: ctx.fillStyle }) },
      }
      return ctx
    })
    return ops
  }
  function mapWith(html) {
    const el = elWith(`<canvas></canvas>${html}`)
    const canvas = el.querySelector('canvas')
    canvas.width = 300
    canvas.height = 200
    return el
  }
  const GRID = [['#e8e8e8', '#a8c9dc', '#67a9cf'], ['#f3bb92', '#afa18a', '#6c8882'], ['#fd8d3c', '#b77a39', '#706736']]

  it("draws a two-variable map's 3×3 key, high at the top right, and names both variables", () => {
    const ops = drawn()
    const key = JSON.stringify({ cells: GRID, y: 'rate', x: 'volume' }).replaceAll('"', '&quot;')
    downloadElementAsImage(mapWith(`<div data-legend-grid="${key}"></div>`), 'map')
    const cells = ops.rects.filter((r) => r.w === r.h && r.w < 30)
    expect(cells.map((r) => r.color).sort()).toEqual(GRID.flat().sort())
    const at = (color) => cells.find((r) => r.color === color)
    // var1 rises upward, var2 to the right.
    expect(at(GRID[2][0]).y).toBeLessThan(at(GRID[0][0]).y)
    expect(at(GRID[0][2]).x).toBeGreaterThan(at(GRID[0][0]).x)
    expect(ops.texts).toContain('rate ↑')
    expect(ops.texts).toContain('volume →')
  })

  it('writes a legend note as text, without a swatch', () => {
    const ops = drawn()
    downloadElementAsImage(mapWith('<i data-legend-label="10–20" data-legend-color="#fecc5c"></i><i data-legend-label="opacity = volume"></i>'), 'map')
    expect(ops.texts).toContain('10–20')
    expect(ops.texts).toContain('opacity = volume')
    expect(ops.dots).toEqual(['#fecc5c'])
  })
})

describe('downloadElementAsImage — text snapshot escaping', () => {
  // The HTML path falls back to a hand-built SVG when rasterising fails,
  // and that SVG interpolates page text directly. Unescaped markup there
  // produces a corrupt file at best and injected nodes at worst.
  it('escapes markup from element text into the generated svg', () => {
    const el = elWith('<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; "quotes"</p>')
    // Force the fallback: no canvas, no svg, and rasterising throws.
    el.getBoundingClientRect = () => { throw new Error('no layout') }
    downloadElementAsImage(el, 'snap')
    const svg = lastBlobText()
    expect(svg).toContain('&lt;script&gt;')
    expect(svg).not.toContain('<script>')
    expect(svg).toContain('&amp;')
    expect(svg).toContain('&quot;')
  })

  it('emits a well-formed svg for the fallback', () => {
    const el = elWith('<p>Total spend</p>')
    el.getBoundingClientRect = () => { throw new Error('no layout') }
    downloadElementAsImage(el, 'snap')
    const svg = lastBlobText()
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg.endsWith('</svg>')).toBe(true)
    expect(downloads[0].filename).toBe('snap.svg')
  })
})

// The owner, 2026-11-20, on the exports: "looking terrible". The bare <svg>
// went out: lines filled black (their `fill: none` lives in the page's
// stylesheet), text in 16px serif, no grid, no legend, no title, no
// background. A file has to carry its own look.
describe('downloadElementAsImage — a chart is exported as a figure', () => {
  const LINE_CSS = '.ln { fill: none; stroke: #123456; stroke-width: 2px } .tick { font-size: 10px; fill: #806753 }'
  function chart({ bg = 'rgb(246, 236, 220)' } = {}) {
    const style = document.createElement('style')
    style.textContent = LINE_CSS
    document.head.appendChild(style)
    const page = elWith(`<div style="background-color: ${bg}">
      <div class="target">
        <div><span data-legend-label="Portugal" data-legend-color="#1f5bc6">Portugal</span>
             <span data-legend-label="Spain" data-legend-color="#0b8a4b">Spain</span></div>
        <svg viewBox="0 0 760 340" class="mlc-svg" data-v-1a2b3c="">
          <path class="ln" d="M0 0 L10 10"/><text class="tick">2015</text>
        </svg>
      </div></div>`)
    return page.querySelector('.target')
  }

  it('writes the styles the page gave each element into the file', () => {
    downloadElementAsImage(chart(), 'c', { format: 'svg' })
    const path = lastBlobText().match(/<path[^>]*>/)[0]
    expect(path).toMatch(/fill:\s*none/)
    // As a browser computes it: rgb(), whatever the stylesheet wrote.
    expect(path).toMatch(/stroke:\s*rgb\(18, 52, 86\)/)
    expect(lastBlobText().match(/<text[^>]*>2015/)[0]).toMatch(/font-size:\s*10px/)
    // Page-only attributes go: a file has no stylesheet for them to match.
    expect(lastBlobText()).not.toContain('class="ln"')
    expect(lastBlobText()).not.toContain('data-v-1a2b3c')
  })

  it('heads it with its title and draws its legend', () => {
    downloadElementAsImage(chart(), 'c', { format: 'svg', title: 'House prices <2024> & rents' })
    const svg = lastBlobText()
    expect(svg).toContain('>House prices &lt;2024&gt; &amp; rents</text>')
    expect(svg).toMatch(/<circle[^>]*fill="#1f5bc6"/)
    expect(svg).toContain('>Portugal</text>')
    expect(svg).toContain('>Spain</text>')
  })

  it('puts it on the background it is shown on, at a size of its own', () => {
    downloadElementAsImage(chart({ bg: 'rgb(42, 34, 53)' }), 'c', { format: 'svg' })
    const svg = lastBlobText()
    expect(svg).toContain('<rect width="100%" height="100%" fill="rgb(42, 34, 53)"/>')
    expect(svg).toMatch(/^<\?xml[^>]*>\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="\d+" height="\d+"/)
    // The chart itself is placed with a size: viewers otherwise stretch a viewBox-only svg.
    expect(svg).toMatch(/<svg[^>]*viewBox="0 0 760 340"[^>]*width="760"[^>]*height="340"|<svg[^>]*width="760"[^>]*height="340"[^>]*viewBox="0 0 760 340"/)
  })

  it('wraps a long title to three lines at most, ending in an ellipsis', () => {
    const title = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ')
    downloadElementAsImage(chart(), 'c', { format: 'svg', title })
    const lines = [...lastBlobText().matchAll(/<text[^>]*font-size="16"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1])
    expect(lines).toHaveLength(3)
    expect(lines[2].endsWith('…')).toBe(true)
    expect(lines.join(' ')).toContain('word0 word1')
  })

  it('looks through a see-through parent for the background', () => {
    const outer = elWith('<div style="background-color: rgba(0, 0, 0, 0)"><svg viewBox="0 0 10 10"></svg></div>')
    outer.style.backgroundColor = 'rgba(0, 0, 0, 0)'
    outer.parentElement.style.backgroundColor = 'rgb(1, 2, 3)'
    downloadElementAsImage(outer.firstElementChild, 'c', { format: 'svg' })
    expect(lastBlobText()).toContain('fill="rgb(1, 2, 3)"/>')
    outer.parentElement.style.backgroundColor = ''
  })

  it('draws a png from that figure', async () => {
    let drawn = null
    vi.stubGlobal('Image', class {
      set src(v) { drawn = decodeURIComponent(v.split(',')[1]); queueMicrotask(() => this.onload()) }
    })
    downloadElementAsImage(chart(), 'House prices', { format: 'png', title: 'House prices' })
    await Promise.resolve()
    expect(downloads.map((d) => d.filename)).toEqual(['House_prices.png'])
    expect(drawn).toContain('>House prices</text>')
    vi.unstubAllGlobals()
  })

  it('hands over the svg when the browser will not draw the png', async () => {
    vi.stubGlobal('Image', class { set src(_v) { queueMicrotask(() => this.onerror()) } })
    downloadElementAsImage(chart(), 'c', { format: 'png' })
    await Promise.resolve()
    expect(downloads.map((d) => d.filename)).toEqual(['c.svg'])
    vi.unstubAllGlobals()
  })

  it('gives the same figure as a png Blob, for a story\'s cover, and nothing for a table', async () => {
    let drawn = null
    vi.stubGlobal('Image', class {
      set src(v) { drawn = decodeURIComponent(v.split(',')[1]); queueMicrotask(() => this.onload()) }
    })
    const png = new Blob(['png'], { type: 'image/png' })
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(png))
    expect(await elementToPngBlob(chart())).toBe(png)
    // The chart, drawn as the download draws it: its legend included.
    expect(drawn).toContain('>Portugal</text>')
    expect(downloads).toHaveLength(0)
    expect(await elementToPngBlob(elWith('<table><tr><td>1</td></tr></table>'))).toBeNull()
    expect(await elementToPngBlob(null)).toBeNull()
    vi.unstubAllGlobals()
  })

  it('offers svg only for a chart drawn in svg', () => {
    expect(exportFormats(elWith('<svg></svg>'))).toEqual(['png', 'svg'])
    expect(exportFormats(elWith('<svg></svg><canvas></canvas>'))).toEqual(['png'])
    expect(exportFormats(elWith('<table></table>'))).toEqual(['png'])
    expect(exportFormats(null)).toEqual([])
  })
})
