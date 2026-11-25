// 023: at most 3 penalty edits per round, shared by both partners.
// Proposal stage (Suggest changes), in-round requests (pending -> agree /
// decline), the check-in window lock, expiry, outsiders, direct writes.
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
const edit = (user, id, period, target, penalty) =>
  as(db, user, 'select update_round_proposal($1, $2, $3, $4)', [id, period, target, penalty])
const request = (user, id, penalty, version) => as(db, user, 'select request_penalty_change($1, $2, $3)', [id, penalty, version])
const respond = (user, id, version, agree) => as(db, user, 'select respond_penalty_change($1, $2, $3)', [id, version, agree])

// ---------------------------------------------------------------------------
// Proposal stage
// ---------------------------------------------------------------------------

const p = await as(db, a, "select propose_round('weekly', 0.5, 'Treat to a meal') id")
const r1 = p.rows[0].id
let r = await roundOf(r1)
check('The first proposal is not an edit (counter 0)', r.penalty_edits_used === 0, r.penalty_edits_used)

let e = await edit(b, r1, 'monthly', 2, 'Treat to a meal')
r = await roundOf(r1)
check('Changing only target/period does not use an edit', !e.error && r.penalty_edits_used === 0 && r.period === 'monthly', e.error ?? r.penalty_edits_used)

e = await edit(a, r1, 'monthly', 2, '30-minute walk')
r = await roundOf(r1)
check('Changing the penalty uses one edit (1/3)', !e.error && r.penalty_edits_used === 1 && r.denda === '30-minute walk', e.error)

e = await edit(a, r1, 'monthly', 2, '  30-minute walk  ')
r = await roundOf(r1)
check('Re-sending the same penalty (whitespace only) does not count', !e.error && r.penalty_edits_used === 1, e.error ?? r.penalty_edits_used)

e = await edit(b, r1, 'monthly', 2, 'Do the dishes for a week')
check('Partner B changes the penalty: shared counter 2/3', !e.error && (await roundOf(r1)).penalty_edits_used === 2, e.error)
e = await edit(a, r1, 'weekly', 1, '15-minute massage')
r = await roundOf(r1)
check('Third edit allowed (3/3)', !e.error && r.penalty_edits_used === 3 && r.denda === '15-minute massage', e.error)

const hist = await changesOf(r1)
check(
  'Proposal-stage history: 3 applied edits, old -> new, who',
  hist.length === 3 &&
    hist.every((h) => h.stage === 'proposal' && h.status === 'applied' && h.resolved_at) &&
    hist[0].old_denda === 'Treat to a meal' && hist[0].new_denda === '30-minute walk' && hist[0].requested_by === a &&
    hist[1].requested_by === b && hist[2].old_denda === 'Do the dishes for a week',
  JSON.stringify(hist.map((h) => [h.edit_number, h.old_denda, h.new_denda, h.status]))
)

e = await edit(b, r1, 'weekly', 1, 'Something else')
check('4th penalty edit is refused', /All 3 penalty edits/.test(e.error ?? ''), e.error)
e = await edit(b, r1, 'monthly', 3, '15-minute massage')
check('With 0 edits left, even target/period changes are refused (Agree or Cancel only)', /agreed to or cancelled/.test(e.error ?? ''), e.error)
r = await roundOf(r1)
check('Refused edits changed nothing', r.penalty_edits_used === 3 && r.period === 'weekly' && Number(r.target_kg) === 1 && r.denda === '15-minute massage')

// Outsiders
const oc = await as(db, c, 'select cancel_round_proposal($1)', [r1])
check('Outsider cannot cancel the proposal', /not found/.test(oc.error ?? ''), oc.error)
const oh = await as(db, c, 'select * from round_penalty_changes')
check("Outsider can't read the couple's penalty history", oh.rows.length === 0)
const bh = await as(db, b, 'select * from round_penalty_changes where round_id = $1', [r1])
check('Partner can read the penalty history', bh.rows.length === 3)

// B (who has to respond) cancels: the proposal is deleted with its history.
const cancel = await as(db, b, 'select cancel_round_proposal($1)', [r1])
check('Responding partner can cancel the proposal', !cancel.error, cancel.error)
check('Cancelled proposal is deleted (round, partners, history)',
  !(await roundOf(r1)) && (await q('select 1 from round_partners where round_id = $1', [r1])).length === 0 && (await changesOf(r1)).length === 0)

// A new proposal is a new round with a fresh counter.
const p2 = await as(db, a, "select propose_round('weekly', 0.5, 'Treat to a meal') id")
const r2 = p2.rows[0]?.id
check('New proposal after cancel: a new round with a fresh counter', r2 && r2 !== r1 && (await roundOf(r2)).penalty_edits_used === 0, p2.error)

// Proposer can cancel their own too; Agree is still possible at 3/3.
const pc = await as(db, c, "select propose_round('weekly', 0.5, 'x') id")
const cRound = pc.rows[0].id
const cOwn = await as(db, c, 'select cancel_round_proposal($1)', [cRound])
check('The proposer can cancel their own proposal', !cOwn.error, cOwn.error)

