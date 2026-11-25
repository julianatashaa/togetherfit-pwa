import { createDb, createUser, as, rerun, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const db = await createDb()

// Re-running 014 on an already-migrated DB must succeed (live DB already has it).
try {
  await rerun(db, '014_create_couple_pairing.sql')
  check('014 can be re-run on an already-migrated database', true)
} catch (e) {
  check('014 can be re-run on an already-migrated database', false, e.message)
}

const a = await createUser(db, 'a@x.com')
const b = await createUser(db, 'b@x.com')
const c = await createUser(db, 'c@x.com')

const inv1 = await as(db, a, 'select * from create_couple_invite()')
const code1 = inv1.rows[0]?.code
check('A can create an invite', !inv1.error && code1, inv1.error)
check('Code is 8 chars from the unambiguous alphabet', /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/.test(code1 ?? ''), code1)

// Distribution / uniqueness sanity over many codes
const many = await db.query('select generate_invite_code() c from generate_series(1, 2000)')
const codes = many.rows.map((r) => r.c)
check('2000 generated codes all valid', codes.every((x) => /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/.test(x)))
check('2000 generated codes all distinct', new Set(codes).size === codes.length)
const chars = new Set(codes.join(''))
check('All 31 symbols appear (no bias to a subset)', chars.size === 31, chars.size)

const direct = await as(db, a, 'select generate_invite_code()')
check('Clients cannot call generate_invite_code directly', !!direct.error)

const inv2 = await as(db, a, 'select * from create_couple_invite()')
const code2 = inv2.rows[0]?.code
check('A can regenerate (new code differs)', !inv2.error && code2 && code2 !== code1, inv2.error)
const couples = await db.query('select count(*)::int n from couples')
check('Regenerating reuses the same couple', couples.rows[0].n === 1)

const own = await as(db, a, 'select * from join_couple_by_code($1)', [code2])
check('A cannot join own invite', /own invite/.test(own.error ?? ''), own.error)

// B also created an invite of their own first (both tapped "Create invite")
const binv = await as(db, b, 'select * from create_couple_invite()')
check('B can create their own invite too', !binv.error, binv.error)

const pretty = `${code2.slice(0, 4).toLowerCase()}-${code2.slice(4).toLowerCase()} `
const join = await as(db, b, 'select * from join_couple_by_code($1)', [pretty])
check('B joins A with a lowercase, dashed, padded code', !join.error && join.rows[0]?.couple_id, join.error)

const after = await db.query('select count(*)::int n from couples')
check("B's empty placeholder couple was cleaned up", after.rows[0].n === 1, after.rows[0].n)
const bInvites = await db.query('select count(*)::int n from couple_invites where created_by = $1', [b])
check("B's stale invite went with it", bInvites.rows[0].n === 0)

const members = await as(db, a, 'select user_id from couple_members')
check('A sees exactly 2 members', members.rows.length === 2)

const ch = await as(db, a, "select id from challenges where status = 'active'")
check('Active challenge auto-created', ch.rows.length === 1)
const parts = await as(db, b, 'select user_id from challenge_participants')
check('Both are participants', parts.rows.length === 2)

const reuse = await as(db, c, 'select * from join_couple_by_code($1)', [code2])
check('C cannot reuse a used code', /already been used/.test(reuse.error ?? ''), reuse.error)
const old = await as(db, c, 'select * from join_couple_by_code($1)', [code1])
check('C cannot use superseded code', /expired/.test(old.error ?? ''), old.error)
const bad = await as(db, c, 'select * from join_couple_by_code($1)', ['ZZZZZZZZ'])
check('C gets "Invalid invite code" for a wrong code', /Invalid invite code/.test(bad.error ?? ''), bad.error)
const bnew = await as(db, b, 'select * from create_couple_invite()')
check('Paired B cannot create a new invite', /already paired/.test(bnew.error ?? ''), bnew.error)

// Paired user cannot hop to another couple through a fresh code
const cinv = await as(db, c, 'select * from create_couple_invite()')
const hop = await as(db, a, 'select * from join_couple_by_code($1)', [cinv.rows[0].code])
check('Paired A cannot join a different couple', /already in a couple/.test(hop.error ?? ''), hop.error)

const enumC = await as(db, c, 'select code from couple_invites')
check('C only sees their own invite via RLS', enumC.rows.length === 1)
const enumA = await as(db, a, 'select code from couple_invites where created_by <> $1', [a])
check("A cannot read other users' invites", enumA.rows.length === 0)

const anon1 = await as(db, null, 'select * from create_couple_invite()')
check('Anon cannot create invite', !!anon1.error)
const anon2 = await as(db, null, 'select * from join_couple_by_code($1)', [cinv.rows[0].code])
check('Anon cannot join', !!anon2.error)

// Expired code
await db.query("update couple_invites set expires_at = now() - interval '1 minute' where code = $1", [cinv.rows[0].code])
const d = await createUser(db, 'd@x.com')
const exp = await as(db, d, 'select * from join_couple_by_code($1)', [cinv.rows[0].code])
check('Expired code is rejected', /expired/.test(exp.error ?? ''), exp.error)

done()
