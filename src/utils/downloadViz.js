/**
 * Download a visualization element as an image.
 *
 * One generic helper used by the shared actions menu (PocketButton) so every
 * viz exports the same way:
 *   - inline <svg> (d3 bar charts, line charts, gauges) -> a figure, as .svg
 *     or as a .png drawn from it
 *   - one or more <canvas> (time-series charts,        -> a figure, as .png
 *     maplibre maps, sigma graph layers)                  (layers composited
 *                                                          in order)
 *   - anything else (HTML cards/tables/tiles)          -> .png via an SVG
 *     <foreignObject> raster, falling back to a text snapshot if the
 *     browser blocks/taints the image.
 *
 * A figure is what a reader would want to paste somewhere: the chart on the
 * page's own background, with its title above, its legend, and the site it
 * came from in small print below. A chart's look lives in the page's
 * stylesheet (scoped classes, theme variables), which a file opened on its
 * own does not have, so each element's computed style is written into it.
 * Until 2026-11-20 the bare <svg> was exported: a line's path, no longer told
 * `fill: none`, filled black, text fell back to 16px serif, the grid vanished,
 * and the legend and title (HTML around the svg) were not in the file.
 */

const PNG_SCALE = 2
const PAD = 20

// The presentation properties charts set from CSS. Copied, resolved, onto
// every element of the exported svg.
const SVG_STYLE_PROPS = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
  'stroke-linecap', 'stroke-linejoin', 'opacity', 'visibility', 'display',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing',
  'text-anchor', 'dominant-baseline',
]

function sanitize(name) {
  return String(name || 'chart').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 60) || 'chart'
}

function triggerDownload(href, filename, revoke) {
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  if (revoke && typeof URL.revokeObjectURL === 'function') {
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
}

function escapeXml(s) {
  return s.replace(/[<>&'"]/g, (c) => (
    { '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]
  ))
}

function blobUrl(text, type) {
  return URL.createObjectURL(new Blob([text], { type }))
}

function isTransparent(color) {
  if (!color || color === 'transparent') return true
  // rgba(r, g, b, a): see-through when its alpha is zero.
  return color.startsWith('rgba(') && Number(color.slice(color.lastIndexOf(',') + 1, -1)) === 0
}

// The colours and type the element is shown in: its first opaque background
// up the tree, its text colour, the theme's muted ink, its font.
function lookOf(el) {
  let bg = '#ffffff'
  for (let n = el; n?.nodeType === 1; n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor
    if (!isTransparent(c)) { bg = c; break }
  }
  const cs = getComputedStyle(el)
  return {
    bg,
    ink: cs.color || '#222222',
    muted: cs.getPropertyValue('--muted').trim() || cs.color || '#666666',
    font: cs.fontFamily || 'system-ui, sans-serif',
  }
}

let measurer
function textWidth(text, px, weight, font) {
  if (measurer === undefined) {
    try { measurer = document.createElement('canvas').getContext('2d') || null } catch { measurer = null }
  }
  if (measurer && typeof measurer.measureText === 'function') {
    measurer.font = `${weight} ${px}px ${font}`
    const w = measurer.measureText(text).width
    if (w) return w
  }
  return text.length * px * 0.56
}

// Greedy word wrap, at most three lines; the last one ends in an ellipsis
// when the text runs on.
function wrap(text, maxW, px, weight, font) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (line && textWidth(next, px, weight, font) > maxW) { lines.push(line); line = word } else line = next
  }
  if (line) lines.push(line)
  if (lines.length > 3) {
    lines.length = 3
    const words = lines[2].split(' ')
    if (words.length > 1) words.pop()
    lines[2] = `${words.join(' ')}…`
  }
  return lines
}

// Legend entries a chart marks with data-legend-label (+ data-legend-color;
// an entry without one is a note, drawn as text alone).
function legendOf(el) {
  return Array.from(el.querySelectorAll('[data-legend-label]')).map((n) => ({
    label: n.dataset.legendLabel,
    color: n.dataset.legendColor || null,
  }))
}

// A two-variable map's 3×3 key, from data-legend-grid: { cells, y, x },
// cells[i1][i2] for var1 (y) class i1 and var2 (x) class i2, 0 = low.
function gridOf(el) {
  const node = el.querySelector('[data-legend-grid]')
  if (!node) return null
  try {
    const grid = JSON.parse(node.dataset.legendGrid)
    return grid.cells?.length === 3 ? grid : null
  } catch { return null }
}

// The credit a map shows for its basemap (© OpenStreetMap) goes with the
// picture, as on screen.
function creditOf(el) {
  const attrib = el.querySelector('.maplibregl-ctrl-attrib-inner')
  return attrib ? attrib.textContent.trim() : ''
}

