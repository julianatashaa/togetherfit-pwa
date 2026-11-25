import { createDb, createUser, as, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const db = await createDb()
const q = (sql, p) => db.query(sql, p).then((r) => r.rows)
const [a, b, c, d] = await Promise.all(['a', 'b', 'c', 'd'].map((n) => createUser(db, `${n}@x.com`)))

async function pair(u1, u2) {
  const inv = await as(db, u1, 'select * from create_couple_invite()')
  await as(db, u2, 'select * from join_couple_by_code($1)', [inv.rows[0].code])
}
async function playRound(u1, u2, w1, w2) {
  const p = await as(db, u1, "select propose_round('weekly', 0.5, 'Belanja makan') id")
  const id = p.rows[0].id
  await as(db, u2, 'select accept_round($1, 1)', [id])
  await as(db, u1, 'select record_start_weight($1, 80)', [id])
  await as(db, u2, 'select record_start_weight($1, 70)', [id])
  await q("update rounds set checkin_opens_at = now() - interval '1 hour' where id = $1", [id])
  if (w1) await as(db, u1, 'select submit_end_checkin($1, $2)', [id, w1])
  if (w2) await as(db, u2, 'select submit_end_checkin($1, $2)', [id, w2])
  await q("update rounds set starts_at = now() - interval '8 days', checkin_opens_at = now() - interval '2 days', ends_at = now() - interval '1 minute' where id = $1", [id])
  await as(db, u1, 'select evaluate_my_rounds()')
  return id
}
await pair(a, b)
await pair(c, d)

const failed = await playRound(a, b, 79.5, 69.9) // b only lost 0.1 -> team fails
check('Setup: round failed', (await q('select status from rounds where id = $1', [failed]))[0].status === 'failed')

const r1 = await as(db, a, 'select set_denda_done($1, true)', [failed])
check('A marks own denda done', !r1.error, r1.error)
const rows = Object.fromEntries((await q('select user_id, denda_done_at from round_partners where round_id = $1', [failed])).map((r) => [r.user_id, r.denda_done_at]))
check("Only A's row changed", rows[a] && !rows[b])
const first = rows[a]
await as(db, a, 'select set_denda_done($1, true)', [failed])
const again = (await q('select denda_done_at from round_partners where round_id = $1 and user_id = $2', [failed, a]))[0].denda_done_at
check('Marking done twice keeps the first timestamp', +new Date(again) === +new Date(first))
const undo = await as(db, a, 'select set_denda_done($1, false)', [failed])
const undone = (await q('select denda_done_at from round_partners where round_id = $1 and user_id = $2', [failed, a]))[0].denda_done_at
check('A can undo', !undo.error && undone === null, undo.error)
const out = await as(db, c, 'select set_denda_done($1, true)', [failed])
check('Outsider cannot mark denda', /not found/.test(out.error ?? ''), out.error)
const anon = await as(db, null, 'select set_denda_done($1, true)', [failed])
check('Anon cannot mark denda', !!anon.error)

const passed = await playRound(c, d, 79.4, 69.5)
check('Setup: round passed', (await q('select status from rounds where id = $1', [passed]))[0].status === 'passed')
const noDenda = await as(db, c, 'select set_denda_done($1, true)', [passed])
check('No penalty on a passed round', /no penalty/.test(noDenda.error ?? ''), noDenda.error)

const p = await as(db, a, "select propose_round('weekly', 0.5, 'x') id")
const act = await as(db, a, 'select set_denda_done($1, true)', [p.rows[0].id])
check('No penalty on a proposed round', /no penalty/.test(act.error ?? ''), act.error)
check('Next round can be proposed while a denda is outstanding', !p.error, p.error)

done()
