// database/setup_fresh.sql: up to date with the migrations, sets up a
// complete database in one go, and refuses to touch an existing one.
import { readFileSync } from 'fs'
import { PGlite } from '@electric-sql/pglite'
import { buildSetupSql, SETUP_FILE } from '../build-setup-sql.mjs'
import { createDb, makeChecker, SHIM_SQL, prepare } from './harness.mjs'

const { check, done } = makeChecker()

const committed = readFileSync(SETUP_FILE, 'utf8').replace(/\r\n/g, '\n')
check('setup_fresh.sql is up to date (run `npm run build:setup-sql`)', committed === buildSetupSql())
check('It starts with the DO NOT RUN ON PRODUCTION warning', committed.startsWith('-- ====') && committed.includes('DO NOT RUN THIS ON PRODUCTION'))

// Fresh database: one paste sets everything up.
const fresh = new PGlite()
await fresh.exec(SHIM_SQL)
try {
  await fresh.exec(prepare(committed))
  check('Runs cleanly on an empty database', true)
} catch (e) {
  check('Runs cleanly on an empty database', false, e.message)
}
const versions = (await fresh.query('select count(*)::int n from schema_migrations')).rows[0]?.n
const full = await createDb()
const expected = (await full.query('select count(*)::int n from schema_migrations')).rows[0].n
check('Same migrations recorded as applying them one by one', versions === expected, `${versions} vs ${expected}`)

// Existing database (like production): the guard stops it before any change.
const existing = await createDb()
const before = (await existing.query("select count(*)::int n from pg_class where relnamespace = 'public'::regnamespace")).rows[0].n
let blocked = ''
try {
  await existing.exec(prepare(committed))
} catch (e) {
  blocked = e.message
}
const after = (await existing.query("select count(*)::int n from pg_class where relnamespace = 'public'::regnamespace")).rows[0].n
check('Refuses to run on a database that already has TogetherFit tables', /STOP: this database already has TogetherFit tables/.test(blocked), blocked)
check('...and changes nothing there', before === after, `${before} -> ${after}`)

done()
