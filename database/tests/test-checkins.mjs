import { createDb, createUser, as, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const db = await createDb()
const q = (sql, p) => db.query(sql, p).then((r) => r.rows)

const mk = async (n) => createUser(db, `${n}@x.com`, { name: n, start: 80, goal: 70 })
const [a, b, c, d, e, f, x] = await Promise.all(['a', 'b', 'c', 'd', 'e', 'f', 'x'].map(mk))

async function pair(u1, u2) {
  const inv = await as(db, u1, 'select * from create_couple_invite()')
  const j = await as(db, u2, 'select * from join_couple_by_code($1)', [inv.rows[0].code])
  if (j.error) throw new Error(j.error)
}
async function startRound(u1, u2, period = 'weekly', target = 0.5) {
  const p = await as(db, u1, 'select propose_round($1, $2, $3) id', [period, target, 'Belanja makan'])
  if (p.error) throw new Error(p.error)
  const acc = await as(db, u2, 'select accept_round($1, 1)', [p.rows[0].id])
  if (acc.error) throw new Error(acc.error)
  return p.rows[0].id
}
const openWindow = (id) => q("update rounds set checkin_opens_at = now() - interval '1 hour' where id = $1", [id])
const endRound = (id) => q("update rounds set starts_at = least(starts_at, now() - interval '8 days'), checkin_opens_at = now() - interval '2 days', ends_at = now() - interval '1 minute' where id = $1", [id])

await pair(a, b)
await pair(c, d)
await pair(e, f)

const tz = await q('select distinct timezone from couples')
check('Couples default to Asia/Kuala_Lumpur', tz.length === 1 && tz[0].timezone === 'Asia/Kuala_Lumpur', JSON.stringify(tz))

// ---- Weekly round boundaries in local time --------------------------------
const r1 = await startRound(a, b)
const [w] = await q(`
  select
    to_char(starts_at at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD') as start_day,
    to_char(ends_at at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD HH24:MI:SS') as end_local,
    to_char(checkin_opens_at at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD HH24:MI:SS') as opens_local,
    to_char((starts_at at time zone 'Asia/Kuala_Lumpur')::date + 7, 'YYYY-MM-DD') as expected_end_day
  from rounds where id = $1`, [r1])
console.log('   weekly:', JSON.stringify(w))
check('Weekly ends 23:59:59 local, 7 days after the start day', w.end_local === `${w.expected_end_day} 23:59:59`, JSON.stringify(w))
check('Weekly check-in opens 00:00 local on the last day', w.opens_local === `${w.expected_end_day} 00:00:00`, JSON.stringify(w))

check('No prior weigh-ins -> no start weight auto-reused', (await q('select * from round_weigh_ins where round_id = $1', [r1])).length === 0)

// ---- Start weight ---------------------------------------------------------
const s1 = await as(db, a, 'select record_start_weight($1, 80)', [r1])
check('A records start weight 80', !s1.error, s1.error)
const s1b = await as(db, a, 'select record_start_weight($1, 80.4)', [r1])
check('A can correct start weight in first 24h', !s1b.error, s1b.error)
const badW = await as(db, a, 'select record_start_weight($1, 5)', [r1])
check('Unrealistic weight rejected', /realistic/.test(badW.error ?? ''), badW.error)
const xs = await as(db, x, 'select record_start_weight($1, 80)', [r1])
check('Outsider cannot record start weight', /not found/.test(xs.error ?? ''), xs.error)
const xr = await as(db, c, 'select * from round_weigh_ins where round_id = $1', [r1])
check("Other couple can't read our weigh-ins", xr.rows.length === 0)
const bSee = await as(db, b, 'select weight_kg from round_weigh_ins where round_id = $1', [r1])
check("Partner B can read A's weigh-in", bSee.rows.length === 1 && Number(bSee.rows[0].weight_kg) === 80.4)
const direct = await as(db, a, "insert into round_weigh_ins (round_id, user_id, kind, weight_kg) values ($1, $2, 'end', 50)", [r1, a])
check('Direct insert into round_weigh_ins blocked', !!direct.error)

// ---- End check-in window --------------------------------------------------
const early = await as(db, a, 'select submit_end_checkin($1, 79.5)', [r1])
check('End check-in before the window is rejected', /not opened/.test(early.error ?? ''), early.error)
await openWindow(r1)
const e1 = await as(db, a, 'select submit_end_checkin($1, 79.6)', [r1])
check('A checks in inside the window', !e1.error, e1.error)
const e1b = await as(db, a, 'select submit_end_checkin($1, 79.9)', [r1])
check('A can correct end check-in before round ends (still one row)', !e1b.error && (await q("select count(*)::int n from round_weigh_ins where round_id=$1 and user_id=$2 and kind='end'", [r1, a]))[0].n === 1, e1b.error)
const lock = await as(db, a, 'select record_start_weight($1, 81)', [r1])
check('Start weight locked after end check-in', /locked/.test(lock.error ?? ''), lock.error)

// B: no start weight, no earlier weigh-in at all -> must record first
const bNo = await as(db, b, 'select submit_end_checkin($1, 79)', [r1])
check('B without any start weight must record one first', /Record your start weight/.test(bNo.error ?? ''), bNo.error)
const bStart = await as(db, b, 'select record_start_weight($1, 75)', [r1])
check('B records start late (allowed, not auto-failed)', !bStart.error, bStart.error)
const bEnd = await as(db, b, 'select submit_end_checkin($1, 74.8)', [r1])
check('B then checks in', !bEnd.error, bEnd.error)

// ---- Evaluation -----------------------------------------------------------
const notDue = await as(db, a, 'select evaluate_my_rounds() n')
check('Nothing evaluated before the end', notDue.rows[0]?.n === 0, JSON.stringify(notDue))
await endRound(r1)
const late = await as(db, b, 'select submit_end_checkin($1, 70)', [r1])
check('No check-ins after the round ends', /ended/.test(late.error ?? ''), late.error)
const ev = await as(db, a, 'select evaluate_my_rounds() n')
check('Due round evaluated on load', ev.rows[0]?.n === 1, JSON.stringify(ev))
const ev2 = await as(db, b, 'select evaluate_my_rounds() n')
check('Evaluation is idempotent', ev2.rows[0]?.n === 0)
const [res1] = await q('select status, evaluated_at from rounds where id = $1', [r1])
const parts1 = Object.fromEntries((await q('select user_id, result from round_partners where round_id = $1', [r1])).map((r) => [r.user_id, r.result]))
// A: 80.4 -> 79.9 = 0.5 (passes, >= target). B: 75 -> 74.8 = 0.2 (fails).
check('A passed (lost exactly the target)', parts1[a] === 'passed', parts1[a])
check('B failed (lost 0.2 of 0.5)', parts1[b] === 'failed', parts1[b])
check('Team failed because one partner failed', res1.status === 'failed' && res1.evaluated_at)

// ---- Back-to-back round reuses the recent weigh-ins as start --------------
const r2 = await startRound(b, a)
const reused = await q("select user_id, weight_kg, source from round_weigh_ins where round_id = $1 and kind = 'start' order by user_id", [r2])
const reusedBy = Object.fromEntries(reused.map((r) => [r.user_id, r]))
check('Next round reuses each partner\'s weigh-in from <=48h as start',
  reused.length === 2 && Number(reusedBy[a].weight_kg) === 79.9 && Number(reusedBy[b].weight_kg) === 74.8 && reused.every((r) => r.source === 'reused'), JSON.stringify(reused))
const corr = await as(db, a, 'select record_start_weight($1, 79.7)', [r2])
check('Reused start can be corrected in first 24h', !corr.error, corr.error)
await q("update rounds set starts_at = starts_at - interval '25 hours' where id = $1", [r2])
const corrLate = await as(db, a, 'select record_start_weight($1, 85)', [r2])
check('Start weight locked after the first 24h', /first 24 hours/.test(corrLate.error ?? ''), corrLate.error)

// ---- Missed check-in = team fails; both pass = team passes ----------------
const r3 = await startRound(c, d)
await as(db, c, 'select record_start_weight($1, 90)', [r3])
await as(db, d, 'select record_start_weight($1, 70)', [r3])
await openWindow(r3)
await as(db, c, 'select submit_end_checkin($1, 89)', [r3])
await endRound(r3)
await as(db, d, 'select evaluate_my_rounds()')
const [res3] = await q('select status from rounds where id = $1', [r3])
const parts3 = Object.fromEntries((await q('select user_id, result from round_partners where round_id = $1', [r3])).map((r) => [r.user_id, r.result]))
check('Partner with no end check-in is "missed"', parts3[d] === 'missed' && parts3[c] === 'passed', JSON.stringify(parts3))
check('Missed check-in fails the team', res3.status === 'failed')

const r4 = await startRound(d, c)
// reused starts: c 89 (<=48h), d none (70 was a start weigh-in recorded... also <=48h)
await openWindow(r4)
await as(db, c, 'select submit_end_checkin($1, 88)', [r4])
await as(db, d, 'select submit_end_checkin($1, 69)', [r4])
await endRound(r4)
const viaCron = await q('select evaluate_due_rounds() n')
check('evaluate_due_rounds (cron path) closes due rounds', viaCron[0].n === 1, JSON.stringify(viaCron))
const [res4] = await q('select status from rounds where id = $1', [r4])
check('Both lost >= target -> team passed', res4.status === 'passed')

const cronAsUser = await as(db, a, 'select evaluate_due_rounds()')
check('App users cannot call evaluate_due_rounds', !!cronAsUser.error)

// ---- 7-day fallback ---------------------------------------------------------
// E/F: legacy weigh-ins (old weekly check-ins) 3 days (E) and 8 days (F)
// before the round. Legacy rows need a challenge; their pair gave them one.
const [ch] = await q('select ch.id from challenges ch join couple_members cm on cm.couple_id = ch.couple_id where cm.user_id = $1', [e])
await q("insert into weight_checkins (challenge_id, user_id, check_in_date, weight_kg, created_at) values ($1, $2, current_date - 3, 66, now() - interval '3 days')", [ch.id, e])
await q("insert into weight_checkins (challenge_id, user_id, check_in_date, weight_kg, created_at) values ($1, $2, current_date - 8, 77, now() - interval '8 days')", [ch.id, f])
const r5 = await startRound(e, f)
check('Weigh-ins older than 48h are not auto-reused', (await q("select * from round_weigh_ins where round_id = $1", [r5])).length === 0)
await openWindow(r5)
const latestE = await as(db, e, 'select * from my_latest_weigh_in()')
check('my_latest_weigh_in returns the legacy weigh-in', Number(latestE.rows[0]?.weight_kg) === 66, JSON.stringify(latestE))
const eEnd = await as(db, e, 'select submit_end_checkin($1, 65)', [r5])
check('E (weigh-in 3 days before) checks in using the 7-day fallback', !eEnd.error, eEnd.error)
const [eStart] = await q("select weight_kg, source from round_weigh_ins where round_id = $1 and user_id = $2 and kind = 'start'", [r5, e])
check('Fallback start recorded with source=fallback', eStart && Number(eStart.weight_kg) === 66 && eStart.source === 'fallback', JSON.stringify(eStart))
const fEnd = await as(db, f, 'select submit_end_checkin($1, 76)', [r5])
check('F (weigh-in 8 days before) must record a start weight first', /Record your start weight/.test(fEnd.error ?? ''), fEnd.error)

// ---- Monthly boundaries -------------------------------------------------------
await endRound(r5)
await as(db, e, 'select evaluate_my_rounds()')
const r6 = await startRound(e, f, 'monthly', 2)
const [m] = await q(`
  select to_char(ends_at at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD HH24:MI:SS') en,
         to_char(checkin_opens_at at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD HH24:MI:SS') o,
         to_char(((starts_at at time zone 'Asia/Kuala_Lumpur')::date + interval '1 month')::date, 'YYYY-MM-DD') expected_end,
         to_char(((starts_at at time zone 'Asia/Kuala_Lumpur')::date + interval '1 month')::date - 2, 'YYYY-MM-DD') expected_open
  from rounds where id = $1`, [r6])
console.log('   monthly:', JSON.stringify(m))
check('Monthly ends 23:59:59 local on the same date next month', m.en === `${m.expected_end} 23:59:59`, JSON.stringify(m))
check('Monthly check-in opens 00:00 local, 3 days before the end', m.o === `${m.expected_open} 00:00:00`, JSON.stringify(m))

const anon = await as(db, null, 'select evaluate_my_rounds()')
check('Anon cannot evaluate', !!anon.error)

done()
