// 021: English messages, and the Realtime publication.
//
// Realtime itself can't run here, but its privacy rests on one thing this
// CAN check: Supabase Realtime only delivers a change to a subscriber who
// could SELECT that row under RLS. So: exactly the intended tables are
// published, and for each of them an outsider can read zero rows of another
// couple while the partners can. (The live end-to-end check is
// frontend/scripts/verify-realtime.mjs, for the test project.)
import { createDb, createUser, as, rerun, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const db = await createDb()
const q = (sql, p) => db.query(sql, p).then((r) => r.rows)

// round_penalty_changes was added by 023, couples by 024 (cancel signal).
const PUBLISHED = ['couple_members', 'couples', 'round_partners', 'round_penalty_changes', 'round_weigh_ins', 'rounds']
const pub = (await q("select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename")).map((r) => r.tablename)
check('Exactly the six app tables are published for Realtime', JSON.stringify(pub) === JSON.stringify(PUBLISHED), JSON.stringify(pub))

try {
  await rerun(db, '021_english_messages_and_realtime.sql')
  const again = (await q("select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime'"))[0].n
  check('021 can be re-run (no duplicate publication entries)', again === PUBLISHED.length, again)
} catch (e) {
  check('021 can be re-run (no duplicate publication entries)', false, e.message)
}

// Two couples with a running round each, weigh-ins, plus an outsider.
const mk = (n) => createUser(db, `${n}@x.com`, { name: n, start: 80, goal: 70 })
const [a, b, c, d, x] = await Promise.all(['a', 'b', 'c', 'd', 'x'].map(mk))
for (const [u1, u2] of [[a, b], [c, d]]) {
  const inv = await as(db, u1, 'select * from create_couple_invite()')
  await as(db, u2, 'select * from join_couple_by_code($1)', [inv.rows[0].code])
  const p = await as(db, u1, "select propose_round('weekly', 0.5, 'Treat to a meal') id")
  await as(db, u2, 'select accept_round($1, 1)', [p.rows[0].id])
  await as(db, u1, 'select record_start_weight($1, 80)', [p.rows[0].id])
  // A pending penalty change (023), so that table has rows to protect too.
  await as(db, u2, "select request_penalty_change($1, '30-minute walk', 1)", [p.rows[0].id])
}

const abRound = (await q('select r.id from rounds r join couple_members cm on cm.couple_id = r.couple_id where cm.user_id = $1', [a]))[0].id

for (const table of PUBLISHED) {
  const total = (await q(`select count(*)::int n from ${table}`))[0].n
  const xs = await as(db, x, `select * from ${table}`)
  const xOwn = table === 'couple_members' ? xs.rows.filter((r) => r.user_id === x).length : 0
  check(`${table}: outsider can read none of the couples' rows`, xs.rows.length - xOwn === 0, `${xs.rows.length} rows`)
  const cs = await as(db, c, `select * from ${table}`)
  const cAll = (await q(`select * from ${table}`)).length
  check(`${table}: couple C/D can't read couple A/B's rows`, cs.rows.length < cAll, `${cs.rows.length} of ${total}`)
}

const cSeesAB = await as(db, c, 'select * from rounds where id = $1', [abRound])
check("Couple C/D can't read A/B's round by id either", cSeesAB.rows.length === 0)
const bSeesAB = await as(db, b, 'select * from round_weigh_ins where round_id = $1', [abRound])
check("Partner B can read A's weigh-in (so B gets the live update)", bSeesAB.rows.length === 1)

// English messages
const blank = await as(db, a, "select validate_round_settings('weekly', 0.5, '  ')")
check('validate_round_settings is still internal-only', !!blank.error)
const fresh = await createUser(db, 'e@x.com')
const f2 = await createUser(db, 'f@x.com')
const inv = await as(db, fresh, 'select * from create_couple_invite()')
await as(db, f2, 'select * from join_couple_by_code($1)', [inv.rows[0].code])
const m1 = await as(db, fresh, "select propose_round('weekly', 0.5, '  ')")
check('Blank penalty message is English', m1.error === 'Write a penalty for the round', m1.error)
const m2 = await as(db, fresh, "select propose_round('weekly', 0.5, $1)", ['x'.repeat(201)])
check('Long penalty message is English', m2.error === 'Keep the penalty under 200 characters', m2.error)
const m3 = await as(db, a, 'select set_denda_done($1, true)', [abRound])
check('No-penalty message is English', m3.error === 'There is no penalty to do for this round', m3.error)

const malay = (await q(`
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosrc ~* 'raise exception ''[^'']*(denda|setuju|kena)'
`)).map((r) => r.proname)
check('No function raises a message containing Malay words', malay.length === 0, malay.join(', '))

done()
