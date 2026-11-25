// Where the live verify scripts point: a SEPARATE test Supabase project,
// never the real one by accident.
//
// Keys come from (first match wins):
//   1. environment variables TEST_SUPABASE_URL / TEST_SUPABASE_ANON_KEY
//   2. frontend/.env.test.local  (git-ignored -- see .env.test.example)
//
// Safety: if the test URL equals the app's real project (frontend/.env),
// the scripts refuse to run unless --allow-prod is passed explicitly.
import { existsSync, readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TEST_ENV_FILE = join(FRONTEND, '.env.test.local')
const APP_ENV_FILE = join(FRONTEND, '.env')

function readEnvFile(path) {
  if (!existsSync(path)) return {}
  return Object.fromEntries(
    readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.includes('=') && !line.trimStart().startsWith('#'))
      .map((line) => {
        const idx = line.indexOf('=')
        return [line.slice(0, idx).trim(), line.slice(idx + 1).trim()]
      })
  )
}

// Returned under the VITE_* names the scripts already use.
export function loadTestEnv() {
  const file = readEnvFile(TEST_ENV_FILE)
  const url = process.env.TEST_SUPABASE_URL || file.TEST_SUPABASE_URL
  const key = process.env.TEST_SUPABASE_ANON_KEY || file.TEST_SUPABASE_ANON_KEY

  if (!url || !key) {
    throw new Error(
      'No test project configured. Copy frontend/.env.test.example to frontend/.env.test.local and fill in ' +
        'TEST_SUPABASE_URL and TEST_SUPABASE_ANON_KEY from your TEST Supabase project (or set them as environment variables).'
    )
  }

  const appUrl = readEnvFile(APP_ENV_FILE).VITE_SUPABASE_URL
  if (appUrl && url.replace(/\/+$/, '') === appUrl.replace(/\/+$/, '') && !process.argv.includes('--allow-prod')) {
    throw new Error(
      `TEST_SUPABASE_URL is the app's real project (${appUrl}). These scripts create throwaway accounts, ` +
        'so they refuse to run there. Point them at the test project, or pass --allow-prod if you really mean it.'
    )
  }

  return { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key }
}
