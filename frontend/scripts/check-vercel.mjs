// Checks frontend/vercel.json against the production build, by serving
// dist/pwa the way Vercel does: an existing file wins; otherwise the first
// matching rewrite; then EVERY matching header rule is applied.
//
//   cd frontend && npm run build && npm run check:vercel
//
// No Supabase project is contacted (*.supabase.co is blocked).
import { createServer } from 'http'
import { existsSync, readFileSync, statSync } from 'fs'
import { dirname, extname, join } from 'path'
import { fileURLToPath } from 'url'
import { chromium } from 'playwright'

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..')
const config = JSON.parse(readFileSync(join(FRONTEND, 'vercel.json'), 'utf8'))
const DIST = join(FRONTEND, config.outputDirectory)
if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`No build at ${config.outputDirectory}. Run \`npm run build\` first.`)
  process.exit(1)
}

// Vercel source patterns used here: literal paths and "(.*)".
// Escape everything literal, keep each "(.*)" as a wildcard group.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const toRegex = (source) => new RegExp('^' + source.split('(.*)').map(escapeRegex).join('(.*)') + '$')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff': 'font/woff' }

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let servedPath = path
  let file = join(DIST, path)
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
    const rewrite = config.rewrites.find((r) => toRegex(r.source).test(path))
    servedPath = rewrite ? rewrite.destination : path
    file = join(DIST, servedPath)
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404).end('not found')
    return
  }
  const headers = { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }
  for (const rule of config.headers) {
    if (toRegex(rule.source).test(path)) for (const h of rule.headers) headers[h.key] = h.value
  }
  res.writeHead(200, headers).end(readFileSync(file))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`

const results = []
function check(name, cond, extra) {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
}
const get = async (p) => {
  const r = await fetch(BASE + p)
  return { status: r.status, type: r.headers.get('content-type') ?? '', cache: r.headers.get('cache-control') ?? '', body: await r.text() }
}

try {
  check('vercel.json builds the PWA into dist/pwa', config.buildCommand === 'npm run build' && config.outputDirectory === 'dist/pwa')

  for (const p of ['/join/K7MQ2XPA', '/round', '/history', '/profile/edit']) {
    const r = await get(p)
    check(`${p} (refresh / deep link) serves the app`, r.status === 200 && r.type.startsWith('text/html') && r.body.includes('<title>TogetherFit</title>'), `${r.status} ${r.type}`)
  }

  const sw = await get('/sw.js')
  check('/sw.js is the service worker, never cached', sw.status === 200 && sw.type.includes('javascript') && /no-cache/.test(sw.cache) && sw.body.includes('workbox'), `${sw.type} | ${sw.cache}`)
  const mf = await get('/manifest.json')
  check('/manifest.json is the manifest, never cached', mf.status === 200 && mf.type === 'application/manifest+json' && /no-cache/.test(mf.cache) && JSON.parse(mf.body).name === 'TogetherFit', `${mf.type} | ${mf.cache}`)
  const idx = await get('/index.html')
  check('/index.html is revalidated (no-cache)', /no-cache/.test(idx.cache), idx.cache)
  const off = await get('/offline.html')
  check('/offline.html is served as itself', off.status === 200 && off.body.includes("You're offline"))

  const asset = idx.body.match(/\/assets\/[^"']+\.js/)?.[0]
  const a = asset ? await get(asset) : null
  check('Hashed /assets/* files are cached for a year', a && a.status === 200 && /immutable/.test(a.cache), a?.cache)
  const icon = await get('/icons/icon-192x192.png')
  check('Icons are served as files (not rewritten to the app)', icon.status === 200 && icon.type === 'image/png', icon.type)

  // A partner opens an invite link fresh on their phone: the app must boot
  // and send them to login, remembering the invite.
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
  await context.route(/supabase\.co/, (route) => route.abort())
  const page = await context.newPage()
  await page.goto(`${BASE}/join/K7MQ2XPA`)
  await page.waitForURL(/\/login/, { timeout: 15000 }).catch(() => undefined)
  const url = new URL(page.url())
  check('Opening /join/<code> fresh lands on login, keeping the invite', url.pathname === '/login' && url.searchParams.get('redirect') === '/join/K7MQ2XPA', page.url().replace(BASE, ''))
  await browser.close()
} catch (err) {
  check('Script ran to the end', false, err.message)
} finally {
  server.close()
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
if (failed.length) process.exitCode = 1
