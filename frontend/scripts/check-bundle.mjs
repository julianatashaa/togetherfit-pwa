// Scans the built app (dist/spa) for secrets that must never ship to the
// browser. Run after `npm run build`:
//
//   cd frontend && npm run build && npm run check:bundle
//
// Only VITE_-prefixed variables that the code actually references end up in
// the bundle (Vite's rule; quasar.config.js adds no build.env). This is the
// belt-and-braces check that it stays that way:
//   - Supabase personal access tokens (sbp_...)  -- used by gen:types only
//   - any JWT whose role is service_role          -- admin key, server only
//   - the names of server-only variables
import { existsSync, readdirSync, readFileSync, statSync } from 'fs'
import { basename, dirname, join } from 'path'
import { fileURLToPath } from 'url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
// Scan whichever builds exist (installable PWA and/or plain SPA).
const DISTS = ['pwa', 'spa'].map((d) => join(ROOT, d)).filter((d) => existsSync(join(d, 'index.html')))

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

function jwtRoles(text) {
  const roles = []
  for (const [token] of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g)) {
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
      roles.push(payload.role)
    } catch {
      // not a JWT after all
    }
  }
  return roles
}

if (!DISTS.length) {
  console.error('No build found in dist/. Run `npm run build` first.')
  process.exit(1)
}
const files = DISTS.flatMap(walk).filter((f) => /\.(js|css|html|json|map|webmanifest)$/.test(f))

const problems = []
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  if (/sbp_[A-Za-z0-9]{6,}/.test(text)) problems.push(`${file}: Supabase personal access token (sbp_...)`)
  if (jwtRoles(text).includes('service_role')) problems.push(`${file}: service_role key`)
  for (const name of ['SUPABASE_ACCESS_TOKEN', 'SUPABASE_SERVICE_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
    if (text.includes(name)) problems.push(`${file}: mentions ${name}`)
  }
}

if (problems.length) {
  console.error('SECRETS FOUND IN THE BUNDLE -- do not deploy:\n' + problems.map((p) => ` - ${p}`).join('\n'))
  process.exit(1)
}

console.log(`OK: scanned ${files.length} files in ${DISTS.map((d) => 'dist/' + basename(d)).join(' + ')}, no secrets found.`)
