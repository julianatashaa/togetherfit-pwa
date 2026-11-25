// End-to-end check of the invite -> join flow against the REAL Supabase
// project in frontend/.env, using the same RPC calls the Pairing page makes.
//
//   cd frontend && node scripts/verify-pairing.mjs
//
// It signs up throwaway accounts (tf-verify-...@example.com). They can't be
// removed with the anon key -- delete them under Authentication -> Users if
// you want a tidy user list.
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
const PASSWORD = 'Verify123!'
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/

function client() {
  return createClient(url, key, { auth: { persistSession: false } })
}

function randomEmail(tag) {
  return `tf-verify-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`
}

const created = []

async function signUp(tag) {
  const supabase = client()
  const email = randomEmail(tag)
  const { data, error } = await supabase.auth.signUp({ email, password: PASSWORD })
  if (error || !data.user) {
    throw new Error(`signUp ${tag} failed: ${error?.message ?? 'no user returned'}`)
  }
  created.push(email)
  return { supabase, userId: data.user.id, email }
}

const results = []
function check(name, cond, extra) {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
}

async function main() {
  console.log(`Target project: ${url}\n`)

  const a = await signUp('a')
  check('A signed up', !!a.userId)

  const inv1 = await a.supabase.rpc('create_couple_invite')
  const code1 = inv1.data?.[0]?.code
  check('A can create an invite', !inv1.error && !!code1, inv1.error?.message)
  check('Invite code is short and unambiguous (8 chars)', CODE_RE.test(code1 ?? ''), code1)

  const inv2 = await a.supabase.rpc('create_couple_invite')
  const code2 = inv2.data?.[0]?.code
  check('A can regenerate the invite', !inv2.error && !!code2 && code2 !== code1, inv2.error?.message)

  const pending = await a.supabase.from('couple_invites').select('code').is('used_by', null).gt('expires_at', new Date().toISOString())
  check('A sees exactly one open invite (the new one)', pending.data?.length === 1 && pending.data[0].code === code2, JSON.stringify(pending.data))

  const own = await a.supabase.rpc('join_couple_by_code', { p_code: code2 })
  check('A is rejected joining their own invite', !!own.error, own.error?.message)

  // B also tapped "Create invite" before receiving A's code.
  const b = await signUp('b')
  const binv = await b.supabase.rpc('create_couple_invite')
  check('B can create their own invite first', !binv.error, binv.error?.message)

  const typed = `${code2.slice(0, 4).toLowerCase()}-${code2.slice(4).toLowerCase()}`
  const join = await b.supabase.rpc('join_couple_by_code', { p_code: typed })
  const coupleId = join.data?.[0]?.couple_id
  check('B joins A with the code typed as "abcd-efgh"', !join.error && !!coupleId, join.error?.message)

  const members = await a.supabase.from('couple_members').select('user_id').eq('couple_id', coupleId)
  check('Couple has exactly 2 members', members.data?.length === 2, members.error?.message ?? JSON.stringify(members.data))

  const bMembers = await b.supabase.from('couple_members').select('couple_id')
  check("B's only membership is A's couple", bMembers.data?.length === 2 && bMembers.data.every((m) => m.couple_id === coupleId), JSON.stringify(bMembers.data))

  const challenge = await a.supabase.from('challenges').select('id').eq('couple_id', coupleId).eq('status', 'active').maybeSingle()
  check('Active challenge auto-created', !challenge.error && !!challenge.data?.id, challenge.error?.message)

  const parts = await b.supabase.from('challenge_participants').select('user_id').eq('challenge_id', challenge.data?.id)
  check('Both are challenge participants', parts.data?.length === 2, parts.error?.message)

  const c = await signUp('c')
  const reuse = await c.supabase.rpc('join_couple_by_code', { p_code: code2 })
  check('C cannot reuse a used code', !!reuse.error, reuse.error?.message)
  const old = await c.supabase.rpc('join_couple_by_code', { p_code: code1 })
  check('C cannot use the superseded first code', !!old.error, old.error?.message)
  const bnew = await b.supabase.rpc('create_couple_invite')
  check('Paired B cannot create a new invite', !!bnew.error, bnew.error?.message)
  const cview = await c.supabase.from('couple_invites').select('code')
  check("C cannot list other people's invites", !cview.error && cview.data?.length === 0, cview.error?.message ?? JSON.stringify(cview.data))
  const direct = await c.supabase.rpc('generate_invite_code')
  check('generate_invite_code is not callable by clients', !!direct.error, 'it returned ' + JSON.stringify(direct.data))

  const anon = client()
  const anonJoin = await anon.rpc('join_couple_by_code', { p_code: code2 })
  check('Logged-out caller is rejected', !!anonJoin.error, anonJoin.error?.message)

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