function sourceLine(credit) {
  const host = (typeof location !== 'undefined' && location.hostname) || ''
  return [host.startsWith('www.') ? host.slice(4) : host, credit].filter(Boolean).join(' · ')
}

/**
 * Where everything around the chart goes: a list of drawing ops (title,
 * legend, source line) and the spot for the chart itself, so the svg and
 * the canvas renderers draw the same figure.
 */
const CELL = 14
const CELL_GAP = 2

// The legend row(s) from `y`, wrapping at W; returns where they end. An entry
// with a colour gets a dot, one without is a note in muted ink.
function legendOps(ops, legend, { y, W, look }) {
  let x = PAD
  y += 12
  for (const item of legend) {
    const dot = item.color ? 14 : 0
    const w = dot + textWidth(item.label, 12, 400, look.font)
    if (x > PAD && x + w > W - PAD) { x = PAD; y += 18 }
    if (dot) ops.push({ kind: 'dot', x: x + 5, y: y - 4, r: 5, color: item.color })
    ops.push({ kind: 'text', x: x + dot, y, text: item.label, px: 12, weight: 400, color: dot ? look.ink : look.muted })
    x += w + 16
  }
  return y + 10
}

// A 3×3 key from `y`: var1 up the side (high at the top), var2 along the
// bottom. Returns where it ends.
function gridOps(ops, grid, { y, look }) {
  y += 14
  ops.push({ kind: 'text', x: PAD, y, text: `${grid.y} ↑`, px: 11, weight: 600, color: look.muted })
  const top = y + 6
  const step = CELL + CELL_GAP
  grid.cells.forEach((row, i1) => row.forEach((color, i2) => {
    ops.push({ kind: 'rect', x: PAD + i2 * step, y: top + (2 - i1) * step, w: CELL, h: CELL, color })
  }))
  ops.push({ kind: 'text', x: PAD + 3 * step + 6, y: top + 3 * step - 5, text: `${grid.x} →`, px: 11, weight: 600, color: look.muted })
  return top + 3 * step + 10
}

function layout({ title, legend, grid, body, look, credit }) {
  const W = Math.max(Math.round(body.w) + PAD * 2, 360)
  const inner = W - PAD * 2
  const ops = []
  let y = PAD
  for (const line of wrap(title, inner, 16, 600, look.font)) {
    y += 16
    ops.push({ kind: 'text', x: PAD, y, text: line, px: 16, weight: 600, color: look.ink })
    y += 5
  }
  if (ops.length) y += 8
  if (legend.length) y = legendOps(ops, legend, { y, W, look })
  if (grid) y = gridOps(ops, grid, { y, look })
  const at = { x: PAD + Math.max(0, (inner - body.w) / 2), y }
  y += body.h
  const source = sourceLine(credit)
  if (source) {
    y += 18
    ops.push({ kind: 'text', x: W - PAD, y, text: source, px: 11, weight: 400, color: look.muted, anchor: 'end' })
  }
  return { W, H: Math.ceil(y + PAD - 4), ops, at }
}

function inlineSvgStyles(src, dst) {
  const cs = getComputedStyle(src)
  const style = SVG_STYLE_PROPS
    .map((prop) => [prop, cs.getPropertyValue(prop)])
    .filter(([, value]) => value)
    .map(([prop, value]) => `${prop}:${value}`)
    .join(';')
  if (style) dst.setAttribute('style', style)
  for (const attr of Array.from(dst.attributes)) {
    if (attr.name === 'class' || attr.name.startsWith('data-')) dst.removeAttribute(attr.name)
  }
  const sc = src.children
  const dc = dst.children
  for (let i = 0; i < sc.length && i < dc.length; i++) inlineSvgStyles(sc[i], dc[i])
}

function svgSize(svg) {
  const rect = svg.getBoundingClientRect()
  let vb = null
  try { vb = svg.viewBox?.baseVal || null } catch { vb = null }
  const w = rect.width || Number(svg.getAttribute('width')) || vb?.width || 600
  const h = rect.height || Number(svg.getAttribute('height')) || vb?.height || 300
  return { w: Math.round(w), h: Math.round(h) }
}

