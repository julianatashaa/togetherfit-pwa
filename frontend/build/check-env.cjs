// Build-time check of the two public Supabase settings the app bakes in.
//
// Vite reads VITE_* values from the process environment first (that's how
// Vercel provides them) and then from frontend/.env* files (local
// development). This uses Vite's own loadEnv, so it sees exactly what the
// build will see, and for a production build it:
//   * fails loudly if a value is missing, instead of shipping an app that
//     crashes with "Missing Supabase environment variables";
//   * refuses a service_role key (admin key -- must never reach browsers);
//   * logs where each value came from. Values themselves are never printed.
const { loadEnv } = require('vite')

const REQUIRED = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']

function jwtRole(token) {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).role
  } catch {
    return undefined
  }
}

function checkSupabaseEnv({ mode, root, strict }) {
  const env = loadEnv(mode, root, 'VITE_')
  const problems = []

  for (const name of REQUIRED) {
    const value = env[name]
    const source = process.env[name] ? 'environment variable' : '.env file'
    if (!value) {
      problems.push(`${name} is not set`)
      continue
    }
    console.log(` App • Supabase config: ${name} set (from ${source})`)
  }

  const url = env.VITE_SUPABASE_URL
  if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url.trim())) {
    problems.push('VITE_SUPABASE_URL should look like https://<project-ref>.supabase.co')
  }

  const key = (env.VITE_SUPABASE_ANON_KEY || '').trim()
  if (key) {
    if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
      problems.push('VITE_SUPABASE_ANON_KEY is a SECRET (service_role) key. Use the "anon public" key -- the secret key must never be in the app')
    } else if (!(key.startsWith('eyJ') || key.startsWith('sb_publishable_'))) {
      problems.push('VITE_SUPABASE_ANON_KEY does not look like a Supabase anon/publishable key')
    }
  }

  if (problems.length) {
    const message =
      'Supabase configuration problem:\n  - ' +
      problems.join('\n  - ') +
      '\nOn Vercel: Project -> Settings -> Environment Variables (enabled for this environment, then redeploy).' +
      '\nLocally: frontend/.env (see .env.example).'
    if (strict) throw new Error(message)
    console.warn(` App • WARNING: ${message}`)
  }
}

module.exports = { checkSupabaseEnv }
