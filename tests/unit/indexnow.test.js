/**
 * scripts/indexnow.mjs: the key it submits must be the one the site
 * serves, and it must read sitemap URLs exactly.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { findKey, locsOf } from '../../scripts/indexnow.mjs'

const PUBLIC = path.join(__dirname, '..', '..', 'public')

describe('indexnow', () => {
  it('public/ serves exactly one key file whose content is its own name', () => {
    const keys = readdirSync(PUBLIC).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f))
    expect(keys).toHaveLength(1)
    const key = findKey(readdirSync(PUBLIC), (f) => readFileSync(path.join(PUBLIC, f), 'utf-8'))
    expect(`${key}.txt`).toBe(keys[0])
  })

  it('ignores a .txt that is not a key', () => {
    expect(findKey(['robots.txt', 'llms.txt'], () => 'x')).toBeNull()
    expect(findKey(['0123456789abcdef0123456789abcdef.txt'], () => 'something else')).toBeNull()
  })

  it('reads the locs of a sitemap', () => {
    const xml = '<urlset><url><loc>https://dargle.eu/a</loc></url><url><loc> https://dargle.eu/b </loc></url></urlset>'
    expect(locsOf(xml)).toEqual(['https://dargle.eu/a', 'https://dargle.eu/b'])
  })
})
