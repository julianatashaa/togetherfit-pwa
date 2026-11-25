// Local stand-in for a Supabase Postgres: loads the repo's migrations into
// PGlite (in-process Postgres) behind a minimal auth/storage/roles shim, and
// exposes helpers to run SQL as a given authenticated user (RLS enforced).
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'fs'
import { dirname, isAbsolute, join } from 'path'
import { fileURLToPath } from 'url'

// database/tests/ -> database/migrations/
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations')

export const SHIM_SQL = `
create role anon nologin;
create role authenticated nologin;

create schema extensions;
-- Supabase installs pgcrypto into "extensions", not "public". PGlite here has
-- no pgcrypto, so emulate gen_random_bytes there (and only there) so that a
-- function pinned to search_path=public reproduces the real failure.
create function extensions.gen_random_bytes(n int) returns bytea language sql volatile as $$
  select substring(decode(string_agg(replace(gen_random_uuid()::text, '-', ''), ''), 'hex') from 1 for n)
  from generate_series(1, (n / 16) + 1)
$$;
create function extensions.crypt(p text, s text) returns text language sql as $$ select md5(p || s) $$;
create function extensions.gen_salt(t text) returns text language sql as $$ select 'salt' $$;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$
  select string_to_array(name, '/')
$$;

-- Supabase ships an (initially empty) publication that Realtime reads.
create publication supabase_realtime;

grant usage on schema public, auth, extensions, storage to anon, authenticated;
grant execute on all functions in schema auth, extensions to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
`

// pgcrypto isn't available in PGlite; migration 001 runs
// "create extension if not exists pgcrypto", which on Supabase is a no-op
// (already installed in extensions). Strip just that statement.
export function prepare(sql) {
  return sql.replace(/create extension if not exists pgcrypto;/gi, '-- (pgcrypto provided by shim)')
}

export async function createDb({ upTo = 999, extra = [] } = {}) {
  const db = new PGlite()
  await db.exec(SHIM_SQL)
  const files = readdirSync(MIGRATIONS)
    .filter((f) => /^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) <= upTo)
    .sort()
  for (const f of [...files, ...extra]) {
    const path = isAbsolute(f) ? f : join(MIGRATIONS, f)
    try {
      await db.exec(prepare(readFileSync(path, 'utf8')))
    } catch (err) {
      throw new Error(`Migration ${f} failed: ${err.message}`)
    }
  }
  return db
}

export async function rerun(db, file) {
  await db.exec(prepare(readFileSync(join(MIGRATIONS, file), 'utf8')))
}

export async function createUser(db, email, profile = { name: email.split('@')[0], start: 80, goal: 70 }) {
  const { rows } = await db.query('insert into auth.users (email) values ($1) returning id', [email])
  const id = rows[0].id
  await db.query('update profiles set name=$2, starting_weight_kg=$3, goal_weight_kg=$4 where id=$1', [
    id,
    profile.name,
    profile.start,
    profile.goal
  ])
  return id
}

// Runs one statement as an authenticated user, inside a transaction so the
// role/claim never leak. Returns { rows, error }.
export async function as(db, userId, sql, params = []) {
  try {
    const result = await db.transaction(async (tx) => {
      await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`)
      if (userId) await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId])
      return tx.query(sql, params)
    })
    return { rows: result.rows, error: null }
  } catch (err) {
    return { rows: [], error: err.message }
  }
}

export function makeChecker() {
  const results = []
  function check(name, cond, extra) {
    results.push({ name, pass: !!cond })
    console.log(`${cond ? 'PASS' : 'FAIL'} - ${name}${!cond && extra ? ' :: ' + extra : ''}`)
  }
  function done() {
    const failed = results.filter((r) => !r.pass)
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
    if (failed.length) process.exitCode = 1
  }
  return { check, done }
}
