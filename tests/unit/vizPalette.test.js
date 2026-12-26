import { describe, it, expect } from 'vitest'
import {
  categorical, lerpColor, divergingColor, pearson, tercileBreaks, tercileClass, DIVERGING,
  contrast, inkFor, corrStrength, CATEGORICAL, CATEGORICAL_DARK,
} from '../../src/utils/vizPalette.js'
import { useTheme } from '../../src/composables/useTheme.js'

describe('vizPalette', () => {
  it('categorical wraps in fixed order', () => {
    expect(categorical(8)).toBe(categorical(0))
    expect(categorical(-1)).toBe(categorical(7))
  })

  it('categorical takes the step selected for the current theme', () => {
    const { setTheme } = useTheme()
    setTheme('light')
    expect(categorical(0)).toBe(CATEGORICAL[0])
    expect(categorical(1)).toBe('#f47230')
    setTheme('dark')
    expect(categorical(0)).toBe(CATEGORICAL_DARK[0])
    expect(categorical(1)).toBe('#e76624')
    expect(CATEGORICAL_DARK).toHaveLength(CATEGORICAL.length)
  })

  it('lerpColor blends endpoints', () => {
    expect(lerpColor('#000000', '#ffffff', 0)).toBe('#000000')
    expect(lerpColor('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(lerpColor('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('divergingColor: mid=grey, low→blue, high→red', () => {
    expect(divergingColor(0, -1, 1, 0)).toBe(DIVERGING.mid)
    expect(divergingColor(-1, -1, 1, 0)).toBe(DIVERGING.low)
    expect(divergingColor(1, -1, 1, 0)).toBe(DIVERGING.high)
    expect(divergingColor(NaN, -1, 1)).toBe(DIVERGING.mid)
  })

  it('contrast + inkFor: readable ink on any fill, both themes', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(contrast('#e9e7e2', '#e9e7e2')).toBeCloseTo(1, 5)
    // the diverging midpoint is light: ink must be dark, not the theme text
    expect(inkFor(DIVERGING.mid)).toBe('#000000')
    // a deep saturated fill takes white ink
    expect(inkFor('#1e3a8a')).toBe('#ffffff')
    // whichever ink is chosen, it clears 4.5:1 on every diverging fill
    for (let r = -1; r <= 1.001; r += 0.1) {
      const fill = divergingColor(r, -1, 1, 0)
      expect(contrast(fill, inkFor(fill))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('corrStrength buckets |r| into four plain-language bands', () => {
    expect(corrStrength(0.01)).toBe('none')
    expect(corrStrength(-0.19)).toBe('none')
    expect(corrStrength(0.2)).toBe('mild')
    expect(corrStrength(-0.39)).toBe('mild')
    expect(corrStrength(0.4)).toBe('moderate')
    expect(corrStrength(-0.69)).toBe('moderate')
    expect(corrStrength(0.7)).toBe('strong')
    expect(corrStrength(-1)).toBe('strong')
    expect(corrStrength(null)).toBeNull()
    expect(corrStrength(NaN)).toBeNull()
  })

  it('pearson: +1 / -1 / null on constant', () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 6)
    expect(pearson([1, 2, 3], [6, 4, 2])).toBeCloseTo(-1, 6)
    expect(pearson([1, 1, 1], [2, 4, 6])).toBeNull() // zero variance
    expect(pearson([1], [2])).toBeNull() // too few
    // pairwise-complete: NaNs dropped
    expect(pearson([1, 2, 3, NaN], [2, 4, 6, 9])).toBeCloseTo(1, 6)
  })

  it('pearson: SQL NULLs are missing, never zero', () => {
    // Regression (#272): Number(null) === 0 passed the isFinite guard,
    // so a missing country entered the correlation as a real 0.
    // A null pair must not change r at all...
    expect(pearson([1, 2, 3, null], [2, 4, 6, 9])).toBeCloseTo(1, 6)
    expect(pearson([1, 2, 3, null], [2, 4, 6, null])).toBeCloseTo(1, 6)
    expect(pearson(['', 1, 2, 3], [9, 2, 4, 6])).toBeCloseTo(1, 6)
    // ...whereas the old behaviour (null→0) broke the perfect fit:
    expect(pearson([1, 2, 3, 0], [2, 4, 6, 9])).not.toBeCloseTo(1, 6)
    // numeric strings from SQL still parse
    expect(pearson(['1', '2', '3'], [2, 4, 6])).toBeCloseTo(1, 6)
  })

  it('terciles bucket a range into 0/1/2', () => {
    const b = tercileBreaks([0, 1, 2, 3, 4, 5, 6, 7, 8])
    expect(tercileClass(0, b)).toBe(0)
    expect(tercileClass(4, b)).toBe(1)
    expect(tercileClass(8, b)).toBe(2)
    expect(tercileClass(NaN, b)).toBe(0)
  })
})
