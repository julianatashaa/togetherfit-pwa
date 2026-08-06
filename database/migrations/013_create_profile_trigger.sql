-- Moves profile creation server-side: a row is inserted into public.profiles
-- the instant a row lands in auth.users, instead of the client inserting it
-- after signup. This closes the gap where a user is authenticated but has
-- no profile yet (crashes any query that assumes one exists) and removes
-- the possibility of the client creating duplicate/divergent profile rows.
--
-- name defaults to '' since auth.users has no name field at signup time in
-- this app (collected later during onboarding); security_definer lets the
-- function bypass profiles' RLS to insert on the new user's behalf.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;

  return new;
end;
$$;

-- drop-then-create (rather than a bare `create trigger`) so this migration
-- can be re-run without erroring on "trigger already exists".
drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function handle_new_user();

-- Profiles now only ever come into existence via the trigger above, so the
-- client has no legitimate reason to insert -- onboarding becomes an update
-- of the row that already exists. Dropping insert access keeps profile
-- creation entirely out of client hands (no duplicate/rogue rows possible).
-- `if exists` for the same re-run safety as the trigger above.
drop policy if exists "profiles_insert_own" on profiles;
