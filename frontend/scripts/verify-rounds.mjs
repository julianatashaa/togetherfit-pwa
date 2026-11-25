// End-to-end check of round proposal/agreement (migration 015) against the
// REAL Supabase project in frontend/.env, using the same RPCs and queries
// the Round page makes.
//
//   cd frontend && node scripts/verify-rounds.mjs
//
// Signs up throwaway accounts (tf-verify-...@example.com); delete them under
// Authentication -> Users afterwards if you like.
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

const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY
const created = []

function client() {
  return createClient(url, key, { auth: { persistSession: false } })
}

async function signUp(tag) {
  const supabase = client()
  const email = `tf-verify-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`
  const { data, error } = await supabase.auth.signUp({ email, password: 'Verify123!' })
  if (error || !data.user) throw new Error(`signUp ${tag} failed: ${error?.message ?? 'no user'}`)
  created.push(email)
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

async function main() {
  console.log(`Target project: ${url}\n`)

  // Fail fast (before creating any accounts) if 015 isn't visible here.
  const probe = await client().from('rounds').select('id').limit(1)
  if (probe.error) {
    throw new Error(`The rounds table isn't visible on this project (${probe.error.message}). Has migration 015 been run here?`)
  }
  const a = await signUp('a')
  const b = await signUp('b')
  const c = await signUp('c')
  const d = await signUp('d')

  const solo = await a.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'x' })
  check('Unpaired user cannot propose', /paired/.test(solo.error?.message ?? ''), solo.error?.message)

  await pair(a, b)
  await pair(c, d)

  const bad = await a.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: '  ' })
  check('Blank denda rejected with a friendly message', /Write a denda/.test(bad.error?.message ?? ''), bad.error?.message)

  const p = await a.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'Belanja makan' })
  const roundId = p.data
  check('A proposes a weekly 0.5 kg round', !p.error && !!roundId, p.error?.message)

  const bSees = await b.supabase.from('rounds').select('id, status, version, proposed_by').eq('id', roundId).maybeSingle()
  check('B sees the proposal', bSees.data?.status === 'proposed' && bSees.data.proposed_by === a.userId, bSees.error?.message)
  const cSees = await c.supabase.from('rounds').select('id')
  check('Other couple sees no rounds of ours', !cSees.error && cSees.data.every((r) => r.id !== roundId))
  const cParts = await c.supabase.from('round_partners').select('round_id').eq('round_id', roundId)
  check("Other couple can't see our round_partners", !cParts.error && cParts.data.length === 0)

  const directIns = await b.supabase.from('rounds').update({ status: 'active' }).eq('id', roundId).select()
  check('Direct update of a round is blocked', !directIns.error && directIns.data?.length === 0, directIns.error?.message ?? JSON.stringify(directIns.data))

  const self = await a.supabase.rpc('accept_round', { p_round_id: roundId, p_version: 1 })
  check('Proposer cannot accept own proposal', /partner needs to agree/.test(self.error?.message ?? ''), self.error?.message)
  const outsider = await c.supabase.rpc('accept_round', { p_round_id: roundId, p_version: 1 })
  check('Outsider cannot accept', /Round not found/.test(outsider.error?.message ?? ''), outsider.error?.message)

  const edit = await b.supabase.rpc('update_round_proposal', {
    p_round_id: roundId, p_period: 'monthly', p_target_kg: 2, p_denda: '30 min walk'
  })
  check('B suggests changes (monthly, 2 kg, 30 min walk)', !edit.error, edit.error?.message)

  const stale = await a.supabase.rpc('accept_round', { p_round_id: roundId, p_version: 1 })
  check('A accepting the old version is rejected', /changed the proposal/.test(stale.error?.message ?? ''), stale.error?.message)
  const bAcc = await b.supabase.rpc('accept_round', { p_round_id: roundId, p_version: 2 })
  check('B (now proposer) cannot accept', /partner needs to agree/.test(bAcc.error?.message ?? ''), bAcc.error?.message)

  const acc = await a.supabase.rpc('accept_round', { p_round_id: roundId, p_version: 2 })
  check('A says Setuju to version 2', !acc.error, acc.error?.message)

  const active = await a.supabase.from('rounds').select('status, period, target_kg, denda, starts_at, ends_at').eq('id', roundId).single()
  const days = active.data ? (new Date(active.data.ends_at) - new Date(active.data.starts_at)) / 86400000 : 0
  check('Round is active with the agreed terms', active.data?.status === 'active' && active.data.period === 'monthly' && Number(active.data.target_kg) === 2 && active.data.denda === '30 min walk', JSON.stringify(active.data))
  check('Monthly round lasts one calendar month (28-31 days)', days >= 28 && days <= 31, days)

  const parts = await b.supabase.from('round_partners').select('user_id, agreed_at').eq('round_id', roundId)
  check('Both partners have agreed_at set', parts.data?.length === 2 && parts.data.every((r) => r.agreed_at))

  const again = await b.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'x' })
  check('No new proposal while a round is active', /already a round/.test(again.error?.message ?? ''), again.error?.message)
  const editActive = await b.supabase.rpc('update_round_proposal', { p_round_id: roundId, p_period: 'weekly', p_target_kg: 1, p_denda: 'x' })
  check('Active round cannot be edited', /already started/.test(editActive.error?.message ?? ''), editActive.error?.message)

  const anon = await client().rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'x' })
  check('Logged-out caller is rejected', !!anon.error && !/schema cache/.test(anon.error.message), anon.error?.message)

  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length) {
    console.log('FAILED:', failed.map((f) => f.name).join('; '))
    process.exitCode = 1
  }
}

main()
  .catch((err) => {
    console.error('Script error:', err)
    process.exitCode = 1
  })
  .finally(() => {
    if (created.length) {
      console.log('\nTest accounts created (delete under Authentication -> Users if you like):')
      for (const email of created) console.log(` - ${email}`)
    }
  })
