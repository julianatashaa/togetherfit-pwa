// database/checks/achievements_audit.sql: read-only, agrees with the award
// logic on known data, and flags a wrong award.
import { readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { createDb, createUser, as, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const AUDIT = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'checks', 'achievements_audit.sql'), 'utf8')

const db = await createDb()
const q = (sql, p) => db.query(sql, p).then((r) => r.rows)
const mk = (n, start) => createUser(db, `${n}@x.com`, { name: n, start, goal: start - 10 })
const a = await mk('a', 80)
const b = await mk('b', 70)
const solo = await mk('solo', 90)
const inv = await as(db, a, 'select * from create_couple_invite()')
await as(db, b, 'select * from join_couple_by_code($1)', [inv.rows[0].code])

// One round, both check in, a loses 5.5 kg from onboarding.
const p = await as(db, a, "select propose_round('weekly', 0.5, 'x') id")
const id = p.rows[0].id
await as(db, b, 'select accept_round($1, 1)', [id])
await as(db, a, 'select record_start_weight($1, 80)', [id])
await as(db, b, 'select record_start_weight($1, 70)', [id])
await q("update rounds set checkin_opens_at = now() - interval '1 hour' where id = $1", [id])
await as(db, a, 'select submit_end_checkin($1, 74.5)', [id])
await as(db, b, 'select submit_end_checkin($1, 69.8)', [id])
await q("update rounds set starts_at = now() - interval '8 days', checkin_opens_at = now() - interval '2 days', ends_at = now() - interval '1 minute' where id = $1", [id])
await as(db, a, 'select evaluate_my_rounds()')

check('Audit query is a single read-only SELECT', /^\s*with\b/im.test(AUDIT.replace(/^--.*$/gm, '')) && !/\b(insert|update|delete|drop|alter|create|grant|truncate)\b/i.test(AUDIT.replace(/^--.*$/gm, '')))

const rows = await q(AUDIT)
const by = Object.fromEntries(rows.map((r) => [r.email, r]))
check('All users ok after normal awarding', rows.every((r) => r.ok), JSON.stringify(rows.filter((r) => !r.ok)))
check('a: first_round + five_kg expected and present', by['a@x.com'].first_round_expected && by['a@x.com'].first_round_has && by['a@x.com'].five_kg_expected && by['a@x.com'].five_kg_has)
check('b: first_round only', by['b@x.com'].first_round_has && !by['b@x.com'].five_kg_expected && !by['b@x.com'].ten_passed_expected)
check('solo (unpaired) listed with nothing expected', by['solo@x.com'] && !by['solo@x.com'].first_round_expected && !by['solo@x.com'].five_kg_expected)

// Plant a wrong award and a missing one: the audit must flag both.
await q("insert into user_achievements (user_id, achievement_code) values ($1, '10_checkins')", [solo])
await q("delete from user_achievements where user_id = $1 and achievement_code = 'first_week'", [b])
const rows2 = await q(AUDIT)
const bad = rows2.filter((r) => !r.ok).map((r) => r.email).sort()
check('Audit flags a wrongly awarded and a missing achievement', JSON.stringify(bad) === JSON.stringify(['b@x.com', 'solo@x.com']), JSON.stringify(bad))
check('Flagged rows sort first', !rows2[0].ok && !rows2[1].ok)

done()
