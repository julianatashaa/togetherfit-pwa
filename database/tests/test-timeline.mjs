import { createDb, createUser, as, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const db = await createDb()
const q = (sql, p) => db.query(sql, p).then((r) => r.rows)

const a = await createUser(db, 'a@x.com', { name: 'a', start: 80, goal: 70 })
const b = await createUser(db, 'b@x.com', { name: 'b', start: 70, goal: 60 })
const c = await createUser(db, 'c@x.com', { name: 'c', start: 90, goal: 80 }) // other couple
const d = await createUser(db, 'd@x.com', { name: 'd', start: 60, goal: 55 })
const x = await createUser(db, 'x@x.com', { name: 'x', start: 100, goal: 90 }) // not in any couple

async function pair(u1, u2) {
  const inv = await as(db, u1, 'select * from create_couple_invite()')
  await as(db, u2, 'select * from join_couple_by_code($1)', [inv.rows[0].code])
}
await pair(a, b)
await pair(c, d)

// Legacy weekly check-ins for a and c
for (const [u, w] of [[a, 79.5], [c, 89]]) {
  const [ch] = await q('select ch.id from challenges ch join couple_members cm on cm.couple_id = ch.couple_id where cm.user_id = $1', [u])
  await q("insert into weight_checkins (challenge_id, user_id, check_in_date, weight_kg, created_at) values ($1, $2, current_date - 3, $3, now() - interval '3 days')", [ch.id, u, w])
}

// A round for a/b: a enters a start weight, b gets one reused (from... none) -> b enters too
const p = await as(db, a, "select propose_round('weekly', 0.5, 'x') id")
const rid = p.rows[0].id
await as(db, b, 'select accept_round($1, 1)', [rid])
// a's weekly check-in from 3 days ago is > 48h, so nothing reused; record both
await as(db, a, 'select record_start_weight($1, 79.4)', [rid])
await as(db, b, 'select record_start_weight($1, 69.8)', [rid])
await q("update rounds set checkin_opens_at = now() - interval '1 hour' where id = $1", [rid])
await as(db, a, 'select submit_end_checkin($1, 78.9)', [rid])

// A reused row (copy) must NOT show up: next round for c/d reuses nothing,
// so create one by hand as superuser to prove the filter.
const p2 = await as(db, c, "select propose_round('weekly', 0.5, 'x') id")
await as(db, d, 'select accept_round($1, 1)', [p2.rows[0].id])
await q("insert into round_weigh_ins (round_id, user_id, kind, weight_kg, source, weighed_at) values ($1, $2, 'start', 89, 'reused', now() - interval '3 days')", [p2.rows[0].id, c])

const view = await q("select (select reloptions from pg_class where relname = 'weigh_in_timeline') opts")
check('View is created with security_invoker=true', String(view[0].opts).includes('security_invoker=true'), String(view[0].opts))

// ---- RLS through the view ----
const outsider = await as(db, x, 'select * from weigh_in_timeline where user_id <> $1', [x])
check('Outsider (no couple) sees zero rows of anyone else', outsider.rows.length === 0, JSON.stringify(outsider.rows))
const outsiderOwn = await as(db, x, 'select * from weigh_in_timeline')
check('Outsider sees only their own onboarding weight', outsiderOwn.rows.length === 1 && outsiderOwn.rows[0].user_id === x && outsiderOwn.rows[0].kind === 'onboarding')

const seenByA = await as(db, a, 'select user_id, kind, weight_kg from weigh_in_timeline order by weighed_at')
const usersA = new Set(seenByA.rows.map((r) => r.user_id))
check('A sees only A and B (own + partner)', usersA.size === 2 && usersA.has(a) && usersA.has(b), [...usersA].join(','))
check('A sees none of the other couple', !seenByA.rows.some((r) => r.user_id === c || r.user_id === d))
const aKinds = seenByA.rows.filter((r) => r.user_id === a).map((r) => `${r.kind}:${Number(r.weight_kg)}`)
check("A own timeline has onboarding, weekly, round_start, round_end", JSON.stringify([...aKinds].sort()) === JSON.stringify(['onboarding:80', 'round_end:78.9', 'round_start:79.4', 'weekly:79.5']), JSON.stringify(aKinds))
const bKinds = seenByA.rows.filter((r) => r.user_id === b).map((r) => r.kind)
check("A sees partner B's weigh-ins too", JSON.stringify(bKinds) === JSON.stringify(['onboarding', 'round_start']), JSON.stringify(bKinds))

const seenByC = await as(db, c, 'select user_id, kind, weight_kg from weigh_in_timeline')
const usersC = new Set(seenByC.rows.map((r) => r.user_id))
check('C sees only C and D', usersC.size === 2 && usersC.has(c) && usersC.has(d), [...usersC].join(','))
check('Reused copies are excluded from the timeline', !seenByC.rows.some((r) => r.kind === 'round_start' && Number(r.weight_kg) === 89))

const anon = await as(db, null, 'select * from weigh_in_timeline')
check('Logged-out caller sees zero rows', anon.rows.length === 0, JSON.stringify(anon))

// Guard against a regression to a definer view: superuser sees everything,
// authenticated user must see strictly less.
const all = await q('select count(*)::int n from weigh_in_timeline')
check('View is not leaking (A sees fewer rows than exist in total)', seenByA.rows.length < all[0].n, `${seenByA.rows.length} vs ${all[0].n}`)

// ---- latest_weigh_in now reads the timeline ----
const latestA = await as(db, a, 'select * from my_latest_weigh_in()')
check('my_latest_weigh_in = latest timeline point (round_end 78.9)', Number(latestA.rows[0]?.weight_kg) === 78.9, JSON.stringify(latestA.rows))
const latestX = await as(db, x, 'select * from my_latest_weigh_in()')
check('Onboarding weight never counts as a weigh-in for reuse/fallback', latestX.rows.length === 0, JSON.stringify(latestX.rows))

done()
