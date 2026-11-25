// schema_migrations (019): backfill is truthful, every migration file is
// recorded, and the table is read-only through the API.
import { readdirSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { createDb, createUser, as, rerun, makeChecker } from './harness.mjs'

const { check, done } = makeChecker()
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations')
const files = readdirSync(MIGRATIONS).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort()

// Full database: every file should be recorded.
const db = await createDb()
const rows = (await db.query('select version, name from schema_migrations order by version')).rows
check(
  'Every migration file is recorded in schema_migrations',
  JSON.stringify(rows.map((r) => `${r.version}_${r.name.slice(4)}`)) === JSON.stringify(files.map((f) => f.replace(/\.sql$/, ''))),
  `missing: ${files.filter((f) => !rows.some((r) => f.startsWith(r.version))).join(', ')}`
)

// Every migration after 019 must record itself (the convention).
const later = files.filter((f) => Number(f.slice(0, 3)) > 19)
for (const f of later) {
  const v = f.slice(0, 3)
  check(`${f} records itself`, rows.some((r) => r.version === v))
}

try {
  await rerun(db, '019_schema_migrations.sql')
  check('019 can be re-run', true)
} catch (e) {
  check('019 can be re-run', false, e.message)
}

const u = await createUser(db, 'u@x.com')
const readU = await as(db, u, 'select count(*)::int n from schema_migrations')
check('Logged-in users can read it', readU.rows[0]?.n === rows.length, JSON.stringify(readU))
const readAnon = await as(db, null, 'select count(*)::int n from schema_migrations')
check('Anon can read it (for the checker script)', readAnon.rows[0]?.n === rows.length, JSON.stringify(readAnon))
const write = await as(db, u, "insert into schema_migrations (version, name) values ('999', 'x')")
check('Nobody can write through the API', !!write.error)
const del = await as(db, null, 'delete from schema_migrations returning version')
check('Nobody can delete through the API', del.rows.length === 0)

// Partial database (only 001-010 applied, then 019): backfill must not
// claim 011-018.
const partial = await createDb({ upTo: 10, extra: [join(MIGRATIONS, '019_schema_migrations.sql')] })
const pv = (await partial.query('select version from schema_migrations order by version')).rows.map((r) => r.version)
check(
  'On a partially migrated DB, only migrations that really ran are recorded',
  JSON.stringify(pv) === JSON.stringify(['001', '002', '003', '004', '005', '006', '007', '008', '009', '010', '019']),
  JSON.stringify(pv)
)

done()
