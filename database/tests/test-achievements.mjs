// Achievements from rounds (020): who gets what, when, the backfill, and
// that nobody can award themselves.
import { createDb, createUser, as, rerun, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()

async function setup(db) {
  const q = (sql, p) => db.query(sql, p).then((r) => r.rows)
  const mk = (n, start) => createUser(db, `${n}@x.com`, { name: n, start, goal: start - 10 })
  const ids = { a: await mk('a', 80), b: await mk('b', 70), c: await mk('c', 90), d: await mk('d', 60), x: await mk('x', 100) }
  const pair = async (u1, u2) => {
    const inv = await as(db, u1, 'select * from create_couple_invite()')
    await as(db, u2, 'select * from join_couple_by_code($1)', [inv.rows[0].code])
  }
  await pair(ids.a, ids.b)
  await pair(ids.c, ids.d)

  // Plays one round to the end. w1/w2: end weights (null = missed check-in).
  let n = 0
  const play = async (u1, u2, s1, s2, w1, w2) => {
    n++
    const p = await as(db, n % 2 ? u1 : u2, "select propose_round('weekly', 0.5, 'Belanja makan') id")
    if (p.error) throw new Error(p.error)
    const id = p.rows[0].id
    const acc = await as(db, n % 2 ? u2 : u1, 'select accept_round($1, (select version from rounds where id = $1))', [id])
    if (acc.error) throw new Error(acc.error)
    // Space rounds out in time so ordering by evaluated_at is meaningful.
    await q(`update rounds set starts_at = now() - interval '${500 - n * 10} days', ends_at = now() - interval '${490 - n * 10} days',
             checkin_opens_at = now() - interval '${491 - n * 10} days' where id = $1`, [id])
    // Weigh-ins are written as superuser here (times are in the past).
    const put = (u, kind, w) =>
      q(`insert into round_weigh_ins (round_id, user_id, kind, weight_kg, weighed_at)
         values ($1, $2, $3, $4, now() - interval '${kind === 'start' ? 500 - n * 10 : 490 - n * 10} days')
         on conflict (round_id, user_id, kind) do update set weight_kg = excluded.weight_kg`, [id, u, kind, w])
    await put(u1, 'start', s1)
    await put(u2, 'start', s2)
    if (w1 != null) await put(u1, 'end', w1)
    if (w2 != null) await put(u2, 'end', w2)
    await as(db, u1, 'select evaluate_my_rounds()')
    return id
  }
  return { q, ids, play }
}

const has = async (db, userId, code) =>
  (await db.query('select 1 from user_achievements where user_id = $1 and achievement_code = $2', [userId, code])).rows.length === 1

// ---------------------------------------------------------------------------
// Live behaviour (all migrations, triggers in place)
// ---------------------------------------------------------------------------
{
  const db = await createDb()
  const { q, ids, play } = await setup(db)
  const { a, b, c, d, x } = ids

  const names = Object.fromEntries((await q('select code, name from achievements')).map((r) => [r.code, r.name]))
  check('Catalog renamed: first_week', names.first_week === 'First round completed together', names.first_week)
  check('Catalog renamed: 10_checkins', names['10_checkins'] === '10 rounds passed together', names['10_checkins'])

  // Round 1: b misses the check-in -> doesn't count as "completed together".
  const r1 = await play(a, b, 80, 70, 79.4, null)
  check('Setup: round 1 failed with b missed', (await q('select status from rounds where id = $1', [r1]))[0].status === 'failed')
  check('No first-round award when a partner missed', !(await has(db, a, 'first_week')) && !(await has(db, b, 'first_week')))

  // Round 2: both check in, team fails -> both get first_week.
  const r2 = await play(a, b, 79.4, 70, 79.0, 69.8)
  check('First round with both check-ins (even failed) -> BOTH get first_week', (await has(db, a, 'first_week')) && (await has(db, b, 'first_week')))
  const [u] = await q("select unlocked_at from user_achievements where user_id = $1 and achievement_code = 'first_week'", [a])
  const [ev] = await q('select evaluated_at from rounds where id = $1', [r2])
  check('first_week unlocked_at = when that round closed', +new Date(u.unlocked_at) === +new Date(ev.evaluated_at))
  check('The other couple got nothing', !(await has(db, c, 'first_week')) && !(await has(db, d, 'first_week')))

  // 5 kg: a goes 80 (onboarding) -> 74.9 via an end check-in.
  check('No 5kg award yet', !(await has(db, a, '5kg_lost')))
  const r3 = await play(a, b, 79.0, 69.8, 74.9, 69.2)
  check('5kg_lost: onboarding 80 - latest 74.9 >= 5 -> awarded', await has(db, a, '5kg_lost'))
  check('5kg_lost is personal (b lost < 5 kg)', !(await has(db, b, '5kg_lost')))
  // Exactly 5 kg counts; via a start-weight correction path (update trigger).
  await q("update round_weigh_ins set weight_kg = 65 where round_id = $1 and user_id = $2 and kind = 'end'", [r3, b])
  check('5kg_lost also fires on an updated weigh-in (b 70 -> 65, exactly 5)', await has(db, b, '5kg_lost'))

  // 10 passed rounds: r3 passed (a lost 4.1, b 0.6 then corrected).
  const passedSoFar = Number((await q("select count(*) n from rounds where couple_id = (select couple_id from couple_members where user_id = $1) and status = 'passed'", [a]))[0].n)
  let w1 = 74.9
  let w2 = 65
  for (let i = passedSoFar; i < 9; i++) {
    await play(a, b, w1, w2, w1 - 0.5, w2 - 0.5)
    w1 -= 0.5
    w2 -= 0.5
  }
  const nine = Number((await q("select count(*) n from rounds where couple_id = (select couple_id from couple_members where user_id = $1) and status = 'passed'", [a]))[0].n)
  check('Setup: 9 passed rounds', nine === 9, nine)
  check('No 10-rounds award at 9', !(await has(db, a, '10_checkins')))
  await play(a, b, w1, w2, w1 - 0.5, w2 - 0.5)
  check('10th passed round -> BOTH get 10_checkins', (await has(db, a, '10_checkins')) && (await has(db, b, '10_checkins')))

  // Visibility and write protection
  const seenByB = await as(db, b, 'select user_id from user_achievements')
  check('Partner can see each other\'s achievements', seenByB.rows.some((r) => r.user_id === a))
  const seenByX = await as(db, x, 'select user_id from user_achievements')
  check('Outsider sees none', seenByX.rows.length === 0)
  const self = await as(db, x, "insert into user_achievements (user_id, achievement_code) values ($1, '5kg_lost')", [x])
  check('Nobody can award themselves', !!self.error)
  const call = await as(db, x, 'select award_personal_achievements($1)', [x])
  check('Award functions are not client-callable', !!call.error)

  const before = Number((await q('select count(*) n from user_achievements'))[0].n)
  await rerun(db, '020_round_achievements.sql')
  const after = Number((await q('select count(*) n from user_achievements'))[0].n)
  check('020 is re-runnable without duplicating awards', before === after, `${before} -> ${after}`)
}

// ---------------------------------------------------------------------------
// Backfill: history played BEFORE 020 exists gets awarded when 020 runs
// ---------------------------------------------------------------------------
{
  const db = await createDb({ upTo: 19 })
  const { ids, play } = await setup(db)
  const { a, b, c, d } = ids
  await play(c, d, 90, 60, null, 59) // c missed
  await play(c, d, 90, 59, 84.5, 58.6) // both checked in; c lost 5.5 from onboarding
  check('Before 020: no awards exist at all', Number((await db.query('select count(*) n from user_achievements')).rows[0].n) === 0)

  await rerun(db, '020_round_achievements.sql')
  check('Backfill: first_week for both c and d', (await has(db, c, 'first_week')) && (await has(db, d, 'first_week')))
  check('Backfill: 5kg_lost for c (90 -> 84.5)', await has(db, c, '5kg_lost'))
  check('Backfill: nothing for d beyond first_week', !(await has(db, d, '5kg_lost')) && !(await has(db, d, '10_checkins')))
  check('Backfill: nothing for a/b (no rounds)', !(await has(db, a, 'first_week')) && !(await has(db, b, 'first_week')))
}

done()
