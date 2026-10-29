/**
 * The SSR image holds every module the server imports.
 *
 * Dockerfile.ssr copies the server a directory or file at a time, not the
 * whole tree. On 2026-10-29 #717 made src/ssr/pages.js import
 * src/utils/contractPath.js, which the image did not copy. Every test
 * passed, since they run from the checkout; the new pod crash-looped on
 * ERR_MODULE_NOT_FOUND, and promotion stopped at "fontem-web-testing not
 * Healthy". This walks the server's relative imports from its entry point
 * and checks that the runtime stage copies each one.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '../..')
const ENTRY = 'server/ssr.js'

/** Relative imports (static, re-exports, dynamic) reachable from `entry`. */
function reachable(entry) {
  const seen = new Set()
  const pending = [entry]
  while (pending.length) {
    const file = pending.pop()
    if (seen.has(file)) continue
    seen.add(file)
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8')
    const specifiers = source.matchAll(
      /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm,
    )
    for (const [, spec] of specifiers) {
      pending.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec)))
    }
  }
  return [...seen]
}

/** Sources the final stage COPYs from the build context (not --from=). */
function copiedIntoRuntime() {
  const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile.ssr'), 'utf8')
  const stages = dockerfile.split(/^FROM\s/m)
  return stages[stages.length - 1]
    .split('\n')
    .filter((line) => /^COPY\s/.test(line) && !/--from=/.test(line))
    .flatMap((line) => line.trim().split(/\s+/).slice(1, -1))
    .map((src) => src.replace(/\/$/, ''))
}

describe('the SSR image', () => {
  it('copies every module the server imports', () => {
    const copied = copiedIntoRuntime()
    const missing = reachable(ENTRY).filter(
      (file) => !copied.some((src) => file === src || file.startsWith(`${src}/`)),
    )
    expect(missing).toEqual([])
  })

  it('walks the import graph past the entry point', () => {
    // Guard the guard: a walk that stopped at server/ssr.js would pass
    // whatever the Dockerfile copied.
    expect(reachable(ENTRY)).toEqual(
      expect.arrayContaining(['src/ssr/pages.js', 'src/utils/contractPath.js']),
    )
  })
})
