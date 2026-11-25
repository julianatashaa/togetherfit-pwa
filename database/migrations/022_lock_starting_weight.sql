-- Lock the onboarding (starting) weight once it has been set.
--
-- It is the baseline for progress, the History chart and the 5 kg
-- achievement (020), so it must not drift. The app already hides the
-- field after onboarding; this makes the database enforce it, because the
-- profiles_update_own policy (001) otherwise lets a user update any column
-- of their own row through the API.
--
-- Rules:
--   * NULL -> a value: allowed (onboarding sets it once).
--   * any change after that: rejected for app users -- requests that carry
--     a login (auth.uid() is set).
--   * Updates that don't change it (name, goal, photo, or re-sending the
--     same value) are unaffected.
--   * An admin can still correct a genuine mistake from the Supabase SQL
--     Editor, which runs without an app login (auth.uid() is null).

create or replace function lock_starting_weight()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.starting_weight_kg is not null
     and new.starting_weight_kg is distinct from old.starting_weight_kg
     and auth.uid() is not null then
    raise exception 'Your starting weight is locked after onboarding, because your progress is measured from it';
  end if;

  return new;
end;
$$;

revoke execute on function lock_starting_weight() from public, anon, authenticated;

drop trigger if exists profiles_lock_starting_weight on profiles;

create trigger profiles_lock_starting_weight
  before update of starting_weight_kg on profiles
  for each row
  execute function lock_starting_weight();

insert into schema_migrations (version, name) values ('022', '022_lock_starting_weight')
on conflict (version) do nothing;