function svgFigure(svg, { title, legend, grid, look, credit }) {
  const body = svgSize(svg)
  const fig = layout({ title, legend, grid, body, look, credit })
  const chart = svg.cloneNode(true)
  inlineSvgStyles(svg, chart)
  chart.setAttribute('x', fig.at.x)
  chart.setAttribute('y', fig.at.y)
  chart.setAttribute('width', body.w)
  chart.setAttribute('height', body.h)
  const parts = [`<rect width="100%" height="100%" fill="${escapeXml(look.bg)}"/>`]
  for (const op of fig.ops) {
    if (op.kind === 'dot') {
      parts.push(`<circle cx="${op.x}" cy="${op.y}" r="${op.r}" fill="${escapeXml(op.color)}"/>`)
    } else if (op.kind === 'rect') {
      parts.push(`<rect x="${op.x}" y="${op.y}" width="${op.w}" height="${op.h}" fill="${escapeXml(op.color)}"/>`)
    } else {
      const anchor = op.anchor ? ` text-anchor="${op.anchor}"` : ''
      parts.push(`<text x="${op.x}" y="${op.y}" font-size="${op.px}" font-weight="${op.weight}" `
        + `fill="${escapeXml(op.color)}"${anchor}>${escapeXml(op.text)}</text>`)
    }
  }
  parts.push(new XMLSerializer().serializeToString(chart))
  const markup = '<?xml version="1.0" encoding="UTF-8"?>\n'
    + `<svg xmlns="http://www.w3.org/2000/svg" width="${fig.W}" height="${fig.H}" `
    + `viewBox="0 0 ${fig.W} ${fig.H}" font-family="${escapeXml(look.font)}">${parts.join('')}</svg>`
  return { markup, W: fig.W, H: fig.H }
}

// A figure's loaded svg image drawn on a canvas at PNG_SCALE.
function drawFigure(img, fig) {
  const out = document.createElement('canvas')
  out.width = fig.W * PNG_SCALE
  out.height = fig.H * PNG_SCALE
  const ctx = out.getContext('2d')
  ctx.scale(PNG_SCALE, PNG_SCALE)
  ctx.drawImage(img, 0, 0, fig.W, fig.H)
  return out
}

const svgDataUrl = (fig) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fig.markup)

// Draws a figure's svg at PNG_SCALE. A browser that will not rasterise it
// (or taints the canvas) gets the svg instead: a file in another format
// beats no file.
function downloadSvgAsPng(fig, name) {
  const asSvg = () => triggerDownload(blobUrl(fig.markup, 'image/svg+xml'), `${name}.svg`, true)
  const img = new Image()
  img.onload = () => {
    try { triggerDownload(drawFigure(img, fig).toDataURL('image/png'), `${name}.png`) } catch { asSvg() }
  }
  img.onerror = asSvg
  img.src = svgDataUrl(fig)
}

// The same canvas, for a caller that wants it rather than a file; null
// where the browser will not rasterise the svg.
function svgFigureCanvas(fig) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(drawFigure(img, fig))
    img.onerror = () => resolve(null)
    img.src = svgDataUrl(fig)
  })
}

function drawOps(ctx, ops, font) {
  for (const op of ops) {
    ctx.fillStyle = op.color
    if (op.kind === 'dot') {
      ctx.beginPath()
      ctx.arc(op.x, op.y, op.r, 0, Math.PI * 2)
      ctx.fill()
    } else if (op.kind === 'rect') {
      ctx.fillRect(op.x, op.y, op.w, op.h)
    } else {
      ctx.font = `${op.weight} ${op.px}px ${font}`
      ctx.textAlign = op.anchor === 'end' ? 'right' : 'left'
      ctx.fillText(op.text, op.x, op.y)
    }
  }
}

// Every canvas layer (a single chart/map canvas, or sigma's stacked WebGL +
// label layers) composited into the figure; null for empty layers.
function canvasesFigure(canvases, { title, legend, grid, look, credit }) {
  let w = 0
  let h = 0
  for (const c of canvases) { w = Math.max(w, c.width); h = Math.max(h, c.height) }
  if (!w || !h) return null
  const shown = canvases[0].getBoundingClientRect()
  const body = { w: Math.round(shown.width) || w, h: Math.round(shown.height) || h }
  const fig = layout({ title, legend, grid, body, look, credit })
  const out = document.createElement('canvas')
  out.width = fig.W * PNG_SCALE
  out.height = fig.H * PNG_SCALE
  const ctx = out.getContext('2d')
  ctx.scale(PNG_SCALE, PNG_SCALE)
  ctx.fillStyle = look.bg
  ctx.fillRect(0, 0, fig.W, fig.H)
  drawOps(ctx, fig.ops, look.font)
  for (const c of canvases) {
    try { ctx.drawImage(c, fig.at.x, fig.at.y, body.w, body.h) } catch { /* a tainted/empty layer — skip */ }
  }
  return out
}

function downloadCanvases(canvases, name, frame) {
  const out = canvasesFigure(canvases, frame)
  if (!out) return
  try {
    triggerDownload(out.toDataURL('image/png'), `${name}.png`)
  } catch { /* cross-origin tainted — nothing we can do client-side */ }
}

