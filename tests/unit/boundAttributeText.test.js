import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'
import { parse } from 'vue/compiler-sfc'

/**
 * English written into a bound attribute people read or hear.
 *
 * vue/no-bare-strings-in-template (eslint.config.js) checks text and static
 * attributes only. `:aria-label="following ? `Unfollow ${tag}` : `Follow ${tag}`"`
 * passed it and showed English in every language until the page check met it
 * on staging (2026-11-22). This reads every template's bound title, aria-*,
 * placeholder and alt, sets aside what goes through $t()/t(), and fails on a
 * string left with words in it.
 */
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src')
const ATTRS = new Set(['title', 'aria-label', 'aria-description', 'aria-placeholder',
  'aria-roledescription', 'aria-valuetext', 'placeholder', 'alt'])

function vueFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return vueFiles(p)
    return e.name.endsWith('.vue') ? [p] : []
  })
}

/** `expr` without its translation calls: $t(...), t(...), te(...). */
export function withoutTranslations(expr) {
  let out = ''
  for (let i = 0; i < expr.length; i++) {
    const call = /^(\$t|\$te|t|te)\(/.exec(expr.slice(i))
    if (call && !/[\w$.]/.test(expr[i - 1] || '')) {
      let depth = 0
      let j = i + call[1].length
      for (; j < expr.length; j++) {
        if (expr[j] === '(') depth++
        else if (expr[j] === ')' && --depth === 0) break
      }
      i = j
      out += '""'
      continue
    }
    out += expr[i]
  }
  return out
}

/** The string literals in `expr` that carry words: two letters or more. */
export function wordyLiterals(expr) {
  const found = []
  for (const m of expr.matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`/g)) {
    const text = (m[1] ?? m[2] ?? m[3] ?? '').replace(/\$\{[^}]*\}/g, '')
    if (/\p{L}{2,}/u.test(text)) found.push(m[0])
  }
  return found
}

function boundAttributes(node, out = []) {
  for (const prop of node.props || []) {
    if (prop.type === 7 && prop.name === 'bind' && ATTRS.has(prop.arg?.content) && prop.exp) {
      out.push({ attr: prop.arg.content, expr: prop.exp.content, line: prop.loc.start.line })
    }
  }
  for (const child of node.children || []) boundAttributes(child, out)
  for (const branch of node.branches || []) boundAttributes(branch, out)
  return out
}

describe('bound attributes people read', () => {
  it('helpers: translation calls are set aside, words are found', () => {
    expect(withoutTranslations("$t(on ? 'feed.unfollow' : 'feed.follow')")).toBe('""')
    expect(wordyLiterals(withoutTranslations("x ? t('a.b', { n }) : 'Close panel'"))).toEqual(["'Close panel'"])
    expect(wordyLiterals('`Follow ${tag}`')).toEqual(['`Follow ${tag}`'])
    expect(wordyLiterals("x || '—'")).toEqual([])
    expect(wordyLiterals('`${a} · ${b}`')).toEqual([])
  })

  it('carry no English of their own', () => {
    const found = []
    for (const file of vueFiles(SRC)) {
      const { descriptor } = parse(fs.readFileSync(file, 'utf8'), { filename: file })
      if (!descriptor.template?.ast) continue
      for (const { attr, expr, line } of boundAttributes(descriptor.template.ast)) {
        for (const literal of wordyLiterals(withoutTranslations(expr))) {
          found.push(`${path.relative(SRC, file)}:${line} :${attr} ${literal}`)
        }
      }
    }
    expect(found).toEqual([])
  })
})
