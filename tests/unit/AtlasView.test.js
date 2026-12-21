/**
 * Tests for AtlasView — the Eurostat dataset explorer.
 *
 * Covers:
 * - Empty state when /atlas/datasets returns []
 * - Dataset selector renders grouped by theme
 * - Picking a dataset triggers /atlas/series with nuts_level
 * - NUTS level picker is constrained to the dataset's allowed levels
 * - Year slider is built from the data, defaults to most recent year
 * - Slice picker appears only when there are multiple dim combinations
 * - Selecting a slice + year filters the choropleth rows correctly
 * - Map cleanup on unmount
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createI18n } from 'vue-i18n'
import { makeTestI18n } from './helpers/i18n.js'
import de from '../../src/locales/de.json'
import en from '../../src/locales/en.json'

const { mapInstance } = vi.hoisted(() => ({
  mapInstance: {
    addControl: vi.fn(),
    on: vi.fn(),
    once: vi.fn((event, cb) => { if (event === 'load') cb() }),
    addSource: vi.fn(),
    getSource: vi.fn(() => null),
    addLayer: vi.fn(),
    getCanvas: vi.fn(() => ({ style: {} })),
    isStyleLoaded: vi.fn(() => true),
    setPaintProperty: vi.fn(),
    remove: vi.fn(),
  },
}))

// MapLibre rejects a null/undefined container synchronously in real
// usage with "Invalid type: 'container' must be a String or HTMLElement",
// which (because we call `new Map(...)` inside `onMounted`) aborts the
// whole hook and leaves the view stuck on its loading state. Mirror
// that behaviour here so the regression that hit prod can't sneak past
// vitest again — any future ordering mistake fails this test loudly.
// maplibre-gl 6 has no default export — these are named. The mock
// mirrors the real module's shape so it fails if that changes again.
vi.mock('maplibre-gl', () => ({
  Map: vi.fn(function (opts) {
    if (!opts || !opts.container) {
      throw new Error(
        "Invalid type: 'container' must be a String or HTMLElement",
      )
    }
    return mapInstance
  }),
  // src/lib/maplibre.js points the library at its bundled worker on import.
  setWorkerUrl: vi.fn(),
  NavigationControl: vi.fn(),
}))
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}))

const DATASETS = [
  {
    code: 'nama_10r_2gdp', label: 'GDP × NUTS-2', theme: 'economy',
    nuts_levels: [2], time_unit: 'year', enabled: true,
  },
  {
    code: 'demo_r_pjangrp3', label: 'Population × age × sex × NUTS-3',
    theme: 'population', nuts_levels: [2, 3], time_unit: 'year', enabled: true,
  },
  {
    code: 'disabled_one', label: 'Disabled', theme: 'economy',
    nuts_levels: [2], time_unit: 'year', enabled: false,
  },
]

const SERIES_GDP = {
  data: [
    { geo_code: 'DE21', year: 2020, value: 100, dimensions: { unit: 'MIO_EUR' } },
    { geo_code: 'DE21', year: 2021, value: 110, dimensions: { unit: 'MIO_EUR' } },
    { geo_code: 'FR10', year: 2020, value: 200, dimensions: { unit: 'MIO_EUR' } },
    { geo_code: 'FR10', year: 2021, value: 210, dimensions: { unit: 'MIO_EUR' } },
  ],
}

const SERIES_POP = {
  data: [
    { geo_code: 'DE21', year: 2020, value: 5000, dimensions: { sex: 'T', age: 'TOTAL' } },
    { geo_code: 'DE21', year: 2020, value: 2500, dimensions: { sex: 'M', age: 'TOTAL' } },
    { geo_code: 'DE21', year: 2020, value: 2500, dimensions: { sex: 'F', age: 'TOTAL' } },
    { geo_code: 'FR10', year: 2020, value: 9000, dimensions: { sex: 'T', age: 'TOTAL' } },
    { geo_code: 'FR10', year: 2020, value: 4500, dimensions: { sex: 'M', age: 'TOTAL' } },
    { geo_code: 'FR10', year: 2020, value: 4500, dimensions: { sex: 'F', age: 'TOTAL' } },
  ],
}

const BOUNDARIES_L2 = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { nuts_code: 'DE21', name: 'Oberbayern' },
      geometry: { type: 'Polygon', coordinates: [[[11,47],[12,47],[12,48],[11,48],[11,47]]] } },
    { type: 'Feature', properties: { nuts_code: 'FR10', name: 'Île-de-France' },
      geometry: { type: 'Polygon', coordinates: [[[2,48],[3,48],[3,49],[2,49],[2,48]]] } },
  ],
}

const originalFetch = globalThis.fetch

function makeFetch({
  datasets = DATASETS, series = SERIES_GDP, sliceStats = [], availability = [],
} = {}) {
  return vi.fn().mockImplementation((url) => {
    // The per-dataset sidecars live under /atlas/datasets too: match them first.
    if (url.includes('/slice-stats')) {
      return Promise.resolve({ ok: true, json: async () => sliceStats })
    }
    if (url.includes('/availability')) {
      return Promise.resolve({ ok: true, json: async () => availability })
    }
    if (url.includes('/atlas/datasets')) {
      return Promise.resolve({ ok: true, json: async () => datasets })
    }
    if (url.includes('/atlas/series')) {
      return Promise.resolve({ ok: true, json: async () => series })
    }
    if (url.includes('/geo/nuts-boundaries')) {
      return Promise.resolve({ ok: true, json: async () => BOUNDARIES_L2 })
    }
    return Promise.resolve({ ok: false, status: 404, text: async () => 'not found' })
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  globalThis.fetch = makeFetch()
})
afterEach(() => {
  globalThis.fetch = originalFetch
})

async function mountAtlas(initialPath = '/atlas', i18n = makeTestI18n()) {
  const { default: AtlasView } = await import('../../src/views/AtlasView.vue')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/atlas', component: AtlasView }],
  })
  await router.push(initialPath)
  await router.isReady()
  return mount(AtlasView, {
    global: { plugins: [router, i18n] },
    attachTo: document.body,
  })
}

describe('AtlasView — empty state', () => {
  it('shows the empty banner when /atlas/datasets returns []', async () => {
    globalThis.fetch = makeFetch({ datasets: [] })
    const w = await mountAtlas()
    await flushPromises()
    expect(w.find('[data-testid="atlas-empty"]').exists()).toBe(true)
    w.unmount()
  })

  it('shows an error banner when /atlas/datasets fails', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false, status: 503, text: async () => 'stats unavailable',
    })
    const w = await mountAtlas()
    await flushPromises()
    expect(w.find('[data-testid="atlas-error"]').exists()).toBe(true)
    w.unmount()
  })
})

describe('AtlasView — dataset picker', () => {
  it('groups enabled datasets by theme and skips disabled', async () => {
    const w = await mountAtlas()
    await flushPromises()
    const sel = w.find('[data-testid="atlas-dataset"]')
    expect(sel.exists()).toBe(true)
    const groups = sel.findAll('optgroup')
    const labels = groups.map((g) => g.attributes('label'))
    // Themes by name, not by id, in alphabetical order of the name.
    expect(labels).toEqual(['Economy', 'Population'])
    // Disabled dataset is excluded
    expect(sel.text()).not.toContain('Disabled')
    w.unmount()
  })

  it('names the energy, environment and agriculture themes in the reader\'s language', async () => {
    globalThis.fetch = makeFetch({ datasets: ['energy', 'environment', 'agriculture'].map((theme) => ({
      code: `x_${theme}`, label: theme, theme, nuts_levels: [0], time_unit: 'year', enabled: true,
    })) })
    const german = createI18n({
      legacy: false, locale: 'de', fallbackLocale: 'en', messages: { de, en },
      missingWarn: false, fallbackWarn: false,
    })
    const w = await mountAtlas('/atlas', german)
    await flushPromises()
    const labels = w.find('[data-testid="atlas-dataset"]').findAll('optgroup')
      .map((g) => g.attributes('label'))
    expect(labels).toEqual(['Energie', 'Landwirtschaft', 'Umwelt'])
    w.unmount()
  })

  it('narrows the list to the datasets the search finds', async () => {
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset-search"]').setValue('popul')
    const sel = w.find('[data-testid="atlas-dataset"]')
    const values = sel.findAll('option').map((o) => o.element.value).filter(Boolean)
    expect(values).toEqual(['demo_r_pjangrp3'])
    expect(w.find('[data-testid="atlas-dataset-count"]').text()).toBe('1 of 2 datasets')
    // Every word must match, accents and case aside; codes count too.
    await w.find('[data-testid="atlas-dataset-search"]').setValue('NAMA gdp')
    expect(sel.findAll('option').map((o) => o.element.value).filter(Boolean)).toEqual(['nama_10r_2gdp'])
    await w.find('[data-testid="atlas-dataset-search"]').setValue('nothing like this')
    expect(w.find('[data-testid="atlas-dataset-count"]').text()).toBe('No dataset matches.')
    w.unmount()
  })

  it('keeps the dataset on the map in the list whatever the search', async () => {
    const w = await mountAtlas('/atlas?dataset=nama_10r_2gdp&level=2')
    await flushPromises()
    await w.find('[data-testid="atlas-dataset-search"]').setValue('popul')
    const values = w.find('[data-testid="atlas-dataset"]').findAll('option')
      .map((o) => o.element.value).filter(Boolean)
    expect(values).toEqual(expect.arrayContaining(['nama_10r_2gdp', 'demo_r_pjangrp3']))
    w.unmount()
  })

  it('seeds selection from the URL query', async () => {
    const w = await mountAtlas('/atlas?dataset=nama_10r_2gdp&level=2')
    await flushPromises()
    const sel = w.find('[data-testid="atlas-dataset"]')
    expect(sel.element.value).toBe('nama_10r_2gdp')
    w.unmount()
  })
})

describe('AtlasView — series fetching', () => {
  it('fetches /atlas/series with nuts_level once a dataset is picked', async () => {
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('nama_10r_2gdp')
    await flushPromises()
    const calls = globalThis.fetch.mock.calls.map((c) => c[0])
    const seriesCall = calls.find((u) => u.includes('/atlas/series'))
    expect(seriesCall).toBeTruthy()
    expect(seriesCall).toContain('dataset=nama_10r_2gdp')
    expect(seriesCall).toContain('nuts_level=2')
    w.unmount()
  })

  it('fetches NUTS boundaries for the picked level', async () => {
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('nama_10r_2gdp')
    await flushPromises()
    const calls = globalThis.fetch.mock.calls.map((c) => c[0])
    expect(calls.some((u) => u.includes('/geo/nuts-boundaries?level=2'))).toBe(true)
    w.unmount()
  })

  it('constrains NUTS level options to the dataset.nuts_levels', async () => {
    const w = await mountAtlas()
    await flushPromises()
    // Population dataset allows NUTS 2 and 3
    await w.find('[data-testid="atlas-dataset"]').setValue('demo_r_pjangrp3')
    await flushPromises()
    const sel = w.find('[data-testid="atlas-level"]')
    const values = sel.findAll('option').map((o) => o.element.value)
    expect(values).toEqual(['2', '3'])
    // Named for what they are, with the NUTS level beside.
    expect(sel.findAll('option').map((o) => o.text())).toEqual(['Regions (NUTS 2)', 'Small regions (NUTS 3)'])
    w.unmount()
  })
})

describe('AtlasView — year slider', () => {
  it('builds the slider bounds from the observation years', async () => {
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('nama_10r_2gdp')
    await flushPromises()
    const slider = w.find('[data-testid="atlas-year"]')
    expect(slider.exists()).toBe(true)
    expect(slider.attributes('min')).toBe('2020')
    expect(slider.attributes('max')).toBe('2021')
    // Defaults to the latest year
    expect(Number(slider.element.value)).toBe(2021)
    w.unmount()
  })
})

describe('AtlasView — slice picker', () => {
  it('shows a dimension with one value as text, without a select', async () => {
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('nama_10r_2gdp')
    await flushPromises()
    expect(w.find('[data-testid="atlas-dims"] select').exists()).toBe(false)
    expect(w.find('[data-testid="atlas-dims-fixed"]').text()).toBe('Unit of measure: MIO_EUR')
    w.unmount()
  })

  it('gives each dimension that varies its own select, totals first', async () => {
    globalThis.fetch = makeFetch({ series: SERIES_POP })
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('demo_r_pjangrp3')
    await flushPromises()
    const sex = w.find('[data-testid="atlas-dim-sex"]')
    expect(sex.findAll('option').map((o) => o.element.value)).toEqual(['T', 'F', 'M'])
    // The map opens on the total, not on whichever slice is listed first.
    expect(sex.element.value).toBe('T')
    expect(w.find('[data-testid="atlas-dim-age"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('AtlasView — one slice at a time', () => {
  // Crime-like: country level only, three slices.
  const CRIME = {
    code: 'crim_off_cat', label: 'Recorded offences', theme: 'crime',
    nuts_levels: [0], time_unit: 'year', enabled: true,
    dim_labels: { iccs: { ICCS0101: 'Homicide', ICCS0401: 'Robbery', ICCS0501: 'Burglary' } },
  }
  const SLICES = [
    { dimensions: { iccs: 'ICCS0401', unit: 'NR' }, observation_count: 900 },
    { dimensions: { iccs: 'ICCS0101', unit: 'NR' }, observation_count: 800 },
    { dimensions: { iccs: 'ICCS0501', unit: 'NR' }, observation_count: 700 },
  ]
  const ROBBERY = {
    data: [
      { geo_code: 'DE', year: 2021, value: 40, dimensions: { iccs: 'ICCS0401', unit: 'NR' } },
      { geo_code: 'FR', year: 2021, value: 60, dimensions: { iccs: 'ICCS0401', unit: 'NR' } },
    ],
  }
  const seriesCalls = () => globalThis.fetch.mock.calls
    .map(([u]) => String(u)).filter((u) => u.includes('/atlas/series'))

  it('asks for the first slice of the allowed level, once', async () => {
    globalThis.fetch = makeFetch({ datasets: [CRIME], series: ROBBERY, sliceStats: SLICES })
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('crim_off_cat')
    await flushPromises()
    const calls = seriesCalls()
    // No wasted request at the default level 2, and no duplicates.
    expect(calls).toHaveLength(1)
    const url = new URL(calls[0], 'http://x')
    expect(url.searchParams.get('nuts_level')).toBe('0')
    expect(JSON.parse(url.searchParams.get('dimensions'))).toEqual({ iccs: 'ICCS0401', unit: 'NR' })
    // The picker lists every slice from the sidecar, not only the loaded one.
    expect(w.find('[data-testid="atlas-dim-iccs"]').findAll('option')).toHaveLength(3)
    w.unmount()
  })

  it('asks the sidecars for one level and one slice, never the whole cube', async () => {
    // A migration cube is 46k slices and over a million availability rows.
    globalThis.fetch = makeFetch({ datasets: [CRIME], series: ROBBERY, sliceStats: SLICES })
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('crim_off_cat')
    await flushPromises()
    const urls = globalThis.fetch.mock.calls.map(([u]) => new URL(String(u), 'http://x'))
    const stats = urls.filter((u) => u.pathname.endsWith('/slice-stats'))
    expect(stats).toHaveLength(1)
    expect(stats[0].searchParams.get('nuts_level')).toBe('0')
    expect(stats[0].searchParams.get('limit')).toBe('500')
    const cover = urls.filter((u) => u.pathname.endsWith('/availability'))
    expect(cover).toHaveLength(1)
    expect(cover[0].searchParams.get('nuts_level')).toBe('0')
    expect(JSON.parse(cover[0].searchParams.get('dimensions'))).toEqual({ iccs: 'ICCS0401', unit: 'NR' })
    w.unmount()
  })

  it('fetches the rows of another slice when it is picked', async () => {
    globalThis.fetch = makeFetch({ datasets: [CRIME], series: ROBBERY, sliceStats: SLICES })
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('crim_off_cat')
    await flushPromises()
    await w.find('[data-testid="atlas-dim-iccs"]').setValue('ICCS0101')
    await flushPromises()
    const calls = seriesCalls()
    expect(calls).toHaveLength(2)
    const url = new URL(calls[1], 'http://x')
    expect(JSON.parse(url.searchParams.get('dimensions'))).toEqual({ iccs: 'ICCS0101', unit: 'NR' })
    w.unmount()
  })

  it('fetches boundaries once however often the map repaints', async () => {
    globalThis.fetch = makeFetch({ datasets: [CRIME], series: ROBBERY, sliceStats: SLICES })
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('crim_off_cat')
    await flushPromises()
    const boundaryCalls = globalThis.fetch.mock.calls
      .map(([u]) => String(u)).filter((u) => u.includes('/nuts-boundaries'))
    expect(boundaryCalls).toHaveLength(1)
    w.unmount()
  })
})

describe('AtlasView — coverage filters', () => {
  // Catalog rows with explicit max_availability_pct so the
  // dataset-level filter has something to chew on.
  const COV_DATASETS = [
    {
      code: 'rich', label: 'Rich coverage', theme: 'economy',
      nuts_levels: [2], time_unit: 'year', enabled: true,
      max_availability_pct: 0.95,
    },
    {
      code: 'sparse', label: 'Sparse coverage', theme: 'economy',
      nuts_levels: [2], time_unit: 'year', enabled: true,
      max_availability_pct: 0.10,
    },
    {
      code: 'unknown', label: 'Pre-backfill', theme: 'economy',
      nuts_levels: [2], time_unit: 'year', enabled: true,
      max_availability_pct: null,
    },
  ]

  // Per-(level, slice, year) availability for the 'rich' dataset:
  // 2020 covers 90%, 2021 covers 8% (low-coverage year).
  const COV_AVAILABILITY = [
    {
      nuts_level: 2, dimensions: { unit: 'MIO_EUR' }, year: 2020,
      regions_with_value: 252, regions_total: 281, availability_pct: 0.897,
    },
    {
      nuts_level: 2, dimensions: { unit: 'MIO_EUR' }, year: 2021,
      regions_with_value: 22, regions_total: 281, availability_pct: 0.078,
    },
  ]

  function makeCovFetch() {
    return vi.fn().mockImplementation((url) => {
      // Path-prefix dispatch — `/atlas/datasets` matches the catalog
      // AND the per-dataset endpoints, so check the suffix first to
      // pick off slice-stats and availability before the catalog hit.
      if (url.includes('/availability')) {
        return Promise.resolve({ ok: true, json: async () => COV_AVAILABILITY })
      }
      if (url.includes('/slice-stats')) {
        return Promise.resolve({ ok: true, json: async () => [] })
      }
      if (url.includes('/atlas/datasets')) {
        return Promise.resolve({ ok: true, json: async () => COV_DATASETS })
      }
      if (url.includes('/atlas/series')) {
        return Promise.resolve({ ok: true, json: async () => SERIES_GDP })
      }
      if (url.includes('/geo/nuts-boundaries')) {
        return Promise.resolve({ ok: true, json: async () => BOUNDARIES_L2 })
      }
      return Promise.resolve({ ok: false, status: 404, text: async () => 'not found' })
    })
  }

  it('hides datasets whose max_availability_pct is below the threshold by default', async () => {
    globalThis.fetch = makeCovFetch()
    const w = await mountAtlas()
    await flushPromises()
    const opts = w.find('[data-testid="atlas-dataset"]').findAll('option')
    const codes = opts.map((o) => o.element.value)
    // Sparse one is hidden; rich + unknown (null pct → show) remain.
    expect(codes).toContain('rich')
    expect(codes).toContain('unknown')
    expect(codes).not.toContain('sparse')
    // Hint reports the count of hidden datasets.
    const datasetToggle = w.find('[data-testid="atlas-hide-low-datasets"]')
    expect(datasetToggle.element.checked).toBe(true)
    w.unmount()
  })

  it('reveals low-coverage datasets when the toggle is flipped off', async () => {
    globalThis.fetch = makeCovFetch()
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-hide-low-datasets"]').setValue(false)
    const codes = w.find('[data-testid="atlas-dataset"]').findAll('option')
      .map((o) => o.element.value)
    expect(codes).toContain('sparse')
    w.unmount()
  })

  it('hides low-coverage years from the slider after a dataset is picked', async () => {
    globalThis.fetch = makeCovFetch()
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('rich')
    await flushPromises()
    const slider = w.find('[data-testid="atlas-year"]')
    // 2021 is the low-coverage year (≈8%) → slider clamps to 2020.
    expect(slider.attributes('min')).toBe('2020')
    expect(slider.attributes('max')).toBe('2020')
    expect(Number(slider.element.value)).toBe(2020)
    w.unmount()
  })

  it('keeps low-coverage years on the slider when the toggle is off', async () => {
    globalThis.fetch = makeCovFetch()
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('rich')
    await flushPromises()
    await w.find('[data-testid="atlas-hide-low-years"]').setValue(false)
    await flushPromises()
    const slider = w.find('[data-testid="atlas-year"]')
    expect(slider.attributes('max')).toBe('2021')
    w.unmount()
  })
})

describe('AtlasView — map cleanup', () => {
  it('removes the map on unmount', async () => {
    const w = await mountAtlas()
    await flushPromises()
    w.unmount()
    expect(mapInstance.remove).toHaveBeenCalled()
  })
})

describe('AtlasView — mount order (regression for stuck-loading bug)', () => {
  it('does not instantiate the map before the body has rendered', async () => {
    const { Map } = await import('maplibre-gl')
    const w = await mountAtlas()
    // At this exact moment fetchDatasets is in-flight; the body
    // (with the map container div) is NOT in the DOM yet.
    expect(Map).not.toHaveBeenCalled()
    await flushPromises()
    // After datasets resolve and the body renders, the map mounts.
    expect(Map).toHaveBeenCalledTimes(1)
    // Container must be a real element — the mock asserts this too,
    // but we double-check the explicit value here so failures are
    // self-explanatory in the test output.
    const container = Map.mock.calls[0][0].container
    expect(container).toBeTruthy()
    expect(container.tagName).toBe('DIV')
    w.unmount()
  })

  it('still resolves loading state when the API succeeds', async () => {
    // Direct repro of the stuck-loading bug: if the map setup throws,
    // the old onMounted aborted before flipping datasetsLoading=false,
    // leaving the loading spinner on screen forever.
    const w = await mountAtlas()
    expect(w.find('[data-testid="atlas-loading"]').exists()).toBe(true)
    await flushPromises()
    expect(w.find('[data-testid="atlas-loading"]').exists()).toBe(false)
    expect(w.find('[data-testid="atlas-dataset"]').exists()).toBe(true)
    w.unmount()
  })

  it('does not instantiate the map when datasets is empty', async () => {
    const { Map } = await import('maplibre-gl')
    globalThis.fetch = makeFetch({ datasets: [] })
    const w = await mountAtlas()
    await flushPromises()
    // Empty state shows the "register-seed" hint — no body, no map.
    expect(w.find('[data-testid="atlas-empty"]').exists()).toBe(true)
    expect(Map).not.toHaveBeenCalled()
    w.unmount()
  })
})

describe('AtlasView — the slice a dataset opens on', () => {
  // ilc_peps01n as served: the richest slice is 16+ males in thousands.
  const POVERTY = {
    code: 'ilc_peps01n', label: 'Children at risk of poverty or social exclusion', theme: 'children',
    nuts_levels: [0], time_unit: 'year', enabled: true,
    headline: { age: 'Y_LT18', sex: 'T', unit: 'PC' },
    dim_labels: { _dims: { age: 'Age class' }, age: { Y_LT18: 'Less than 18 years', Y_GE16: '16 years or over' } },
  }
  const SLICES = [
    { dimensions: { age: 'Y_GE16', sex: 'M', unit: 'THS_PER' }, observation_count: 500 },
    { dimensions: { age: 'Y_LT18', sex: 'T', unit: 'PC' }, observation_count: 460 },
    { dimensions: { age: 'Y_LT18', sex: 'T', unit: 'THS_PER' }, observation_count: 440 },
  ]
  const lastSeriesDims = () => {
    const calls = globalThis.fetch.mock.calls.map(([u]) => String(u)).filter((u) => u.includes('/atlas/series'))
    return JSON.parse(new URL(calls.at(-1), 'http://x').searchParams.get('dimensions'))
  }

  it('is the headline the catalog names, not the richest slice', async () => {
    globalThis.fetch = makeFetch({ datasets: [POVERTY], series: { data: [] }, sliceStats: SLICES })
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('ilc_peps01n')
    await flushPromises()
    expect(lastSeriesDims()).toEqual({ age: 'Y_LT18', sex: 'T', unit: 'PC' })
    // Dimension and code names from the catalog.
    expect(w.find('[data-testid="atlas-dims"]').text()).toContain('Age class')
    expect(w.find('[data-testid="atlas-dim-age"]').text()).toContain('Less than 18 years')
    w.unmount()
  })

  it('keeps the other choices when the reader changes one dimension', async () => {
    globalThis.fetch = makeFetch({ datasets: [POVERTY], series: { data: [] }, sliceStats: SLICES })
    const w = await mountAtlas()
    await flushPromises()
    await w.find('[data-testid="atlas-dataset"]').setValue('ilc_peps01n')
    await flushPromises()
    await w.find('[data-testid="atlas-dim-unit"]').setValue('THS_PER')
    await flushPromises()
    expect(lastSeriesDims()).toEqual({ age: 'Y_LT18', sex: 'T', unit: 'THS_PER' })
    w.unmount()
  })
})

