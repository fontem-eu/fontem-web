/**
 * Tell the IndexNow engines about every URL in the sitemaps.
 *
 * IndexNow is the open protocol Bing, Yandex, Seznam, Naver and Yep share:
 * one POST and every participating engine learns the URLs, with no account
 * and no verification beyond the key file this site serves at its root
 * (public/<key>.txt). Bing's index is also what DuckDuckGo, Ecosia and
 * ChatGPT's search read, so this is the shortest way into all of them.
 * Google does not take part; it reads the sitemap named in robots.txt.
 *
 * Run by hand after a production deploy that adds pages, never against a
 * non-production origin (the engines would index it):
 *
 *   node scripts/indexnow.mjs              # submit
 *   node scripts/indexnow.mjs --dry-run    # count what would be sent
 *
 * The key is public by design: an engine fetches it from keyLocation to
 * confirm the submitter controls the host.
 */
/* eslint-disable no-console -- a command-line tool: its output is the report */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ORIGIN = 'https://dargle.eu'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
// The protocol's ceiling per request.
const BATCH = 10_000

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')

/** The key is the one 32-hex-character .txt in public/ whose content is its own name. */
export function findKey(files, read) {
  for (const f of files) {
    const m = /^([0-9a-f]{32})\.txt$/.exec(f)
    if (m && read(f).trim() === m[1]) return m[1]
  }
  return null
}

export function locsOf(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim())
}

async function text(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'dargle-indexnow/1.0 (+https://dargle.eu)' } })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const key = findKey(readdirSync(PUBLIC), (f) => readFileSync(path.join(PUBLIC, f), 'utf-8'))
  if (!key) throw new Error('no IndexNow key file in public/')

  const urls = []
  for (const shard of locsOf(await text(`${ORIGIN}/sitemap.xml`))) {
    const found = locsOf(await text(shard)).filter((u) => u.startsWith(`${ORIGIN}/`))
    console.log(`${String(found.length).padStart(6)}  ${shard}`)
    urls.push(...found)
  }
  console.log(`${urls.length} URLs`)
  if (dryRun) return

  for (let i = 0; i < urls.length; i += BATCH) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(ORIGIN).host,
        key,
        keyLocation: `${ORIGIN}/${key}.txt`,
        urlList: urls.slice(i, i + BATCH),
      }),
    })
    // 200 and 202 are both acceptance; anything else names the problem.
    console.log(`batch ${i / BATCH + 1}: HTTP ${res.status} ${res.ok ? '' : await res.text()}`)
    if (!res.ok) process.exitCode = 1
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err.message || err)
    process.exit(1)
  })
}
