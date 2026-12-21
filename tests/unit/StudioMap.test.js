import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

// maplibre needs a real GL context — fake the map; call the load handler so render() runs.
const layerHandlers = {}
const paints = [] // every paint property the map was given: [layer, property, value]
vi.mock('maplibre-gl', () => {
  const makeMap = () => ({
    addControl() {},
    on(evt, layerOrCb, cb) {
      if (evt === 'load' && typeof layerOrCb === 'function') { layerOrCb(); return }
      if (typeof cb === 'function') layerHandlers[`${evt}:${layerOrCb}`] = cb
    },
    once(evt, cb) { if (evt === 'load') cb() },
    isStyleLoaded: () => true, getSource: () => null, addSource() {}, addLayer() {}, remove() {},
    setPaintProperty: (...a) => { paints.push(a) },
    getCanvas: () => ({ style: {} }),
  })
  // maplibre-gl 6 has no default export — these are named.
  // setWorkerUrl: src/lib/maplibre.js points the library at its bundled worker on import.
  return { Map: vi.fn(function () { return makeMap() }), NavigationControl: vi.fn(function () { return {} }), setWorkerUrl: vi.fn() }
})
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}))
const fetchBoundaries = vi.fn()
vi.mock('../../src/api/geo.js', () => ({ fetchBoundaries: (...a) => fetchBoundaries(...a) }))

import StudioMap from '../../src/components/StudioMap.vue'
import { useAtlasPalette } from '../../src/composables/useAtlasPalette.js'
import { PALETTE_CATALOG, NULL_COLOR, bivariateGrid } from '../../src/widgets/atlas/colorScale.js'

const { setPalette } = useAtlasPalette()

// The colour maplibre would fill a region with, given the region's
// properties: the subset of its expression language the map uses.
function paintOf(expr, props) {
  if (!Array.isArray(expr)) return expr
  const [op, ...args] = expr
  if (op === 'get') return props[args[0]]
  if (op === '==') return paintOf(args[0], props) === paintOf(args[1], props)
  if (op === 'case') {
    for (let i = 0; i + 1 < args.length; i += 2) if (paintOf(args[i], props)) return paintOf(args[i + 1], props)
    return paintOf(args[args.length - 1], props)
  }
  if (op === 'match') {
    const v = paintOf(args[0], props)
    for (let i = 1; i + 1 < args.length; i += 2) if (args[i] === v) return args[i + 1]
    return args[args.length - 1]
  }
  if (op === 'step') {
    let out = args[1]
    for (let i = 2; i < args.length; i += 2) if (paintOf(args[0], props) >= args[i]) out = args[i + 1]
    return out
  }
  throw new Error(`paintOf: ${op}`)
}
const lastFill = () => paints.filter(([layer, prop]) => layer === 'nuts-fill' && prop === 'fill-color').at(-1)[2]
const fillOf = (value) => paintOf(lastFill(), value == null ? { hasData: 0, value: 0 } : { hasData: 1, value })

// Five regions with a row each and one without.
const SIX = { type: 'FeatureCollection', features: ['AA', 'BB', 'CC', 'DD', 'EE', 'NV'].map((c) => ({ properties: { nuts_code: c } })) }
const mapOf = (values) => mount(StudioMap, { props: {
  rows: values.map((v, i) => [['AA', 'BB', 'CC', 'DD', 'EE'][i], v]),
  columns: ['region', 'value'], geoCol: 'region', valueCol: 'value', level: 0,
} })

