// End-to-end check of round check-ins (migration 016) against the REAL
// Supabase project in frontend/.env.
//
//   cd frontend && node scripts/verify-checkins.mjs
//
// Covers what can be checked without waiting for a round to end: local-time
// round boundaries, start weights, the closed check-in window, permissions.
// The time-dependent paths (window open, round end/evaluation, 7-day
// fallback) can't be fast-forwarded with the anon key; they are covered by
// the local database tests instead.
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

const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY
const created = []
const TZ = 'Asia/Kuala_Lumpur'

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

// "YYYY-MM-DD HH:MM:SS" of an instant in Malaysia time
function local(iso) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date(iso)).map((p) => [p.type, p.value])
  )
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const results = []
function check(name, cond, extra) {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
}

async function main() {
  console.log(`Target project: ${url}\n`)

  const probe = await client().from('round_weigh_ins').select('id').limit(1)
  if (probe.error) {
    throw new Error(`round_weigh_ins isn't visible on this project (${probe.error.message}). Has migration 016 been run here?`)
  }

  const a = await signUp('a')
  const b = await signUp('b')
  const c = await signUp('c')
  await pair(a, b)

  const couple = await a.supabase.from('couples').select('timezone').maybeSingle()
  check('Couple time zone defaults to Asia/Kuala_Lumpur', couple.data?.timezone === TZ, JSON.stringify(couple.data ?? couple.error))

  const p = await a.supabase.rpc('propose_round', { p_period: 'weekly', p_target_kg: 0.5, p_denda: 'Belanja makan' })
  const roundId = p.data
  const acc = await b.supabase.rpc('accept_round', { p_round_id: roundId, p_version: 1 })
  check('Round proposed and accepted', !p.error && !acc.error, p.error?.message ?? acc.error?.message)

  const r = await a.supabase.from('rounds').select('starts_at, ends_at, checkin_opens_at, status').eq('id', roundId).single()
  const startDay = local(r.data.starts_at).slice(0, 10)
  const expectedEndDay = addDays(startDay, 7)
  check('Weekly round ends 23:59:59 MYT, 7 days after the start day', local(r.data.ends_at) === `${expectedEndDay} 23:59:59`, `${local(r.data.starts_at)} -> ${local(r.data.ends_at)}`)
  check('Check-in opens 00:00 MYT on the last day', local(r.data.checkin_opens_at) === `${expectedEndDay} 00:00:00`, local(r.data.checkin_opens_at))

  const none = await a.supabase.from('round_weigh_ins').select('id').eq('round_id', roundId)
  check('No start weight auto-reused for brand-new accounts', !none.error && none.data.length === 0, JSON.stringify(none.data ?? none.error))

  const s1 = await a.supabase.rpc('record_start_weight', { p_round_id: roundId, p_weight_kg: 80 })
  check('A records start weight', !s1.error, s1.error?.message)
  const s2 = await a.supabase.rpc('record_start_weight', { p_round_id: roundId, p_weight_kg: 80.3 })
  check('A corrects start weight within 24h', !s2.error, s2.error?.message)
  const bad = await a.supabase.rpc('record_start_weight', { p_round_id: roundId, p_weight_kg: 5 })
  check('Unrealistic weight rejected', /realistic/.test(bad.error?.message ?? ''), bad.error?.message)

  const seen = await b.supabase.from('round_weigh_ins').select('user_id, kind, weight_kg, source').eq('round_id', roundId)
  check("B sees A's start weight (80.3, entered)", seen.data?.length === 1 && Number(seen.data[0].weight_kg) === 80.3 && seen.data[0].source === 'entered', JSON.stringify(seen.data))
  const cSees = await c.supabase.from('round_weigh_ins').select('id').eq('round_id', roundId)
  check("Outsider can't read our weigh-ins", !cSees.error && cSees.data.length === 0)
  const cRec = await c.supabase.rpc('record_start_weight', { p_round_id: roundId, p_weight_kg: 70 })
  check('Outsider cannot record a start weight', /Round not found/.test(cRec.error?.message ?? ''), cRec.error?.message)

  const early = await a.supabase.rpc('submit_end_checkin', { p_round_id: roundId, p_weight_kg: 79.5 })
  check('End check-in rejected before the window opens', /not opened/.test(early.error?.message ?? ''), early.error?.message)

  const latest = await a.supabase.rpc('my_latest_weigh_in')
  check('my_latest_weigh_in returns the recorded start weight', Number(latest.data?.[0]?.weight_kg) === 80.3, JSON.stringify(latest.data ?? latest.error))

  const ev = await a.supabase.rpc('evaluate_my_rounds')
  check('evaluate_my_rounds runs and leaves the running round alone', !ev.error && ev.data === 0, ev.error?.message ?? ev.data)
  const still = await b.supabase.from('rounds').select('status').eq('id', roundId).single()
  check('Round still active', still.data?.status === 'active')

  const cron = await a.supabase.rpc('evaluate_due_rounds')
  check('App users cannot call evaluate_due_rounds (cron only)', /permission denied/.test(cron.error?.message ?? ''), cron.error?.message)

  const direct = await a.supabase.from('round_weigh_ins').insert({ round_id: roundId, user_id: a.userId, kind: 'end', weight_kg: 50 })
  check('Direct insert into round_weigh_ins is blocked', !!direct.error, 'insert succeeded!')

  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length) {
    console.log('FAILED:', failed.map((f) => f.name).join('; '))
    process.exitCode = 1
  }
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
