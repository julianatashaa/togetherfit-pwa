import { createDb, createUser, as, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const db = await createDb()

const a = await createUser(db, 'a@x.com')
const b = await createUser(db, 'b@x.com')
const c = await createUser(db, 'c@x.com') // outsider, later in own couple with d
const d = await createUser(db, 'd@x.com')
const solo = await createUser(db, 'solo@x.com')

async function pair(x, y) {
  const inv = await as(db, x, 'select * from create_couple_invite()')
  const j = await as(db, y, 'select * from join_couple_by_code($1)', [inv.rows[0].code])
  if (j.error) throw new Error(j.error)
}
await pair(a, b)
await pair(c, d)

// Unpaired user cannot propose
await as(db, solo, 'select * from create_couple_invite()')
const sp = await as(db, solo, "select propose_round('weekly', 0.5, 'belanja makan')")
check('Solo (unpaired) user cannot propose', /paired/.test(sp.error ?? ''), sp.error)

// Validation
for (const [args, re, label] of [
  [["daily", 0.5, 'x'], /weekly or monthly/, 'bad period'],
  [['weekly', 0, 'x'], /more than 0/, 'zero target'],
  [['weekly', 25, 'x'], /at most 20/, 'huge target'],
  [['weekly', 0.5, '   '], /Write a penalty/, 'blank penalty'],
  [['weekly', 0.5, 'x'.repeat(201)], /penalty under 200/, 'long penalty']
]) {
  const r = await as(db, a, 'select propose_round($1, $2, $3)', args)
  check(`Validation: ${label}`, re.test(r.error ?? ''), r.error)
}

// Direct writes are blocked by RLS (no insert/update policy)
const directIns = await as(db, a, "insert into rounds (couple_id, challenge_id, period, target_kg, denda, proposed_by) select couple_id, (select id from challenges limit 1), 'weekly', 1, 'x', $1 from couple_members where user_id = $1", [a])
check('Direct insert into rounds is blocked', !!directIns.error, 'inserted!')

// Propose
const p = await as(db, a, "select propose_round('weekly', 0.5, '  belanja makan  ') id")
const roundId = p.rows[0]?.id
check('A can propose a round', !p.error && roundId, p.error)

const seenA = await as(db, a, 'select * from rounds')
check('A sees the proposal', seenA.rows.length === 1 && seenA.rows[0].status === 'proposed')
check('Denda is trimmed', seenA.rows[0]?.denda === 'belanja makan', seenA.rows[0]?.denda)
const seenB = await as(db, b, 'select * from rounds')
check('B (partner) sees the proposal', seenB.rows.length === 1)
const seenC = await as(db, c, 'select * from rounds')
check('C (other couple) sees nothing', seenC.rows.length === 0)
const seenCp = await as(db, c, 'select * from round_partners')
check("C cannot see A/B's round_partners", seenCp.rows.length === 0)
const partners = await as(db, b, 'select user_id, agreed_at from round_partners where round_id = $1', [roundId])
check('Two partner rows; only proposer has agreed', partners.rows.length === 2 && partners.rows.filter((r) => r.agreed_at).length === 1 && partners.rows.find((r) => r.agreed_at).user_id === a)

// Direct update blocked (e.g. B trying to activate it)
const directUpd = await as(db, b, "update rounds set status = 'active' where id = $1 returning id", [roundId])
check('Direct update of rounds is blocked', directUpd.rows.length === 0)
const directUpd2 = await as(db, b, 'update round_partners set agreed_at = now() where round_id = $1 returning user_id', [roundId])
check('Direct update of round_partners is blocked', directUpd2.rows.length === 0)

// Second open round not allowed
const p2 = await as(db, b, "select propose_round('monthly', 2, 'x')")
check('Cannot propose while one is open', /already a round/.test(p2.error ?? ''), p2.error)

// Proposer cannot accept own
const selfAcc = await as(db, a, 'select accept_round($1, 1)', [roundId])
check('Proposer cannot accept own proposal', /partner needs to agree/.test(selfAcc.error ?? ''), selfAcc.error)

// Outsider cannot accept/edit
const cAcc = await as(db, c, 'select accept_round($1, 1)', [roundId])
check('Outsider cannot accept', /not found/.test(cAcc.error ?? ''), cAcc.error)
const cEd = await as(db, c, "select update_round_proposal($1, 'weekly', 5, 'hacked')", [roundId])
check('Outsider cannot edit', /not found/.test(cEd.error ?? ''), cEd.error)

// B suggests changes -> B becomes proposer, A's agreement cleared, version bumps
const ed = await as(db, b, "select update_round_proposal($1, 'monthly', 2, '30 min walk')", [roundId])
check('B can suggest changes', !ed.error, ed.error)
const afterEd = (await as(db, a, 'select * from rounds where id = $1', [roundId])).rows[0]
check('Edit applied, B now proposer, version 2', afterEd.period === 'monthly' && Number(afterEd.target_kg) === 2 && afterEd.proposed_by === b && afterEd.version === 2)
const pAfterEd = (await as(db, a, 'select user_id, agreed_at from round_partners where round_id = $1', [roundId])).rows
check('Only B agreed after edit', pAfterEd.find((r) => r.user_id === b).agreed_at && !pAfterEd.find((r) => r.user_id === a).agreed_at)

// B can no longer accept (B is proposer now); A accepting stale version fails
const bAcc = await as(db, b, 'select accept_round($1, 2)', [roundId])
check('B (new proposer) cannot accept', /partner needs to agree/.test(bAcc.error ?? ''), bAcc.error)
const stale = await as(db, a, 'select accept_round($1, 1)', [roundId])
check('A accepting a stale version is rejected', /changed the proposal/.test(stale.error ?? ''), stale.error)
const stillProposed = (await as(db, a, 'select status from rounds where id = $1', [roundId])).rows[0]
check('Round still proposed after stale accept', stillProposed.status === 'proposed')

// A accepts current version -> active, monthly duration
const acc = await as(db, a, 'select accept_round($1, 2)', [roundId])
check('A accepts current version', !acc.error, acc.error)
// Exact local-time boundaries are covered in test-checkins; here: the
// round started, and ends on the same date next month (couple time zone).
const active = (await db.query(`select status, starts_at,
    ((ends_at at time zone 'Asia/Kuala_Lumpur')::date = ((starts_at at time zone 'Asia/Kuala_Lumpur')::date + interval '1 month')::date) as monthly_ok
  from rounds where id = $1`, [roundId])).rows[0]
check('Round is active and ends on the same date next month', active.status === 'active' && active.starts_at && active.monthly_ok)

// After active: no edits, no re-accept, no new proposals
const edActive = await as(db, a, "select update_round_proposal($1, 'weekly', 1, 'x')", [roundId])
check('Active round cannot be edited', /already started/.test(edActive.error ?? ''), edActive.error)
const reAcc = await as(db, a, 'select accept_round($1, 2)', [roundId])
check('Active round cannot be re-accepted', /no longer waiting/.test(reAcc.error ?? ''), reAcc.error)
const pActive = await as(db, a, "select propose_round('weekly', 0.5, 'x')")
check('Cannot propose while a round is active', /already a round/.test(pActive.error ?? ''), pActive.error)

// Weekly duration for the other couple
const cp = await as(db, c, "select propose_round('weekly', 0.5, 'x') id")
await as(db, d, 'select accept_round($1, 1)', [cp.rows[0].id])
const wk = (await db.query(`select status,
    ((ends_at at time zone 'Asia/Kuala_Lumpur')::date = (starts_at at time zone 'Asia/Kuala_Lumpur')::date + 7) ok
  from rounds where id = $1`, [cp.rows[0].id])).rows[0]
check('Weekly round ends 7 days after the start day', wk.status === 'active' && wk.ok)

// Helpers not callable; anon blocked
const h1 = await as(db, a, 'select require_full_couple()')
check('require_full_couple not client-callable', !!h1.error)
const h2 = await as(db, a, "select validate_round_settings('weekly', 1, 'x')")
check('validate_round_settings not client-callable', !!h2.error)
const an = await as(db, null, "select propose_round('weekly', 1, 'x')")
check('Anon cannot propose', !!an.error)
const anr = await as(db, null, 'select * from rounds')
check('Anon sees no rounds', anr.rows.length === 0)

done()
