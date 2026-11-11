/**
 * Share links for the films on /communications: /communications/<film>/<lang>.
 *
 * The renderer gives such a link the card of that film in that language:
 * title, description, poster, and the video for the fetchers that play one
 * inline. What has to hold: the card's words are the page's own (the
 * renderer's image has no locale files, so src/ssr/films.js carries a copy),
 * every one of the 24 languages has one, an unknown film or language is a
 * real 404, and the card tags come out right.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { FILMS, FILM_LANGS, filmMedia, filmPath, isFilm } from '../../src/ssr/films.js'
import { filmPage } from '../../src/ssr/pages.js'
import { classify } from '../../src/ssr/routes.js'
import { renderHead } from '../../src/ssr/head.js'
import { EU_CODES } from '../../src/composables/eu-languages.js'

const LOCALES = path.resolve(__dirname, '../../src/locales')
const locale = (code) => JSON.parse(fs.readFileSync(path.join(LOCALES, `${code}.json`), 'utf8'))

describe('films.js', () => {
  it('covers the 24 languages the site has', () => {
    expect(FILM_LANGS).toEqual(EU_CODES)
    expect(Object.keys(FILMS['so-much-noise'].text).sort()).toEqual([...EU_CODES].sort())
  })

  it.each(EU_CODES)('%s: the card says what the page says', (code) => {
    const { communications } = locale(code)
    expect(FILMS['so-much-noise'].text[code]).toEqual({
      title: communications.promo_title,
      description: communications.promo_desc,
    })
  })

  it('names the files the page plays', () => {
    expect(filmPath('so-much-noise', 'de')).toBe('/communications/so-much-noise/de')
    expect(filmMedia('so-much-noise', 'de')).toEqual({
      video: '/media/promo/so-much-noise/de.mp4',
      poster: '/media/promo/so-much-noise/de.jpg',
    })
    expect(isFilm('so-much-noise', 'xx')).toBe(false)
    expect(isFilm('constructor', 'de')).toBe(false)
  })
})

describe('filmPage', () => {
  it('gives the share link its language’s title, description, poster and video', () => {
    const p = filmPage('so-much-noise', 'de')
    expect(p.status).toBe(200)
    expect(p.title).toBe('So viel Lärm — Dargle')
    expect(p.description).toBe(FILMS['so-much-noise'].text.de.description)
    expect(p.canonicalPath).toBe('/communications/so-much-noise/de')
    expect(p.ogImage).toEqual({ url: 'https://dargle.eu/media/promo/so-much-noise/de.jpg', width: 1280, height: 720 })
    expect(p.ogVideo).toEqual({ url: 'https://dargle.eu/media/promo/so-much-noise/de.mp4', type: 'video/mp4', width: 1920, height: 1080 })
    expect(p.html).toContain('<video src="/media/promo/so-much-noise/de.mp4"')
    expect(p.html).toContain('preload="none"')
  })

  it('keeps every language’s card inside what a preview shows', () => {
    for (const code of EU_CODES) {
      const p = filmPage('so-much-noise', code)
      expect(p.title.length, code).toBeLessThanOrEqual(60)
      expect(p.description.length, code).toBeLessThanOrEqual(160)
      expect(p.description.endsWith('…'), code).toBe(false)
    }
  })

  it('is a 404 for a film or language that does not exist', () => {
    expect(filmPage('so-much-noise', 'xx').status).toBe(404)
    expect(filmPage('no-such-film', 'de').status).toBe(404)
  })

  it('is what the renderer picks for the share path, and only that', () => {
    expect(classify('/communications/so-much-noise/de')).toEqual({ kind: 'film', id: 'so-much-noise', lang: 'de' })
    expect(classify('/communications/so-much-noise/de/')).toEqual({ kind: 'film', id: 'so-much-noise', lang: 'de' })
    expect(classify('/communications').kind).toBe('app')
    expect(classify('/communications/so-much-noise').kind).toBe('app')
  })
})

describe('renderHead with a film', () => {
  it('emits the image with its size and the video for inline players', () => {
    const p = filmPage('so-much-noise', 'el')
    const html = renderHead({ title: p.title, ogImage: p.ogImage, ogVideo: p.ogVideo })
    expect(html).toContain('<meta property="og:image" content="https://dargle.eu/media/promo/so-much-noise/el.jpg"/>')
    expect(html).toContain('<meta property="og:image:width" content="1280"/>')
    expect(html).toContain('<meta property="og:video" content="https://dargle.eu/media/promo/so-much-noise/el.mp4"/>')
    expect(html).toContain('<meta property="og:video:secure_url" content="https://dargle.eu/media/promo/so-much-noise/el.mp4"/>')
    expect(html).toContain('<meta property="og:video:type" content="video/mp4"/>')
    expect(html).toContain('<meta property="og:video:height" content="1080"/>')
  })

  it('still takes a bare image URL, as every other page passes one', () => {
    const html = renderHead({ ogImage: 'https://dargle.eu/og-card.png' })
    expect(html).toContain('<meta property="og:image" content="https://dargle.eu/og-card.png"/>')
    expect(html).not.toContain('og:image:width')
    expect(html).not.toContain('og:video')
  })
})
