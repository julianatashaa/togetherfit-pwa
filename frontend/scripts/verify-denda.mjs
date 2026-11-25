// Live check of set_denda_done (migration 017) against the REAL Supabase
// project in frontend/.env.
//
//   cd frontend && node scripts/verify-denda.mjs
//
// A round can only fail once its end time has passed, which can't be
// fast-forwarded with the anon key -- so this checks that the function is
// deployed and refuses what it should. Marking/undoing a denda on a failed
// round is covered by the local database tests.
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

async function signUp(tag) {
  const supabase = client()
  const email = `tf-verify-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`
  const { data, error } = await supabase.auth.signUp({ email, password: 'Verify123!' })
  if (error || !data.user) throw new Error(`signUp ${tag} failed: ${error?.message ?? 'no user'}`)
  created.push(email)
  return { supabase, userId: data.user.id }
}

const results = []
function check(name, cond, extra) {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
}

async function main() {
  console.log(`Target project: ${env.VITE_SUPABASE_URL}\n`)

  const probe = await client().rpc('set_denda_done', { p_round_id: '00000000-0000-0000-0000-000000000000', p_done: true })
  if (/schema cache|Could not find/.test(probe.error?.message ?? '')) {
    throw new Error(`set_denda_done isn't deployed (${probe.error.message}). Has migration 017 been run here?`)
  }
  check('Logged-out caller is rejected', !!probe.error, probe.error?.message)

  const a = await signUp('a')
  const b = await signUp('b')
  const c = await signUp('c')
  const inv = await a.supabase.rpc('create_couple_invite')
  await b.supabase.rpc('join_couple_by_code', { p_code: inv.data[0].code })

  const p = await a.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'Belanja makan' })
  const onProposed = await a.supabase.rpc('set_denda_done', { p_round_id: p.data, p_done: true })
  check('No denda on a proposed round', /no denda/.test(onProposed.error?.message ?? ''), onProposed.error?.message)

  await b.supabase.rpc('accept_round', { p_round_id: p.data, p_version: 1 })
  const onActive = await b.supabase.rpc('set_denda_done', { p_round_id: p.data, p_done: true })
  check('No denda on a running round', /no denda/.test(onActive.error?.message ?? ''), onActive.error?.message)

  const outsider = await c.supabase.rpc('set_denda_done', { p_round_id: p.data, p_done: true })
  check("Outsider can't touch our round", /Round not found/.test(outsider.error?.message ?? ''), outsider.error?.message)

  const rows = await a.supabase.from('round_partners').select('denda_done_at').eq('round_id', p.data)
  check('Nothing was marked done', rows.data?.length === 2 && rows.data.every((r) => r.denda_done_at === null), JSON.stringify(rows.data))

  const failed = results.filter((x) => !x.pass)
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
