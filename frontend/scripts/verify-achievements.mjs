// Live check of round-based achievements (migration 020) against the TEST
// Supabase project (frontend/.env.test.local).
//
//   cd frontend && node scripts/verify-achievements.mjs
//
// Awards happen when a round closes, which can't be fast-forwarded with the
// anon key -- that path (and the backfill) is covered by
// `npm run test:db`. This checks the catalog and that nobody can award
// themselves.
//
// Signs up a throwaway account (tf-verify-...@example.com).
import { createClient } from '@supabase/supabase-js'
import { loadTestEnv } from './lib/testEnv.mjs'

// Test project only -- see scripts/lib/testEnv.mjs
const env = loadTestEnv()

const created = []
const client = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })

const results = []
function check(name, cond, extra) {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
}

async function main() {
  console.log(`Target project: ${env.VITE_SUPABASE_URL}\n`)

  const supabase = client()
  const email = `tf-verify-a-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`
  const { data, error } = await supabase.auth.signUp({ email, password: 'Verify123!' })
  if (error || !data.user) throw new Error(`signUp failed: ${error?.message ?? 'no user'}`)
  created.push(email)

  const cat = await supabase.from('achievements').select('code, name')
  const names = Object.fromEntries((cat.data ?? []).map((r) => [r.code, r.name]))
  check('first_week is "First round completed together"', names.first_week === 'First round completed together', JSON.stringify(cat.data ?? cat.error))
  check('10_checkins is "10 rounds passed together"', names['10_checkins'] === '10 rounds passed together', names['10_checkins'])
  check('5kg_lost still exists', !!names['5kg_lost'])

  const self = await supabase.from('user_achievements').insert({ user_id: data.user.id, achievement_code: '5kg_lost' })
  check('A user cannot award themselves', !!self.error, 'insert succeeded!')

  for (const fn of ['award_personal_achievements', 'award_couple_achievements']) {
    const r = await supabase.rpc(fn, fn === 'award_personal_achievements' ? { p_user_id: data.user.id } : { p_couple_id: data.user.id })
    check(`${fn} is not client-callable`, /permission denied/.test(r.error?.message ?? ''), r.error?.message ?? 'call succeeded!')
  }

  const mine = await supabase.from('user_achievements').select('achievement_code')
  check('New account has no achievements', !mine.error && mine.data.length === 0, JSON.stringify(mine.data ?? mine.error))

  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length) process.exitCode = 1
}

main()
  .catch((err) => {
    console.error('Script error:', err.message ?? err)
    process.exitCode = 1
  })
  .finally(() => {
    if (created.length) console.log(`\nTest account created: ${created.join(', ')}`)
  })