function downloadTextSnapshot(el, name) {
  const lines = (el.innerText || el.textContent || '')
    .trim().split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 30)
  const w = 360
  const lh = 24
  const pad = 18
  const h = pad * 2 + lh * (lines.length || 1)
  const texts = lines.map((t, i) =>
    `<text x="${w / 2}" y="${pad + lh * (i + 1) - 6}" text-anchor="middle" `
    + `font-family="sans-serif" font-size="${i === 0 ? 20 : 13}" fill="#111">${escapeXml(t)}</text>`,
  ).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`
    + `<rect width="100%" height="100%" fill="#ffffff"/>${texts}</svg>`
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  triggerDownload(url, `${name}.svg`, true)
}

function inlineStyles(src, dst) {
  // Copy computed styles down the cloned tree so the foreignObject raster
  // keeps the on-screen look (scoped CSS / CSS vars don't survive otherwise).
  const cs = getComputedStyle(src)
  let css = ''
  for (const prop of cs) {
    css += `${prop}:${cs.getPropertyValue(prop)};`
  }
  dst.setAttribute('style', css)
  const sc = src.children
  const dc = dst.children
  for (let i = 0; i < sc.length && i < dc.length; i++) inlineStyles(sc[i], dc[i])
}

function rasterizeHtml(el, name) {
  try {
    const rect = el.getBoundingClientRect()
    const w = Math.max(1, Math.ceil(rect.width)) || 360
    const h = Math.max(1, Math.ceil(rect.height)) || 160
    const clone = el.cloneNode(true)
    inlineStyles(el, clone)
    const xhtml = new XMLSerializer().serializeToString(clone)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`
      + `<foreignObject width="100%" height="100%">`
      + `<div xmlns="http://www.w3.org/1999/xhtml" style="background:#fff">${xhtml}</div>`
      + `</foreignObject></svg>`
    const img = new Image()
    img.onload = () => {
      const out = document.createElement('canvas')
      out.width = w
      out.height = h
      const ctx = out.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0)
      try { triggerDownload(out.toDataURL('image/png'), `${name}.png`) } catch { downloadTextSnapshot(el, name) }
    }
    img.onerror = () => downloadTextSnapshot(el, name)
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  } catch {
    downloadTextSnapshot(el, name)
  }
}

/** The formats an element can be downloaded in: a chart drawn in svg as
 * either, anything else as a png. */
export function exportFormats(el) {
  if (!el || typeof el.querySelector !== 'function') return []
  if (!el.querySelector('canvas') && el.querySelector('svg')) return ['png', 'svg']
  return ['png']
}

/**
 * Download `el` as an image named after `name`. `title` heads the figure;
 * `format` ('png' | 'svg') applies to svg charts, which otherwise download
 * as .svg (canvases are always .png).
 */
export function downloadElementAsImage(el, name, { format, title = '' } = {}) {
  if (!el || typeof el.querySelectorAll !== 'function') return
  const base = sanitize(name)
  const frame = { title, legend: legendOf(el), grid: gridOf(el), look: lookOf(el), credit: creditOf(el) }
  const canvases = Array.from(el.querySelectorAll('canvas'))
  if (canvases.length) return downloadCanvases(canvases, base, frame)
  const svg = el.querySelector('svg')
  if (svg) {
    const fig = svgFigure(svg, frame)
    if (format === 'png') return downloadSvgAsPng(fig, base)
    return triggerDownload(blobUrl(fig.markup, 'image/svg+xml'), `${base}.svg`, true)
  }
  return rasterizeHtml(el, base)
}

function pngBlob(canvas) {
  return new Promise((resolve) => {
    try { canvas.toBlob((blob) => resolve(blob || null), 'image/png') } catch { resolve(null) }
  })
}

/**
 * `el`'s chart as a PNG figure (the one "Download PNG" saves), as a Blob:
 * a story's cover. Null for anything that is not a chart drawn in svg or on
 * a canvas — a table or a card is no picture of a story — and wherever the
 * browser will not draw it.
 */
export async function elementToPngBlob(el, { title = '' } = {}) {
  if (!el || typeof el.querySelectorAll !== 'function') return null
  const frame = { title, legend: legendOf(el), grid: gridOf(el), look: lookOf(el), credit: creditOf(el) }
  const canvases = Array.from(el.querySelectorAll('canvas'))
  if (canvases.length) {
    const out = canvasesFigure(canvases, frame)
    return out ? pngBlob(out) : null
  }
  const svg = el.querySelector('svg')
  if (!svg) return null
  const out = await svgFigureCanvas(svgFigure(svg, frame))
  return out ? pngBlob(out) : null
}
