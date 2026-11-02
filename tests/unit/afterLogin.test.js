import { describe, it, expect, beforeEach } from 'vitest'
import { returnAfterLogin, takeAfterLogin } from '../../src/utils/afterLogin.js'

describe('afterLogin', () => {
  beforeEach(() => sessionStorage.clear())

  it('goes back once, then home', () => {
    returnAfterLogin('/ask')
    expect(takeAfterLogin()).toBe('/ask')
    expect(takeAfterLogin()).toBe('/')
  })

  it('only ever to a path on this site', () => {
    for (const away of ['https://evil.example', '//evil.example', '/\\evil.example', 'ask']) {
      returnAfterLogin(away)
      expect(takeAfterLogin()).toBe('/')
    }
    sessionStorage.setItem('dargle-after-login', '//evil.example')
    expect(takeAfterLogin()).toBe('/')
  })
})