for (const [who, txt] of [[b, 'one'], [a, 'two'], [b, 'three']]) await edit(who, r2, 'weekly', 0.5, txt)
r = await roundOf(r2)
check('Setup: second proposal at 3/3, proposed by B', r.penalty_edits_used === 3 && r.proposed_by === b)
const accStale = await as(db, a, 'select accept_round($1, $2)', [r2, r.version - 1])
check('Agree still uses the version check', /changed the proposal/.test(accStale.error ?? ''), accStale.error)
const acc = await as(db, a, 'select accept_round($1, $2)', [r2, r.version])
check('With 0 edits left, the partner can still Agree', !acc.error && (await roundOf(r2)).status === 'active', acc.error)

const cancelActive = await as(db, a, 'select cancel_round_proposal($1)', [r2])
check('A running round cannot be cancelled', /not started yet/.test(cancelActive.error ?? ''), cancelActive.error)
const reqAt3 = await request(a, r2, 'anything', (await roundOf(r2)).version)
check('A round that started with 3/3 used is locked for the whole round', /All 3 penalty edits/.test(reqAt3.error ?? ''), reqAt3.error)

// ---------------------------------------------------------------------------
// During the round
// ---------------------------------------------------------------------------

const p3 = await as(db, c, "select propose_round('weekly', 0.5, 'Treat to a meal') id")
const r3 = p3.rows[0].id
const reqProposed = await request(d, r3, '30-minute walk', 1)
check('request_penalty_change is refused before the round starts (use Suggest changes)', /Suggest changes/.test(reqProposed.error ?? ''), reqProposed.error)
await as(db, d, 'select accept_round($1, 1)', [r3])
r = await roundOf(r3)
check('Setup: C/D round is active with 0 edits used', r.status === 'active' && r.penalty_edits_used === 0)

const out = await request(a, r3, 'hacked', r.version)
check('Outsider cannot request a change', /not found/.test(out.error ?? ''), out.error)

const stale = await request(c, r3, '30-minute walk', r.version - 1)
check('Request with a stale version is refused', /review it again/.test(stale.error ?? ''), stale.error)
const same = await request(c, r3, ' Treat to a meal ', r.version)
check('Requesting the current penalty is refused', /already the penalty/.test(same.error ?? ''), same.error)
const blank = await request(c, r3, '   ', r.version)
check('Blank penalty is refused', /Write a penalty/.test(blank.error ?? ''), blank.error)

let v = r.version
const req1 = await request(c, r3, '30-minute walk', v)
r = await roundOf(r3)
check('C requests a change: pending, uses an edit (1/3), penalty unchanged', !req1.error && r.penalty_edits_used === 1 && r.denda === 'Treat to a meal' && r.version === v + 1, req1.error)
let pend = (await changesOf(r3)).find((h) => h.status === 'pending')
check('Pending change recorded (old -> new, who)', pend && pend.old_denda === 'Treat to a meal' && pend.new_denda === '30-minute walk' && pend.requested_by === c && pend.stage === 'round')

const second = await request(d, r3, 'Do the dishes for a week', r.version)
check('Only one pending change at a time', /already waiting/.test(second.error ?? ''), second.error)
check('Refused second request did not use an edit', (await roundOf(r3)).penalty_edits_used === 1)

const selfAgree = await respond(c, r3, r.version, true)
check('Requester cannot agree to their own change', /partner needs to answer/.test(selfAgree.error ?? ''), selfAgree.error)
const outAgree = await respond(a, r3, r.version, true)
check('Outsider cannot agree', /not found/.test(outAgree.error ?? ''), outAgree.error)
const staleAgree = await respond(d, r3, r.version - 1, true)
check('Agreeing to a version you did not see is refused', /review it again/.test(staleAgree.error ?? ''), staleAgree.error)

const agree = await respond(d, r3, r.version, true)
r = await roundOf(r3)
pend = (await changesOf(r3))[0]
check('D agrees: the new penalty is in force', !agree.error && r.denda === '30-minute walk', agree.error)
check('Agreed change recorded with who answered and when', pend.status === 'agreed' && pend.responded_by === d && pend.resolved_at)

const req2 = await request(d, r3, 'Do the dishes for a week', r.version)
const decl = await respond(c, r3, (await roundOf(r3)).version, false)
r = await roundOf(r3)
check('D requests, C declines: penalty unchanged, edit still used (2/3)',
  !req2.error && !decl.error && r.denda === '30-minute walk' && r.penalty_edits_used === 2, req2.error ?? decl.error)
check('Declined change recorded', (await changesOf(r3))[1].status === 'declined')
const noPending = await respond(d, r3, r.version, true)
check('Answering when nothing is pending is refused', /no penalty change waiting/.test(noPending.error ?? ''), noPending.error)

