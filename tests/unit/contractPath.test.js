import { describe, it, expect } from 'vitest'
import { contractId, contractPath, contractUrlId, isOjsReference } from '../../src/utils/contractPath.js'

describe('contractPath', () => {
  it('addresses an OJ S reference by its publication number', () => {
    expect(contractUrlId('2019/S 200-484950')).toBe('484950-2019')
    expect(contractUrlId('2011/S 1-000181')).toBe('000181-2011')
    expect(contractUrlId('2016/S 001-000002')).toBe('000002-2016')
    expect(contractPath('2019/S 200-484950')).toBe('/contract/484950-2019')
  })

  it('leaves every other id as it is, encoded', () => {
    expect(contractPath('484950-2019')).toBe('/contract/484950-2019')
    expect(contractPath('d1579841-93d9-436f-9d8c-199f71f6a660')).toBe('/contract/d1579841-93d9-436f-9d8c-199f71f6a660')
    expect(contractPath('a/b c')).toBe('/contract/a%2Fb%20c')
  })

  it('recognises only a whole reference', () => {
    expect(isOjsReference('2019/S 200-484950')).toBe(true)
    expect(isOjsReference('2019/S 200-48495')).toBe(false)
    expect(isOjsReference('x2019/S 200-484950')).toBe(false)
    expect(isOjsReference(null)).toBe(false)
  })

  // Portugal's BASE contracts have no TED notice id: reached by contract_key.
  it('reaches a register contract by its contract_key', () => {
    expect(contractId({ ted_notice_id: '123-2024', contract_key: 'proc-1' })).toBe('123-2024')
    expect(contractId({ ted_notice_id: null, contract_key: 'base-pt:11486932' })).toBe('base-pt:11486932')
    expect(contractId({})).toBe(null)
    expect(contractPath(contractId({ contract_key: 'base-pt:11486932' }))).toBe('/contract/base-pt%3A11486932')
  })
})
