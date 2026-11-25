// 024: withdrawing your own pending penalty change (no refund), and the
// cancel signal on couples.rounds_changed_at.
import { createDb, createUser, as, rerun, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const db = await createDb()
const q = (sql, p) => db.query(sql, p).then((r) => r.rows)

const [a, b, c, d] = await Promise.all(['a', 'b', 'c', 'd'].map((n) => createUser(db, `${n}@x.com`)))
async function pair(x, y) {
  const inv = await as(db, x, 'select * from create_couple_invite()')
  const j = await as(db, y, 'select * from join_couple_by_code($1)', [inv.rows[0].code])
  if (j.error) throw new Error(j.error)
}
await pair(a, b)
await pair(c, d)

const roundOf = async (id) => (await q('select * from rounds where id = $1', [id]))[0]
const changesOf = (id) => q('select * from round_penalty_changes where round_id = $1 order by edit_number', [id])
const withdraw = (user, id) => as(db, user, 'select withdraw_penalty_change($1)', [id])
const request = (user, id, penalty) =>
  roundOf(id).then((r) => as(db, user, 'select request_penalty_change($1, $2, $3)', [id, penalty, r.version]))

const p = await as(db, a, "select propose_round('weekly', 0.5, 'Treat to a meal') id")
const r1 = p.rows[0].id
await as(db, b, 'select accept_round($1, 1)', [r1])

const none = await withdraw(a, r1)
check('Nothing pending: withdraw is refused', /no penalty change waiting/.test(none.error ?? ''), none.error)

await request(a, r1, '30-minute walk')
const vBefore = (await roundOf(r1)).version

const byPartner = await withdraw(b, r1)
check('The other partner cannot withdraw it', /Only the partner who asked/.test(byPartner.error ?? ''), byPartner.error)
const byOutsider = await withdraw(c, r1)
check('An outsider cannot withdraw it', /not found/.test(byOutsider.error ?? ''), byOutsider.error)
const anon = await as(db, null, 'select withdraw_penalty_change($1)', [r1])
check('Anon cannot withdraw', !!anon.error)

const w = await withdraw(a, r1)
let r = await roundOf(r1)
let h = (await changesOf(r1))[0]
check('Requester withdraws their pending change', !w.error, w.error)
check('Recorded as withdrawn, with when; nobody answered it', h.status === 'withdrawn' && h.resolved_at && !h.responded_by)
check('Withdrawing does NOT refund the edit (still 1/3)', r.penalty_edits_used === 1, r.penalty_edits_used)
check('Penalty unchanged', r.denda === 'Treat to a meal')
check('Round version bumped', r.version === vBefore + 1)

const lateAgree = await as(db, b, 'select respond_penalty_change($1, $2, true)', [r1, vBefore])
check("Partner's Agree on the withdrawn change is refused", /no penalty change waiting/.test(lateAgree.error ?? ''), lateAgree.error)
check('...and the penalty stays', (await roundOf(r1)).denda === 'Treat to a meal')

const again = await withdraw(a, r1)
check('Withdrawing twice is refused', /no penalty change waiting/.test(again.error ?? ''), again.error)

// A new request is allowed afterwards (one pending at a time, edits left).
const req2 = await request(b, r1, 'Do the dishes for a week')
check('A new request can follow a withdrawal (2/3)', !req2.error && (await roundOf(r1)).penalty_edits_used === 2, req2.error)
await withdraw(b, r1)
await request(a, r1, '15-minute massage')
await withdraw(a, r1)
r = await roundOf(r1)
const fourth = await request(b, r1, 'Fourth')
check('Withdrawn edits still count toward the limit: 4th refused', r.penalty_edits_used === 3 && /All 3 penalty edits/.test(fourth.error ?? ''), fourth.error)
h = await changesOf(r1)
check('History keeps all three withdrawn requests', h.length === 3 && h.every((x) => x.status === 'withdrawn'))

// Window lock: after check-in opens, withdraw is refused too.
const pc = await as(db, c, "select propose_round('weekly', 0.5, 'Treat to a meal') id")
const r2 = pc.rows[0].id
await as(db, d, 'select accept_round($1, 1)', [r2])
await request(c, r2, '30-minute walk')
await q("update rounds set checkin_opens_at = now() - interval '1 minute' where id = $1", [r2])
const lateW = await withdraw(c, r2)
check('Window open: withdraw is refused (it has expired)', /expired/.test(lateW.error ?? ''), lateW.error)
await as(db, c, 'select evaluate_my_rounds()')
check('...and it is later marked expired, not withdrawn', (await changesOf(r2))[0].status === 'expired')

// Direct writes still blocked.
const direct = await as(db, a, "update round_penalty_changes set status = 'pending' where round_id = $1 returning id", [r1])
check('Direct update of the history is blocked', direct.rows.length === 0)

// ---------------------------------------------------------------------------
// Cancel signal (couples.rounds_changed_at)
// ---------------------------------------------------------------------------

const [e, f] = await Promise.all(['e', 'f'].map((n) => createUser(db, `${n}@x.com`)))
await pair(e, f)
const coupleEF = (await q('select couple_id from couple_members where user_id = $1', [e]))[0].couple_id
const coupleCD = (await q('select couple_id from couple_members where user_id = $1', [c]))[0].couple_id
const before = (await q('select rounds_changed_at from couples where id = $1', [coupleEF]))[0].rounds_changed_at
const pe = await as(db, e, "select propose_round('weekly', 0.5, 'x') id")
const cancel = await as(db, f, 'select cancel_round_proposal($1)', [pe.rows[0].id])
const after = (await as(db, f, 'select rounds_changed_at from couples where id = $1', [coupleEF])).rows[0]?.rounds_changed_at
check('Cancelling stamps the couple row (the UPDATE the partner hears)', !cancel.error && before === null && after, cancel.error)
check('Proposal is still deleted', !(await roundOf(pe.rows[0].id)))
check("Other couples' rows are not touched", (await q('select rounds_changed_at from couples where id = $1', [coupleCD]))[0].rounds_changed_at === null)
const outsiderReads = await as(db, c, 'select * from couples where id = $1', [coupleEF])
check("Outsiders can't read the couple row (so they never get its UPDATE)", outsiderReads.rows.length === 0)
const directStamp = await as(db, e, 'update couples set rounds_changed_at = now() where id = $1 returning id', [coupleEF])
check('Couples can still not be updated directly', directStamp.rows.length === 0)

try {
  await rerun(db, '024_withdraw_penalty_change.sql')
  const pubs = (await q("select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'couples'"))[0].n
  check('024 can be re-run (published once, data kept)', pubs === 1 && (await changesOf(r1)).length === 3)
} catch (err) {
  check('024 can be re-run (published once, data kept)', false, err.message)
}

done()