const req3 = await request(c, r3, '15-minute massage', r.version)
check('Third request allowed (3/3)', !req3.error && (await roundOf(r3)).penalty_edits_used === 3, req3.error)
await respond(d, r3, (await roundOf(r3)).version, false)
const req4 = await request(c, r3, 'Fourth try', (await roundOf(r3)).version)
check('4th edit in a round is refused', /All 3 penalty edits/.test(req4.error ?? ''), req4.error)
check('Counter never goes past 3', (await roundOf(r3)).penalty_edits_used === 3 && (await changesOf(r3)).length === 3)

// Direct writes are blocked (no insert/update/delete policies).
const di = await as(db, c, "insert into round_penalty_changes (round_id, couple_id, edit_number, stage, requested_by, old_denda, new_denda, status) values ($1, (select couple_id from rounds where id = $1), 1, 'round', $2, 'a', 'b', 'pending') returning id", [r3, c])
check('Direct insert into round_penalty_changes is blocked', !!di.error)
const du = await as(db, c, 'update rounds set penalty_edits_used = 0 where id = $1 returning id', [r3])
check('Resetting the counter directly is blocked', du.rows.length === 0 && (await roundOf(r3)).penalty_edits_used === 3)
const dd = await as(db, d, 'delete from round_penalty_changes where round_id = $1 returning id', [r3])
check('Deleting history directly is blocked', dd.rows.length === 0)
const ex = await as(db, c, 'select expire_penalty_changes(null)')
check('expire_penalty_changes is not client-callable', !!ex.error)
const an = await as(db, null, "select request_penalty_change($1, 'x', 1)", [r3])
check('Anon cannot request a change', !!an.error)

// Table-level backstops, even for the database owner.
let backstop = null
try {
  await q('update rounds set penalty_edits_used = 4 where id = $1', [r3])
} catch (err) {
  backstop = err.message
}
check('Table constraint: the counter can never exceed 3', !!backstop, 'update succeeded')

// ---------------------------------------------------------------------------
// Check-in window lock
// ---------------------------------------------------------------------------

const [e1, f1] = await Promise.all(['e', 'f'].map((n) => createUser(db, `${n}@x.com`)))
await pair(e1, f1)
const p4 = await as(db, e1, "select propose_round('weekly', 0.5, 'Treat to a meal') id")
const r4 = p4.rows[0].id
await as(db, f1, 'select accept_round($1, 1)', [r4])
r = await roundOf(r4)
const pendReq = await request(e1, r4, '30-minute walk', r.version)
check('Setup: pending change before the window opens', !pendReq.error, pendReq.error)

// Fast-forward: the check-in window opens.
await q("update rounds set checkin_opens_at = now() - interval '1 minute' where id = $1", [r4])
r = await roundOf(r4)

const lateAgree = await respond(f1, r4, r.version, true)
check('Window open: the pending change can no longer be agreed to', /expired/.test(lateAgree.error ?? ''), lateAgree.error)
check('Window open: the current penalty stays', (await roundOf(r4)).denda === 'Treat to a meal')
const lateReq = await request(f1, r4, 'Something new', r.version)
check('Window open: new requests are refused', /check-in window is open/.test(lateReq.error ?? ''), lateReq.error)

const evalRes = await as(db, e1, 'select evaluate_my_rounds() n')
const afterEval = (await changesOf(r4))[0]
check('evaluate_my_rounds marks the pending change expired', !evalRes.error && afterEval.status === 'expired' && afterEval.resolved_at && !afterEval.responded_by, evalRes.error ?? afterEval.status)
check('Expiring did not touch the other couples', (await changesOf(r3)).every((h) => h.status !== 'expired'))
check('Expiry keeps the used edit (1/3)', (await roundOf(r4)).penalty_edits_used === 1)

// Cron path: evaluate_due_rounds expires everyone's leftovers too.
const [g1, h1] = await Promise.all(['g', 'h'].map((n) => createUser(db, `${n}@x.com`)))
await pair(g1, h1)
const p5 = await as(db, g1, "select propose_round('weekly', 0.5, 'Treat to a meal') id")
const r5 = p5.rows[0].id
await as(db, h1, 'select accept_round($1, 1)', [r5])
await request(h1, r5, '30-minute walk', (await roundOf(r5)).version)
await q("update rounds set checkin_opens_at = now() - interval '1 minute' where id = $1", [r5])
await q('select evaluate_due_rounds()')
check('evaluate_due_rounds (cron) expires leftovers too', (await changesOf(r5))[0].status === 'expired')

// Re-running the migration is harmless.
try {
  await rerun(db, '023_penalty_edit_limit.sql')
  const pubs = (await q("select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'round_penalty_changes'"))[0].n
  check('023 can be re-run (data kept, published once)', pubs === 1 && (await roundOf(r3)).penalty_edits_used === 3)
} catch (err) {
  check('023 can be re-run (data kept, published once)', false, err.message)
}

done()
