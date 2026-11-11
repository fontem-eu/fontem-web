/**
 * The promo comes in 24 languages from one picker. What has to hold: it
 * opens in the reader's site language, a pick swaps the file (video,
 * poster and download together), and nothing is fetched before play.
 */
import { describe, it, expect, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { makeTestI18n } from './helpers/i18n.js'
import { EU_CODES } from '../../src/composables/eu-languages.js'
import CommunicationsView from '../../src/views/CommunicationsView.vue'

function mountView(locale = 'en', props = {}) {
  return mount(CommunicationsView, { props, global: { plugins: [makeTestI18n(locale)] } })
}

const promo = (w) => w.find('[data-testid="promo-video"]')

describe('CommunicationsView', () => {
  it('offers the promo in all 24 official languages', () => {
    const w = mountView()
    const codes = w.findAll('[data-testid="promo-lang"] option').map((o) => o.attributes('value'))
    expect(codes).toEqual(EU_CODES)
  })

  it('opens the promo in the site language', () => {
    const w = mountView('pt')
    expect(promo(w).attributes('src')).toBe('/media/promo/so-much-noise/pt.mp4')
    expect(promo(w).attributes('poster')).toBe('/media/promo/so-much-noise/pt.jpg')
    expect(w.find('[data-testid="promo-lang"]').element.value).toBe('pt')
  })

  it('swaps the video, poster and download together on a pick', async () => {
    const w = mountView('en')
    await w.find('[data-testid="promo-lang"]').setValue('el')
    expect(promo(w).attributes('src')).toBe('/media/promo/so-much-noise/el.mp4')
    expect(promo(w).attributes('poster')).toBe('/media/promo/so-much-noise/el.jpg')
    const download = w.find('[data-testid="promo-download"]')
    expect(download.attributes('href')).toBe('/media/promo/so-much-noise/el.mp4')
    expect(download.attributes('download')).toBe('dargle-so-much-noise-el.mp4')
  })

  it('ignores a value that is not one of the 24', async () => {
    const w = mountView('de')
    const select = w.find('[data-testid="promo-lang"]')
    select.element.value = 'xx'
    await select.trigger('change')
    expect(promo(w).attributes('src')).toBe('/media/promo/so-much-noise/de.mp4')
  })

  it('opens a share link in the link’s language, whatever the site’s', () => {
    const w = mountView('en', { lang: 'fi' })
    expect(promo(w).attributes('src')).toBe('/media/promo/so-much-noise/fi.mp4')
    expect(w.find('[data-testid="promo-lang"]').element.value).toBe('fi')
  })

  it('ignores a share link language that is not one of the 24', () => {
    const w = mountView('pt', { lang: 'xx' })
    expect(promo(w).attributes('src')).toBe('/media/promo/so-much-noise/pt.mp4')
  })

  it('offers the share link for the picked language', async () => {
    const w = mountView('en')
    await w.find('[data-testid="promo-lang"]').setValue('lv')
    expect(w.find('[data-testid="promo-share"]').attributes('href')).toBe(`${window.location.origin}/communications/so-much-noise/lv`)
  })

  it('copies the share link and says so', async () => {
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const w = mountView('en', { lang: 'mt' })
    await w.find('[data-testid="promo-share"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/communications/so-much-noise/mt`)
    expect(w.find('[data-testid="promo-share"]').text()).toBe('Link copied')
    vi.unstubAllGlobals()
  })

  it('preloads neither film', () => {
    const w = mountView()
    for (const v of w.findAll('video')) expect(v.attributes('preload')).toBe('none')
  })

  it('keeps the how-we-build film', () => {
    const w = mountView()
    expect(w.find('[data-testid="development-video"] source').attributes('src')).toBe('/media/fontem-devenv.mp4')
  })
})
