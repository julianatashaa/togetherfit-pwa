// Live check that weigh_in_timeline (migration 018) respects RLS on the
// REAL Supabase project in frontend/.env: an outsider gets none of anyone
// else's rows, and a paired user sees exactly their own + partner's rows.
// Because it runs against the real database, it also proves the test
// accounts can't see any REAL user's weigh-ins through the view.
//
//   cd frontend && node scripts/verify-timeline.mjs
//
// Signs up throwaway accounts (tf-verify-...@example.com).
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'

const env = Object.fromEntries(
  readFileSync('.env', 'utf8')
    .split('\n')
    .filter((line) => line.includes('='))
    .map((line) => {
      const idx = line.indexOf('=')
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim()]
    })
)

const created = []
const client = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })

async function signUp(tag, startKg) {
  const supabase = client()
  const email = `tf-verify-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`
  const { data, error } = await supabase.auth.signUp({ email, password: 'Verify123!' })
  if (error || !data.user) throw new Error(`signUp ${tag} failed: ${error?.message ?? 'no user'}`)
  created.push(email)
  // Onboarding: same update the Onboarding page makes.
  const upd = await supabase
    .from('profiles')
    .update({ name: tag, starting_weight_kg: startKg, goal_weight_kg: startKg - 10 })
    .eq('id', data.user.id)
  if (upd.error) throw new Error(`onboarding ${tag} failed: ${upd.error.message}`)
  return { supabase, userId: data.user.id }
}

async function pair(x, y) {
  const inv = await x.supabase.rpc('create_couple_invite')
  if (inv.error) throw new Error(inv.error.message)
  const j = await y.supabase.rpc('join_couple_by_code', { p_code: inv.data[0].code })
  if (j.error) throw new Error(j.error.message)
}

const results = []
function check(name, cond, extra) {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
}

async function timeline(u) {
  const { data, error } = await u.supabase.from('weigh_in_timeline').select('user_id, kind, weight_kg')
  if (error) throw new Error(error.message)
  return data
}

async function main() {
  console.log(`Target project: ${env.VITE_SUPABASE_URL}\n`)

  const probe = await client().from('weigh_in_timeline').select('user_id').limit(1)
  if (probe.error) throw new Error(`weigh_in_timeline isn't visible (${probe.error.message}). Has migration 018 been run here?`)
  check('Logged-out caller sees zero rows', probe.data.length === 0, `${probe.data.length} rows`)

  const a = await signUp('a', 80)
  const b = await signUp('b', 70)
  const c = await signUp('c', 90)
  const d = await signUp('d', 60)
  const x = await signUp('x', 100)
  await pair(a, b)
  await pair(c, d)

  const p = await a.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'x' })
  await b.supabase.rpc('accept_round', { p_round_id: p.data, p_version: 1 })
  await a.supabase.rpc('record_start_weight', { p_round_id: p.data, p_weight_kg: 79.6 })

  const xs = await timeline(x)
  check('Outsider sees zero rows of anyone else', xs.every((r) => r.user_id === x.userId), JSON.stringify(xs))
  check('Outsider sees just their own onboarding weight', xs.length === 1 && xs[0].kind === 'onboarding')

  const as = await timeline(a)
  const aUsers = new Set(as.map((r) => r.user_id))
  check('A sees only A and partner B', aUsers.size === 2 && aUsers.has(a.userId) && aUsers.has(b.userId), [...aUsers].join(','))
  const aOwn = as.filter((r) => r.user_id === a.userId).map((r) => `${r.kind}:${Number(r.weight_kg)}`).sort()
  check("A's rows: onboarding 80 + round_start 79.6", JSON.stringify(aOwn) === JSON.stringify(['onboarding:80', 'round_start:79.6']), JSON.stringify(aOwn))

  const bs = await timeline(b)
  check("B sees A's round start weight (partner visibility)", bs.some((r) => r.user_id === a.userId && r.kind === 'round_start'))

  const cs = await timeline(c)
  const cUsers = new Set(cs.map((r) => r.user_id))
  check('C (other couple) sees only C and D', cUsers.size === 2 && cUsers.has(c.userId) && cUsers.has(d.userId), [...cUsers].join(','))
  check('C sees none of A/B', !cs.some((r) => r.user_id === a.userId || r.user_id === b.userId))

  const latest = await a.supabase.rpc('my_latest_weigh_in')
  check('my_latest_weigh_in reads the timeline (79.6)', Number(latest.data?.[0]?.weight_kg) === 79.6, JSON.stringify(latest.data ?? latest.error))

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
    if (created.length) {
      console.log('\nTest accounts created (delete under Authentication -> Users if you like):')
      for (const email of created) console.log(` - ${email}`)
    }
  })
