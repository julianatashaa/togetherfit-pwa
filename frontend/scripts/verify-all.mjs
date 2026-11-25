// Runs every live verify script against the TEST Supabase project.
//
//   cd frontend && npm run verify:live
//
// The test project must have every migration in database/migrations/
// applied (check with: npm run check:migrations -- --test).
import { spawnSync } from 'child_process'
import { readdirSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { loadTestEnv } from './lib/testEnv.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const passthrough = process.argv.slice(2)

// Fail once, up front, with the setup message -- not five times.
loadTestEnv()

const order = ['pairing', 'rounds', 'checkins', 'denda', 'timeline', 'achievements', 'realtime']
const files = readdirSync(here)
  .filter((f) => /^verify-(?!all).*\.mjs$/.test(f))
  .sort((a, b) => order.findIndex((o) => a.includes(o)) - order.findIndex((o) => b.includes(o)))

const summary = []
for (const file of files) {
  console.log(`\n=== ${file} ===`)
  const result = spawnSync(process.execPath, [join(here, file), ...passthrough], { stdio: 'inherit' })
  summary.push({ file, ok: result.status === 0 })
}

console.log('\n=== Summary ===')
for (const { file, ok } of summary) console.log(`${ok ? 'PASS' : 'FAIL'}  ${file}`)
if (summary.some((s) => !s.ok)) process.exitCode = 1
