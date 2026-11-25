// Live check that Supabase Realtime (migration 021) delivers a couple's
// changes to the partner and to NOBODY else, on the TEST project
// (frontend/.env.test.local).
//
//   cd frontend && node scripts/verify-realtime.mjs
//
// B (partner), C (another couple) and X (unpaired) subscribe to every
// published table with NO filter -- the worst case: only RLS decides what
// each receives. Then A proposes a round, B agrees, A records a start
// weight, asks for a penalty change and withdraws it (023/024); D cancels a
// proposal of C/D's (024). B must hear about A/B's changes and C about the
// cancel; nobody may hear about another couple's rows. DELETE events (which
// Realtime can't check against RLS) may reach anyone, so any that arrive
// must carry nothing but primary-key columns. The app itself never
// subscribes to DELETE (src/stores/live.ts).
//
// Signs up throwaway accounts (tf-verify-...@example.com).
import { createClient } from '@supabase/supabase-js'
import { loadTestEnv } from './lib/testEnv.mjs'

const env = loadTestEnv()
const created = []
const TABLES = ['couple_members', 'couples', 'rounds', 'round_partners', 'round_weigh_ins', 'round_penalty_changes']
// Primary-key columns per table: all a DELETE event may ever carry.
const PRIMARY_KEYS = {
  couple_members: ['id'],
  couples: ['id'],
  rounds: ['id'],
  round_partners: ['round_id', 'user_id'],
  round_weigh_ins: ['id'],
  round_penalty_changes: ['id']
}
const SETTLE_MS = 6000

const client = () =>
  createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })

async function signUp(tag) {
  const supabase = client()
  const email = `tf-verify-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`
  const { data, error } = await supabase.auth.signUp({ email, password: 'Verify123!' })
  if (error || !data.user) throw new Error(`signUp ${tag} failed: ${error?.message ?? 'no user'}`)
  created.push(email)
  await supabase.from('profiles').update({ name: tag, starting_weight_kg: 80, goal_weight_kg: 70 }).eq('id', data.user.id)
  return { supabase, userId: data.user.id }
}

async function pair(x, y) {
  const inv = await x.supabase.rpc('create_couple_invite')
  if (inv.error) throw new Error(inv.error.message)
  const j = await y.supabase.rpc('join_couple_by_code', { p_code: inv.data[0].code })
  if (j.error) throw new Error(j.error.message)
  return j.data[0].couple_id
}

// Subscribes to every published table, unfiltered; collects events.
async function listen(u, label) {
  const events = []
  const channel = u.supabase.channel(`verify-${label}-${Math.random().toString(36).slice(2)}`)
  for (const table of TABLES) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
      events.push({ table, type: payload.eventType, row: payload.new ?? {}, old: payload.old ?? {} })
    })
  }
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}: Realtime did not connect`)), 15000)
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer)
        resolve()
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer)
        reject(new Error(`${label}: Realtime ${status}`))
      }
    })
  })
  return { events, channel }
}

const results = []
function check(name, cond, extra) {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  console.log(`Target project: ${env.VITE_SUPABASE_URL}\n`)

  const a = await signUp('a')
  const b = await signUp('b')
  const c = await signUp('c')
  const d = await signUp('d')
  const x = await signUp('x')
  const abCouple = await pair(a, b)
  const cdCouple = await pair(c, d)

  const bl = await listen(b, 'B')
  const cl = await listen(c, 'C')
  const xl = await listen(x, 'X')
  check('All three subscribed', true)

  const p = await a.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'Treat to a meal' })
  if (p.error) throw new Error(p.error.message)
  const roundId = p.data
  await sleep(1500)
  const acc = await b.supabase.rpc('accept_round', { p_round_id: roundId, p_version: 1 })
  if (acc.error) throw new Error(acc.error.message)
  const sw = await a.supabase.rpc('record_start_weight', { p_round_id: roundId, p_weight_kg: 79.6 })
  if (sw.error) throw new Error(sw.error.message)

  // 023/024: A asks for a penalty change, then withdraws it.
  const v = (await a.supabase.from('rounds').select('version').eq('id', roundId).single()).data.version
  const req = await a.supabase.rpc('request_penalty_change', { p_round_id: roundId, p_denda: '30-minute walk', p_version: v })
  if (req.error) throw new Error(req.error.message)
  await sleep(1500)
  const wd = await a.supabase.rpc('withdraw_penalty_change', { p_round_id: roundId })
  if (wd.error) throw new Error(wd.error.message)

  // 024: C proposes, D cancels (a DELETE plus the couple-row stamp).
  const cp = await c.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'x' })
  if (cp.error) throw new Error(cp.error.message)
  await sleep(1500)
  const cc = await d.supabase.rpc('cancel_round_proposal', { p_round_id: cp.data })
  if (cc.error) throw new Error(cc.error.message)
  await sleep(SETTLE_MS)

  const aboutAB = (e) =>
    e.row.couple_id === abCouple || e.row.round_id === roundId || e.row.id === roundId || e.row.user_id === a.userId || e.row.user_id === b.userId

  check('Partner B received the new round', bl.events.some((e) => e.table === 'rounds' && e.row.id === roundId), JSON.stringify(bl.events.map((e) => e.table)))
  check('Partner B received the round becoming active', bl.events.some((e) => e.table === 'rounds' && e.row.id === roundId && e.row.status === 'active'))
  check("Partner B received A's start weight", bl.events.some((e) => e.table === 'round_weigh_ins' && e.row.round_id === roundId))
  check("Partner B received A's penalty change request", bl.events.some((e) => e.table === 'round_penalty_changes' && e.row.round_id === roundId && e.row.status === 'pending'))
  check("Partner B received A's withdrawal", bl.events.some((e) => e.table === 'round_penalty_changes' && e.row.round_id === roundId && e.row.status === 'withdrawn'))
  check('C received the cancel signal on its own couple row', cl.events.some((e) => e.table === 'couples' && e.type === 'UPDATE' && e.row.id === cdCouple))

  // DELETE events are the exception to RLS; ignore them for "about A/B"
  // here and check their contents separately below.
  const visible = (l) => l.events.filter((e) => e.type !== 'DELETE')
  check('Another couple (C) received nothing about A/B', !visible(cl).some(aboutAB), JSON.stringify(visible(cl).filter(aboutAB)))
  check('Partner B received nothing about C/D', !visible(bl).some((e) => e.row.couple_id === cdCouple || e.row.id === cdCouple), JSON.stringify(visible(bl).filter((e) => e.row.couple_id === cdCouple)))
  check('Outsider (X) received nothing about A/B', !visible(xl).some(aboutAB), JSON.stringify(visible(xl).filter(aboutAB)))
  check('Outsider (X) received no INSERT/UPDATE events at all', visible(xl).length === 0, JSON.stringify(visible(xl)))

  const deletes = [bl, cl, xl].flatMap((l) => l.events.filter((e) => e.type === 'DELETE'))
  const leaky = deletes.filter((e) => Object.keys(e.old).some((k) => !PRIMARY_KEYS[e.table].includes(k)))
  console.log(`   (${deletes.length} DELETE event(s) seen across listeners)`)
  check('Any DELETE event carries only primary-key columns', leaky.length === 0, JSON.stringify(leaky))

  for (const l of [bl, cl, xl]) await l.channel.unsubscribe()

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
    setTimeout(() => process.exit(process.exitCode ?? 0), 500)
  })
