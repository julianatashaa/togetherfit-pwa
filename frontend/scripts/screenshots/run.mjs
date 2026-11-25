// Screenshots of every screen at 390 px wide, from the BUILT app with
// made-up data -- no Supabase project involved, nothing sent to one.
//
//   cd frontend && npm run build && npm run screenshots [-- <phase>] [-- --only 09]
//
// Output: docs/screenshots/<phase>/<NN-name>.png (default phase: "latest").
// How it stays offline: every request to *.supabase.co (data, auth, the
// Realtime socket) is answered by mock-supabase.mjs from scenarios.mjs, and
// anything else on Supabase is blocked.
import { createServer } from 'http'
import { existsSync, mkdirSync, readFileSync, statSync } from 'fs'
import { dirname, extname, join } from 'path'
import { fileURLToPath } from 'url'
import { chromium } from 'playwright'
import { mockSupabase } from './mock-supabase.mjs'
import { NOW, scenarios, USER } from './scenarios.mjs'

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// The installable (PWA) build if there is one, else the plain SPA build.
const DIST = existsSync(join(FRONTEND, 'dist', 'pwa', 'index.html')) ? join(FRONTEND, 'dist', 'pwa') : join(FRONTEND, 'dist', 'spa')
const args = process.argv.slice(2)
const onlyIdx = args.indexOf('--only')
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null
const phase = args.find((a, i) => !a.startsWith('--') && (onlyIdx < 0 || i !== onlyIdx + 1)) ?? 'latest'
const OUT = join(FRONTEND, '..', 'docs', 'screenshots', phase)

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('No build found. Run `npm run build` first.')
  process.exit(1)
}

// Static server with SPA fallback (history-mode routes -> index.html).
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = join(DIST, path)
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html')
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`

// The app's Supabase project ref decides the session storage key.
const appEnv = readFileSync(join(FRONTEND, '.env'), 'utf8')
const projectRef = appEnv.match(/VITE_SUPABASE_URL=https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1]
if (!projectRef) throw new Error('Could not read the project ref from frontend/.env')

function fakeJwt() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const exp = Math.floor(Date.parse('2030-01-01T00:00:00Z') / 1000)
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', aud: 'authenticated', exp, email: USER.email })}.mock-signature`
}

const session = {
  access_token: fakeJwt(),
  refresh_token: 'mock-refresh-token',
  token_type: 'bearer',
  expires_in: 60 * 60 * 24 * 365,
  expires_at: Math.floor(Date.parse('2030-01-01T00:00:00Z') / 1000),
  user: USER
}

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
const results = []

for (const sc of scenarios()) {
  if (only && !sc.name.startsWith(only)) continue
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    locale: 'en-MY',
    timezoneId: 'Asia/Kuala_Lumpur',
    // The service worker would bypass the mocked Supabase; it's tested
    // separately by scripts/check-pwa.mjs.
    serviceWorkers: 'block',
    ...(sc.userAgent ? { userAgent: sc.userAgent } : {})
  })
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date(sc.now ?? NOW))
  await mockSupabase(page, sc)

  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  if (sc.signedIn) {
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [`sb-${projectRef}-auth-token`, JSON.stringify(session)]
    )
  }
  if (sc.offline) {
    // The app thinks it's offline (the mock still answers, so the screen fills in).
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }))
  }
  if (sc.installPrompt) {
    // A fake Chrome/Android install prompt, fired shortly after start.
    await page.addInitScript(() => {
      window.addEventListener('load', () =>
        setTimeout(() => {
          const e = new Event('beforeinstallprompt')
          e.prompt = async () => {}
          e.userChoice = Promise.resolve({ outcome: 'dismissed' })
          window.dispatchEvent(e)
        }, 200)
      )
    })
  }
  if (sc.storage) {
    await page.addInitScript((pairs) => {
      for (const [k, v] of Object.entries(pairs)) window.localStorage.setItem(k, v)
    }, sc.storage)
  }

  try {
    await page.goto(`${BASE}${sc.path}`, { waitUntil: sc.delayPaths ? 'domcontentloaded' : 'networkidle' })
    if (sc.actions) await sc.actions(page)
    await page.waitForSelector(sc.waitFor, { timeout: 15000 })
    await page.waitForTimeout(400) // fonts / icons settle
    // A full-page capture would draw the sticky header/tab bar mid-page;
    // for the review image, lay them out in place (top and bottom).
    await page.addStyleTag({ content: '.app-shell__header, .app-shell__tabs { position: static !important; }' })
    const file = join(OUT, `${sc.name}.png`)
    await page.screenshot({ path: file, fullPage: true })
    results.push({ name: sc.name, ok: true, url: page.url().replace(BASE, ''), errors })
  } catch (e) {
    const file = join(OUT, `${sc.name}.FAILED.png`)
    await page.screenshot({ path: file, fullPage: true }).catch(() => undefined)
    results.push({ name: sc.name, ok: false, url: page.url().replace(BASE, ''), errors: [...errors, e.message.split('\n')[0]] })
  }
  await context.close()
}

await browser.close()
server.close()

for (const r of results) {
  console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.name.padEnd(26)} ${r.url}${r.errors.length ? `  !! ${r.errors.join(' | ')}` : ''}`)
}
console.log(`\nSaved to ${OUT}`)
if (results.some((r) => !r.ok || r.errors.length)) process.exitCode = 1
