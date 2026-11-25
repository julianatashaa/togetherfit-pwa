// 022: the starting (onboarding) weight can be set once, then never changed
// by an app user; everything else on the profile stays editable.
import { createDb, as, rerun, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const db = await createDb()
const q = (sql, p) => db.query(sql, p).then((r) => r.rows)

// A brand-new user: the signup trigger (013) creates an empty profile.
const [{ id: u }] = await q("insert into auth.users (email) values ('new@x.com') returning id")
const [{ id: other }] = await q("insert into auth.users (email) values ('other@x.com') returning id")
const sw = async () => Number((await q('select starting_weight_kg from profiles where id = $1', [u]))[0].starting_weight_kg)

// Onboarding: set once (NULL -> value), exactly as completeProfile() does.
const onboard = await as(db, u, "update profiles set name = 'Julia', starting_weight_kg = 80, goal_weight_kg = 70 where id = $1 returning id", [u])
check('Onboarding can set the starting weight (NULL -> 80)', !onboard.error && onboard.rows.length === 1 && (await sw()) === 80, onboard.error)

// Later: changing it is refused with a friendly message.
const change = await as(db, u, 'update profiles set starting_weight_kg = 75 where id = $1', [u])
check('Changing it afterwards is refused', /starting weight is locked/.test(change.error ?? ''), change.error)
check('...and it stays 80', (await sw()) === 80)

const clear = await as(db, u, 'update profiles set starting_weight_kg = null where id = $1', [u])
check('Clearing it (to re-set later) is refused too', /starting weight is locked/.test(clear.error ?? ''), clear.error)

// Everything else still editable, including in the same statement as an
// unchanged starting weight (e.g. re-running onboarding with the same value).
const edit = await as(db, u, "update profiles set name = 'Jules', goal_weight_kg = 68, avatar_url = 'x' where id = $1 returning name", [u])
check('Name, goal and photo can still be edited', !edit.error && edit.rows[0]?.name === 'Jules', edit.error)
const same = await as(db, u, 'update profiles set starting_weight_kg = 80, goal_weight_kg = 67 where id = $1 returning goal_weight_kg', [u])
check('Re-sending the same starting weight is fine', !same.error && Number(same.rows[0]?.goal_weight_kg) === 67, same.error)

// Other users still can't touch the row at all (RLS, unchanged).
const foreign = await as(db, other, 'update profiles set name = $2 where id = $1 returning id', [u, 'hacked'])
check("Another user can't update this profile", foreign.rows.length === 0)

// Admin correction (SQL Editor, no app login) still works.
await q('update profiles set starting_weight_kg = 79.5 where id = $1', [u])
check('An admin (no app login) can correct it', (await sw()) === 79.5)

// The 5 kg achievement and the timeline read the corrected value.
const t = await q("select weight_kg from weigh_in_timeline where user_id = $1 and kind = 'onboarding'", [u])
check('Timeline shows the corrected onboarding weight', Number(t[0]?.weight_kg) === 79.5)

try {
  await rerun(db, '022_lock_starting_weight.sql')
  check('022 can be re-run', true)
} catch (e) {
  check('022 can be re-run', false, e.message)
}
const again = await as(db, u, 'update profiles set starting_weight_kg = 70 where id = $1', [u])
check('Still locked after re-running', /starting weight is locked/.test(again.error ?? ''), again.error)

done()
