// Runs every database test file (test-*.mjs) against a fresh in-process
// Postgres (PGlite) loaded with ALL migrations in database/migrations/.
// No Supabase project, network or Docker needed.
//
//   npm run test:db                 (from the repo root)
//   npm run test:db -- rounds       (only files whose name contains "rounds")
//
// Each file runs in its own process (and so its own fresh database).
import { spawnSync } from 'child_process'
import { readdirSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const here = dirname(fileURLToPath(import.meta.url))
const filter = process.argv[2] ?? ''
const files = readdirSync(here)
  .filter((f) => /^test-.*\.mjs$/.test(f) && f.includes(filter))
  .sort()

if (files.length === 0) {
  console.error(`No test files match "${filter}".`)
  process.exit(1)
}

const summary = []

for (const file of files) {
  console.log(`\n=== ${file} ===`)
  const result = spawnSync(process.execPath, [join(here, file)], { stdio: 'inherit' })
  summary.push({ file, ok: result.status === 0 })
}

console.log('\n=== Summary ===')
for (const { file, ok } of summary) console.log(`${ok ? 'PASS' : 'FAIL'}  ${file}`)

if (summary.some((s) => !s.ok)) {
  process.exitCode = 1
}
