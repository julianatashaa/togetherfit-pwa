create table couple_members (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references couples (id) on delete cascade,
  user_id uuid not null unique references profiles (id) on delete cascade,
  joined_at timestamptz not null default now()
);

alter table couple_members enable row level security;

-- Caps a couple at 2 members. Only the insert count is checked (not
-- update), since user_id/couple_id are never expected to change after
-- joining -- a membership change should be a delete + insert instead.
create or replace function enforce_couple_max_two_members()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from couple_members where couple_id = new.couple_id) >= 2 then
    raise exception 'A couple cannot have more than 2 members';
  end if;
  return new;
end;
$$;

create trigger trg_enforce_couple_max_two_members
  before insert on couple_members
  for each row
  execute function enforce_couple_max_two_members();

-- security definer is required so this can be called from within RLS
-- policies on couple_members itself without recursing into those same
-- policies. stable lets Postgres cache the result within one query.
create or replace function is_same_couple(target_user_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1
    from couple_members me
    join couple_members them on them.couple_id = me.couple_id
    where me.user_id = auth.uid()
      and them.user_id = target_user_id
  );
$$;

create or replace function is_member_of_couple(target_couple_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1
    from couple_members
    where couple_id = target_couple_id
      and user_id = auth.uid()
  );
$$;

create policy "couple_members_select_own_or_partner"
  on couple_members for select
  using (user_id = auth.uid() or is_same_couple(user_id));

-- No insert/update/delete policy yet -- see note in 002_create_couples.sql.

-- Now that is_same_couple() exists, extend profile visibility to partners.
drop policy "profiles_select_own" on profiles;

create policy "profiles_select_own_or_partner"
  on profiles for select
  using (id = auth.uid() or is_same_couple(id));

-- Now that is_member_of_couple() exists, couples can be selected by their
-- own members.
create policy "couples_select_own"
  on couples for select
  using (is_member_of_couple(id));