describe('StudioMap (studio choropleth)', () => {
  beforeEach(() => { fetchBoundaries.mockReset(); paints.length = 0 })
  afterEach(() => { setPalette('auto') })

  it('joins rows to boundaries by NUTS code and reports coverage', async () => {
    fetchBoundaries.mockResolvedValue({ type: 'FeatureCollection', features: [
      { properties: { nuts_code: 'DE' } }, { properties: { nuts_code: 'FR' } }, { properties: { nuts_code: 'ES' } },
    ] })
    const w = mount(StudioMap, { props: {
      rows: [['DE', 100], ['FR', 250]], columns: ['region', 'value'], geoCol: 'region', valueCol: 'value', level: 0,
    } })
    await flushPromises()
    expect(fetchBoundaries).toHaveBeenCalledWith(0)
    expect(w.find('[data-testid="map-coverage"]').text()).toContain('matched 2 of 2')
  })

  it('joins alpha-3 data via the boundaries country_a3 property', async () => {
    fetchBoundaries.mockResolvedValue({ type: 'FeatureCollection', features: [
      { properties: { nuts_code: 'HU', country_a3: 'HUN' } },
      { properties: { nuts_code: 'DE', country_a3: 'DEU' } },
    ] })
    const w = mount(StudioMap, { props: {
      rows: [['HUN', 47], ['DEU', 22]], columns: ['country', 'pct'], geoCol: 'country', valueCol: 'pct', level: 0,
    } })
    await flushPromises()
    expect(w.find('[data-testid="map-coverage"]').text()).toContain('matched 2 of 2')
  })

  it('warns when nothing matches (wrong column/level)', async () => {
    fetchBoundaries.mockResolvedValue({ type: 'FeatureCollection', features: [{ properties: { nuts_code: 'DE' } }] })
    const w = mount(StudioMap, { props: {
      rows: [['XX', 1], ['YY', 2]], columns: ['g', 'v'], geoCol: 'g', valueCol: 'v', level: 2,
    } })
    await flushPromises()
    expect(fetchBoundaries).toHaveBeenCalledWith(2)
    expect(w.find('[data-testid="map-coverage"]').text()).toContain('wrong column/level')
  })

  it('bivariate choropleth renders the 3×3 key from a 2nd value column', async () => {
    fetchBoundaries.mockResolvedValue({ type: 'FeatureCollection', features: [
      { properties: { nuts_code: 'DE' } }, { properties: { nuts_code: 'FR' } },
      { properties: { nuts_code: 'ES' } }, { properties: { nuts_code: 'IT' } },
    ] })
    const w = mount(StudioMap, { props: {
      rows: [['DE', 10, 1], ['FR', 20, 5], ['ES', 30, 9], ['IT', 40, 3]],
      columns: ['region', 'rate', 'volume'], geoCol: 'region', valueCol: 'rate',
      value2Col: 'volume', bivariate: 'choropleth', level: 0,
    } })
    await flushPromises()
    const key = w.find('[data-testid="map-legend-biv"]')
    expect(key.exists()).toBe(true)
    expect(key.findAll('.biv-cell').length).toBe(9)
    expect(key.text()).toContain('rate')
    expect(key.text()).toContain('volume')
    expect(w.find('[data-testid="map-coverage"]').text()).toContain('matched 4 of 4')
  })

  it('value-by-alpha mode shows the colour classes + opacity legend', async () => {
    fetchBoundaries.mockResolvedValue({ type: 'FeatureCollection', features: [
      { properties: { nuts_code: 'DE' } }, { properties: { nuts_code: 'FR' } }, { properties: { nuts_code: 'ES' } },
    ] })
    const w = mount(StudioMap, { props: {
      rows: [['DE', 10, 1], ['FR', 20, 5], ['ES', 30, 9]],
      columns: ['region', 'rate', 'volume'], geoCol: 'region', valueCol: 'rate',
      value2Col: 'volume', bivariate: 'alpha', level: 0,
    } })
    await flushPromises()
    const leg = w.find('[data-testid="map-legend-alpha"]')
    expect(leg.exists()).toBe(true)
    expect(leg.text()).toContain('opacity = volume')
  })

  it('hover/tap readout shows the region and its values', async () => {
    fetchBoundaries.mockResolvedValue({ features: [
      { properties: { nuts_code: 'FR', country_a3: 'FRA', name: 'France' } },
    ] })
    const w = mount(StudioMap, { props: {
      rows: [['FR', 65.9, 8.8]], columns: ['country', 'rape_100k', 'foreign_pct'],
      geoCol: 'country', valueCol: 'rape_100k', value2Col: 'foreign_pct', bivariate: 'alpha', level: 0,
    } })
    await flushPromises()
    // the same handler is registered for mousemove (hover) and click (tap)
    expect(typeof layerHandlers['mousemove:nuts-fill']).toBe('function')
    expect(typeof layerHandlers['click:nuts-fill']).toBe('function')
    layerHandlers['click:nuts-fill']({ features: [{ properties: {
      name: 'France', nuts_code: 'FR', value: 65.9, value2: 8.8, hasData: 1,
    } }] })
    await w.vm.$nextTick()
    const ro = w.find('[data-testid="map-hover-readout"]')
    expect(ro.exists()).toBe(true)
    expect(ro.text()).toContain('France')
    expect(ro.text()).toContain('rape_100k: 65.9')
    expect(ro.text()).toContain('foreign_pct: 8.8')
    w.unmount()
  })

  // The owner, 2026-11-20: maps in answers ignored the palette picked for Atlas.
  it('paints the palette the reader picked for Atlas, and regions without a row grey', async () => {
    setPalette('ylorrd')
    fetchBoundaries.mockResolvedValue(SIX)
    const w = mapOf([10, 20, 30, 40, 50])
    await flushPromises()
    expect([10, 20, 30, 40, 50].map(fillOf)).toEqual(PALETTE_CATALOG.ylorrd.stops)
    expect(fillOf(null)).toBe(NULL_COLOR)
    const swatches = w.findAll('[data-testid="map-legend-single"] [data-legend-color]')
    expect(swatches.map((n) => n.attributes('data-legend-color'))).toEqual([...PALETTE_CATALOG.ylorrd.stops, NULL_COLOR])
  })

  it('repaints when the reader picks another palette', async () => {
    fetchBoundaries.mockResolvedValue(SIX)
    mapOf([10, 20, 30, 40, 50])
    await flushPromises()
    expect(fillOf(10)).toBe(PALETTE_CATALOG.viridis.stops[0]) // 'auto' on positive values
    setPalette('greens')
    await flushPromises()
    expect([10, 50].map(fillOf)).toEqual([PALETTE_CATALOG.greens.stops[0], PALETTE_CATALOG.greens.stops[4]])
  })

  it('names each class in the legend a downloaded image carries', async () => {
    fetchBoundaries.mockResolvedValue(SIX)
    const w = mapOf([10, 20, 30, 40, 50])
    await flushPromises()
    const labels = w.findAll('[data-testid="map-legend-single"] [data-legend-label]').map((n) => n.attributes('data-legend-label'))
    expect(labels).toEqual(['10–20', '20–30', '30–40', '40–50', '50', 'no data'])
  })

  it('takes the diverging palette for values on both sides of zero, centred on it', async () => {
    fetchBoundaries.mockResolvedValue(SIX)
    mapOf([-40, -20, 0, 20, 40])
    await flushPromises()
    expect([-40, -20, 0, 20, 40].map(fillOf)).toEqual(PALETTE_CATALOG.puor.stops)
  })

  // The owner, 2026-11-21: "bivariate always uses the same two colors
  // despite what the user selected", and its scale was not in a download.
  describe('with a second variable', () => {
    // Nine regions, one per pair of terciles: var1 by thirds down the rows,
    // var2 by thirds across.
    const NINE = { type: 'FeatureCollection', features: [...'ABCDEFGHI'].map((c) => ({ properties: { nuts_code: c } })) }
    const mapOf2 = (bivariate) => mount(StudioMap, { props: {
      rows: [...'ABCDEFGHI'].map((c, k) => [c, 10 + 10 * Math.floor(k / 3), 1 + (k % 3)]),
      columns: ['region', 'rate', 'volume'], geoCol: 'region', valueCol: 'rate', value2Col: 'volume', bivariate, level: 0,
    } })
    const fills = () => [...'ABCDEFGHI'].map((_, k) => paintOf(lastFill(), {
      hasData: 1, value: 10 + 10 * Math.floor(k / 3), value2: 1 + (k % 3),
      biv: Math.floor(k / 3) * 3 + (k % 3),
    }))

    it('the 3×3 map and its key are in the palette the reader picked', async () => {
      setPalette('brbg')
      fetchBoundaries.mockResolvedValue(NINE)
      const w = mapOf2('choropleth')
      await flushPromises()
      expect(fills()).toEqual(bivariateGrid('brbg').flat())
      const cells = w.findAll('[data-testid="map-legend-biv"] .biv-cell').map((c) => c.element.style.background)
      expect(cells).toHaveLength(9)
      setPalette('greens')
      await flushPromises()
      expect(fills()).toEqual(bivariateGrid('greens').flat())
    })

    it('the 3×3 key goes into a downloaded picture, with both variables named', async () => {
      fetchBoundaries.mockResolvedValue(NINE)
      const w = mapOf2('choropleth')
      await flushPromises()
      const key = JSON.parse(w.find('[data-legend-grid]').attributes('data-legend-grid'))
      expect(key).toEqual({ cells: bivariateGrid('auto'), y: 'rate', x: 'volume' })
    })

    it('value-by-alpha colours the first variable as the one-variable map does', async () => {
      setPalette('ylorrd')
      fetchBoundaries.mockResolvedValue(NINE)
      const single = mapOf2('none')
      await flushPromises()
      const asSingle = fills()
      const singleLegend = single.findAll('[data-testid="map-legend-single"] [data-legend-color]')
        .map((n) => n.attributes('data-legend-color')).filter((c) => c !== NULL_COLOR)
      const w = mapOf2('alpha')
      await flushPromises()
      expect(fills()).toEqual(asSingle)
      expect(new Set(asSingle).size).toBe(3)
      for (const c of asSingle) expect(PALETTE_CATALOG.ylorrd.stops).toContain(c)
      const legend = w.findAll('[data-testid="map-legend-alpha"] [data-legend-label]')
        .map((n) => [n.attributes('data-legend-label'), n.attributes('data-legend-color')])
      expect(legend.slice(0, -1).map(([, color]) => color)).toEqual(singleLegend)
      expect(legend.at(-1)).toEqual(['opacity = volume', undefined])
    })
  })
})
