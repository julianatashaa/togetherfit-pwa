// Compares database/migrations/*.sql with what a project's schema_migrations
// table (migration 019) says has been applied. Read-only.
//
//   cd frontend
//   npm run check:migrations              # the app's project (frontend/.env)
//   npm run check:migrations -- --test    # the test project (.env.test.local)
//
// Exit code 1 if anything is missing, so it can gate a deploy later.
import { createClient } from '@supabase/supabase-js'
import { existsSync, readdirSync, readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { loadTestEnv } from './lib/testEnv.mjs'

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS = join(FRONTEND, '..', 'database', 'migrations')

function appEnv() {
  const path = join(FRONTEND, '.env')
  if (!existsSync(path)) throw new Error('frontend/.env not found')
  const env = Object.fromEntries(
    readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.includes('=') && !l.trimStart().startsWith('#'))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
  )
  return { VITE_SUPABASE_URL: env.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY }
}

async function main() {
  const useTest = process.argv.includes('--test')
  const env = useTest ? loadTestEnv() : appEnv()
  console.log(`Project: ${env.VITE_SUPABASE_URL} (${useTest ? 'test' : 'app'})\n`)

  const files = readdirSync(MIGRATIONS)
    .filter((f) => /^\d{3}_.*\.sql$/.test(f))
    .sort()
    .map((f) => ({ version: f.slice(0, 3), name: f.replace(/\.sql$/, '') }))

  const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  const { data, error } = await supabase.from('schema_migrations').select('version, name, applied_at').order('version')

  if (error) {
    if (/schema cache|does not exist/.test(error.message)) {
      console.log('schema_migrations does not exist yet: run database/migrations/019_schema_migrations.sql first.')
      process.exitCode = 1
      return
    }
    throw error
  }

  const applied = new Map(data.map((r) => [r.version, r]))
  const missing = files.filter((f) => !applied.has(f.version))
  const unknown = data.filter((r) => !files.some((f) => f.version === r.version))

  for (const f of files) {
    const row = applied.get(f.version)
    console.log(`${row ? 'applied ' : 'MISSING '} ${f.name}${row ? `  (${row.applied_at.slice(0, 10)})` : ''}`)
  }

  if (unknown.length) {
    console.log(`\nRecorded in the database but not in the repo: ${unknown.map((r) => r.name).join(', ')}`)
  }

  if (missing.length) {
    console.log(`\n${missing.length} migration(s) not applied. Run them in order in the SQL Editor: ${missing.map((m) => m.name).join(', ')}`)
    process.exitCode = 1
  } else {
    console.log(`\nUp to date: all ${files.length} migrations applied.`)
  }
}

main().catch((err) => {
  console.error('Error:', err.message ?? err)
  process.exitCode = 1
})
