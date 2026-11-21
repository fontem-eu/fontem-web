import { describe, expect, it } from 'vitest'
import {
  closestSlice, defaultSlice, dimensionControls, dimensionName, isTotal, slicesFrom,
} from '../../src/widgets/atlas/slices.js'

// ilc_peps01n as the sidecar serves it: richest first, and the richest is
// the one nobody means (16+, males, thousands).
const POVERTY = slicesFrom([
  { dimensions: { age: 'Y_GE16', sex: 'M', unit: 'THS_PER' }, observation_count: 500 },
  { dimensions: { age: 'TOTAL', sex: 'T', unit: 'THS_PER' }, observation_count: 480 },
  { dimensions: { age: 'TOTAL', sex: 'T', unit: 'PC' }, observation_count: 470 },
  { dimensions: { age: 'Y_LT18', sex: 'T', unit: 'PC' }, observation_count: 460 },
  { dimensions: { age: 'Y_LT18', sex: 'F', unit: 'PC' }, observation_count: 450 },
  { dimensions: { age: 'Y_LT18', sex: 'T', unit: 'THS_PER' }, observation_count: 440 },
])
const key = (dims) => JSON.stringify(dims)

describe('the slice the map opens on', () => {
  it('is the headline when the catalog names one', () => {
    expect(defaultSlice(POVERTY, { age: 'Y_LT18', sex: 'T', unit: 'PC' }))
      .toBe(key({ age: 'Y_LT18', sex: 'T', unit: 'PC' }))
  })

  it('fills the dimensions a partial headline leaves out with totals and rates', () => {
    expect(defaultSlice(POVERTY, { age: 'Y_LT18' }))
      .toBe(key({ age: 'Y_LT18', sex: 'T', unit: 'PC' }))
  })

  it('without a headline, prefers totals and a share over a count, not the richest', () => {
    expect(defaultSlice(POVERTY)).toBe(key({ age: 'TOTAL', sex: 'T', unit: 'PC' }))
  })

  it('falls back to the richest slice when nothing tells them apart', () => {
    const crime = slicesFrom([
      { dimensions: { iccs: 'ICCS0401' }, observation_count: 900 },
      { dimensions: { iccs: 'ICCS0101' }, observation_count: 800 },
    ])
    expect(defaultSlice(crime)).toBe(key({ iccs: 'ICCS0401' }))
  })

  it('is empty when there are no slices', () => {
    expect(defaultSlice([])).toBe('')
  })
})

describe('changing one dimension', () => {
  it('keeps the other choices where a slice has them', () => {
    const now = { age: 'Y_LT18', sex: 'T', unit: 'PC' }
    expect(closestSlice(POVERTY, { ...now, sex: 'F' }, { fixed: 'sex' }))
      .toBe(key({ age: 'Y_LT18', sex: 'F', unit: 'PC' }))
  })

  it('moves the others when the new value only exists with different ones', () => {
    // Males only come as 16+ in thousands here; the reader's pick sticks.
    const now = { age: 'Y_LT18', sex: 'T', unit: 'PC' }
    expect(closestSlice(POVERTY, { ...now, sex: 'M' }, { fixed: 'sex' }))
      .toBe(key({ age: 'Y_GE16', sex: 'M', unit: 'THS_PER' }))
  })

  it('carries a choice across levels to the nearest slice there', () => {
    const atLevel = POVERTY.slice(1)            // the 16+ males are not at this level
    expect(closestSlice(atLevel, { age: 'Y_GE16', sex: 'M', unit: 'THS_PER' }))
      .toBe(key({ age: 'TOTAL', sex: 'T', unit: 'THS_PER' }))
  })
})

describe('the controls', () => {
  const labels = {
    _dims: { age: 'Age class', sex: 'Sex', unit: 'Unit of measure' },
    age: { TOTAL: 'Total', Y_LT18: 'Less than 18 years', Y_GE16: '16 years or over' },
    sex: { T: 'Total', M: 'Males', F: 'Females' },
    unit: { PC: 'Percentage', THS_PER: 'Thousand persons' },
  }

  it('gives each varying dimension a select, totals first, then by label', () => {
    const { varying, fixed } = dimensionControls(POVERTY, labels)
    expect(varying.map((c) => c.id)).toEqual(['age', 'sex', 'unit'])
    expect(varying[0].name).toBe('Age class')
    expect(varying[0].options.map((o) => o.code)).toEqual(['TOTAL', 'Y_GE16', 'Y_LT18'])
    expect(varying[1].options.map((o) => o.label)).toEqual(['Total', 'Females', 'Males'])
    expect(fixed).toEqual([])
  })

  it('shows a dimension with a single code as text, not a select', () => {
    const one = slicesFrom([
      { dimensions: { unit: 'PC', sex: 'T' } }, { dimensions: { unit: 'PC', sex: 'F' } },
    ])
    const { varying, fixed } = dimensionControls(one, labels)
    expect(varying.map((c) => c.id)).toEqual(['sex'])
    expect(fixed).toEqual([expect.objectContaining({ id: 'unit', name: 'Unit of measure', value: 'Percentage' })])
  })

  it('names a dimension from the catalog, then a built-in name, then its id', () => {
    expect(dimensionName('rskpovth', { _dims: { rskpovth: 'Poverty threshold (Eurostat)' } }))
      .toBe('Poverty threshold (Eurostat)')
    expect(dimensionName('rskpovth', {})).toBe('Poverty threshold')
    expect(dimensionName('spdepm', {})).toBe('spdepm')
  })

  it('knows a total', () => {
    expect(['TOTAL', 'T', 'TOTAL_X'].every(isTotal)).toBe(true)
    expect(['TH', 'Y_LT18', 'PC'].some(isTotal)).toBe(false)
  })
})
