// Checks the installable build (dist/pwa) in a real browser with its real
// service worker. No Supabase project is contacted (all *.supabase.co
// requests are blocked).
//
//   cd frontend && npm run build && npm run check:pwa
//
// Verifies: manifest + icons + install meta tags; service worker controls
// the page; online page loads are network-first (a new version shows up
// straight away); offline the saved app opens (with the offline banner);
// with no saved app, offline.html; nothing from Supabase is ever cached.
import { createServer } from 'http'
import { existsSync, readFileSync, statSync } from 'fs'
import { dirname, extname, join } from 'path'
import { fileURLToPath } from 'url'
import { chromium } from 'playwright'

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'pwa')
if (!existsSync(join(DIST, 'sw.js'))) {
  console.error('No PWA build found. Run `npm run build` first.')
  process.exit(1)
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2' }
let release = 'v1' // stamped into index.html to detect network-first

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = join(DIST, path)
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html')
  let body = readFileSync(file)
  if (file.endsWith('index.html')) body = Buffer.from(body.toString().replace('</head>', `<meta name="tf-release" content="${release}"></head>`))
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
  res.end(body)
})
const sockets = new Set()
server.on('connection', (socket) => {
  sockets.add(socket)
  socket.on('close', () => sockets.delete(socket))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

// Really offline: Playwright's setOffline() doesn't stop requests made by
// the service worker itself, so also take the server down completely.
async function goOffline(context) {
  await context.setOffline(true) // makes navigator.onLine false for the app
  await new Promise((r) => {
    server.close(() => r())
    for (const s of sockets) s.destroy()
  })
}
const BASE = `http://127.0.0.1:${server.address().port}`

const results = []
function check(name, cond, extra) {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
}

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
await context.route(/supabase\.co/, (route) => route.abort())
const page = await context.newPage()

try {
  // --- Manifest, icons, meta tags ------------------------------------------
  const manifest = await (await fetch(`${BASE}/manifest.json`)).json()
  check('Manifest: name and short_name', manifest.name === 'TogetherFit' && manifest.short_name === 'TogetherFit')
  check('Manifest: opens standalone at /', manifest.display === 'standalone' && manifest.start_url === '/' && manifest.scope === '/')
  check('Manifest: colours set', manifest.theme_color && manifest.background_color)
  const sizes = manifest.icons.map((i) => `${i.sizes}:${i.purpose ?? 'any'}`)
  check('Manifest: 192 and 512 icons plus a maskable icon', sizes.includes('192x192:any') && sizes.includes('512x512:any') && sizes.includes('512x512:maskable'), sizes.join(', '))
  const iconStatuses = await Promise.all(manifest.icons.map(async (i) => (await fetch(`${BASE}/${i.src}`)).headers.get('content-type')))
  check('Every manifest icon is served as a PNG', iconStatuses.every((t) => t === 'image/png'), iconStatuses.join(', '))

  await page.goto(`${BASE}/login`)
  const head = await page.evaluate(() => ({
    manifest: !!document.querySelector('link[rel="manifest"]'),
    apple: document.querySelectorAll('link[rel="apple-touch-icon"]').length,
    capable: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content'),
    theme: document.querySelector('meta[name="theme-color"]')?.getAttribute('content')
  }))
  check('Page links the manifest', head.manifest)
  check('Apple touch icons and full-screen meta for iPhone', head.apple >= 1 && head.capable === 'yes', JSON.stringify(head))
  check('Theme colour meta present', !!head.theme)

  // --- Service worker --------------------------------------------------------
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  check('Service worker installed for the whole app', scope === `${BASE}/`, scope)
  await page.reload()
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller)
  check('Service worker controls the page', controlled)

  const cached = await page.evaluate(async () => {
    const out = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const req of await cache.keys()) out.push(req.url)
    }
    return out
  })
  check('App shell (index.html) is saved for offline use', cached.some((u) => /\/index\.html/.test(u)))
  check('Offline page is saved for offline use', cached.some((u) => /\/offline\.html/.test(u)))
  check('Nothing from Supabase is ever cached', !cached.some((u) => u.includes('supabase.co')), cached.filter((u) => u.includes('supabase')).join(', '))

  // --- Network-first when online ----------------------------------------------
  release = 'v2'
  await page.goto(`${BASE}/login`)
  const seen = await page.evaluate(() => document.querySelector('meta[name="tf-release"]')?.getAttribute('content'))
  check('Online, a new version of the app loads straight away (network first)', seen === 'v2', seen)

  // --- Offline -----------------------------------------------------------------
  await goOffline(context)
  const probe = await fetch(`${BASE}/login`).then(() => 'reachable').catch(() => 'unreachable')
  check('(test setup) the server is really unreachable now', probe === 'unreachable', probe)
  await page.goto(`${BASE}/round`)
  await page.waitForSelector('text=Welcome back', { timeout: 15000 }).catch(() => undefined)
  const offlineApp = await page.evaluate(() => ({
    app: !!document.querySelector('#q-app'),
    login: document.body.innerText.includes('Welcome back'),
    banner: document.body.innerText.includes("You're offline")
  }))
  check('Offline, the saved app still opens', offlineApp.app && offlineApp.login, JSON.stringify(offlineApp))
  check('Offline, the app shows the offline banner', offlineApp.banner)

  // Simulate "app not saved yet": remove index.html from the cache.
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const req of await cache.keys()) if (/\/index\.html/.test(req.url)) await cache.delete(req)
    }
  })
  await page.goto(`${BASE}/home`)
  const fallback = await page.evaluate(() => document.title + ' | ' + document.body.innerText)
  check('Offline with no saved app: the offline page appears', /Offline/.test(fallback) && /You're offline/.test(fallback) && /Try again/.test(fallback), fallback.slice(0, 120))
} catch (err) {
  check('Script ran to the end', false, err.message)
} finally {
  await browser.close()
  if (server.listening) server.close()
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
if (failed.length) process.exitCode = 1
