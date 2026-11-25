-- Invite/join flow for pairing two users into a couple. couples and
-- couple_members already exist (002, 003) but have no client insert
-- policy -- "pairing is an invite/accept flow to be designed in a later
-- phase" per their own comments. This is that phase.
--
-- Design: all writes to couples/couple_members/couple_invites/challenges/
-- challenge_participants for pairing go through the security definer
-- functions below, never through a direct client insert policy. RLS on
-- every one of those tables stays fully enabled with no insert policy for
-- the authenticated role (default deny) -- so the *only* way any of this
-- data gets created is through these narrow functions, which replicate the
-- same auth.uid()-based checks RLS would apply. Same pattern as
-- handle_new_user (013) and is_same_couple/is_member_of_couple (003).
--
-- This file is safe to re-run (create ... if not exists / or replace, and
-- drop-then-create for the policy), so an already-migrated database can be
-- brought up to date by running it again. Re-running deletes no data.
create table if not exists couple_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  couple_id uuid not null references couples (id) on delete cascade,
  created_by uuid not null references profiles (id) on delete cascade,
  used_by uuid references profiles (id) on delete cascade,
  used_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table couple_invites enable row level security;

-- The code itself is the credential: generated server-side (never
-- client-supplied), single-use, and valid for 48 hours. A "readable if you
-- know the code" policy can't be expressed in RLS without becoming
-- "readable by anyone" (policies see the row, not the query's filter), so
-- reads are scoped to the creator only (to redisplay their own pending
-- invite); redemption by code happens exclusively inside
-- join_couple_by_code() below.
drop policy if exists "couple_invites_select_own" on couple_invites;

create policy "couple_invites_select_own"
  on couple_invites for select
  using (created_by = auth.uid());

-- No insert/update/delete policy for the authenticated role: invites are
-- only ever written by the functions below.

-- Human-friendly invite code: 8 characters from a 31-symbol alphabet that
-- leaves out look-alikes (0/O, 1/I/L), e.g. "K7MQ2XPA" -- shown to users as
-- "K7MQ-2XPA". 31^8 ~ 8.5e11 combinations; combined with single use and a
-- 48h expiry that is far beyond what anyone can guess through the API.
-- Randomness comes from pgcrypto, which Supabase installs in the
-- "extensions" schema (hence the explicit schema qualification -- the
-- callers pin search_path to public). Rejection sampling (bytes >= 248 are
-- discarded) keeps every symbol equally likely, since 248 = 8 * 31.
create or replace function generate_invite_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text := '';
  v_byte int;
  i int;
begin
  while length(v_code) < 8 loop
    v_bytes := extensions.gen_random_bytes(16);
    for i in 0 .. length(v_bytes) - 1 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < 248 and length(v_code) < 8 then
        v_code := v_code || substr(v_alphabet, (v_byte % 31) + 1, 1);
      end if;
    end loop;
  end loop;
  return v_code;
end;
$$;

-- Internal helper: only the security definer functions below call it.
-- (Supabase grants new functions to anon/authenticated directly, so
-- revoking from public alone would not be enough.)
revoke execute on function generate_invite_code() from public, anon, authenticated;

-- Accepts what a person might type or paste ("k7mq-2xpa", " K7MQ 2XPA ")
-- and returns the stored form ("K7MQ2XPA").
create or replace function normalize_invite_code(p_code text)
returns text
language sql
immutable
set search_path = public
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

-- Creates (or reuses) the caller's couple and issues a fresh invite code.
-- - A user already in a 2-member couple gets rejected outright.
-- - A user with no couple yet gets one created, with themself as the sole
--   member (couple_members.user_id is unique, so this alone guarantees a
--   user can never end up in two couples).
-- - A user already solo in a couple (a previous invite went unused or
--   expired) reuses that same couple instead of creating a second one.
-- Any still-open invite for the couple is expired first, so at most one
-- invite is ever valid at a time.
create or replace function create_couple_invite()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_couple_id uuid;
  v_member_count int;
  v_code text;
  v_expires_at timestamptz;
  v_attempt int := 0;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select couple_id into v_couple_id
  from couple_members
  where user_id = auth.uid();

  if v_couple_id is not null then
    select count(*) into v_member_count from couple_members where couple_id = v_couple_id;

    if v_member_count >= 2 then
      raise exception 'You are already paired with a partner';
    end if;
  else
    insert into couples (name) values (null) returning id into v_couple_id;
    insert into couple_members (couple_id, user_id) values (v_couple_id, auth.uid());
  end if;

  -- expires_at is qualified because `returns table (code, expires_at)`
  -- makes both names OUT parameters in scope for the whole function.
  update couple_invites
  set expires_at = now()
  where couple_invites.couple_id = v_couple_id
    and used_by is null
    and couple_invites.expires_at > now();

  -- Codes are short, so retry on the (very unlikely) collision with any
  -- code ever issued -- codes are never reused, even after they expire.
  loop
    v_code := generate_invite_code();
    exit when not exists (select 1 from couple_invites where couple_invites.code = v_code);
    v_attempt := v_attempt + 1;
    if v_attempt >= 10 then
      raise exception 'Could not generate a unique invite code, please try again';
    end if;
  end loop;

  v_expires_at := now() + interval '48 hours';

  insert into couple_invites (code, couple_id, created_by, expires_at)
  values (v_code, v_couple_id, auth.uid(), v_expires_at);

  return query select v_code, v_expires_at;
end;
$$;

revoke execute on function create_couple_invite() from public;
grant execute on function create_couple_invite() to authenticated;

-- Redeems an invite code: adds the caller to the inviter's couple, marks
-- the invite used, and -- if this pairing just brought the couple to 2
-- members and it has no active challenge yet -- starts one automatically.
--
-- If the caller is currently *alone* in a couple of their own (they had
-- created an invite too -- common when both partners tap "Create invite"),
-- that empty placeholder couple is removed so they can join their
-- partner's instead. Only a solo couple with no challenge is ever removed;
-- anything else is rejected.
--
-- `for update` on the invite row serializes concurrent redemption attempts
-- of the same code; enforce_couple_max_two_members (003) is a second,
-- independent backstop against a couple ever exceeding 2 members.
create or replace function join_couple_by_code(p_code text)
returns table (couple_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite couple_invites%rowtype;
  v_own_couple_id uuid;
  v_challenge_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_invite
  from couple_invites
  where couple_invites.code = normalize_invite_code(p_code)
  for update;

  if not found then
    raise exception 'Invalid invite code';
  end if;

  if v_invite.created_by = auth.uid() then
    raise exception 'You cannot join your own invite';
  end if;

  if v_invite.used_by is not null then
    raise exception 'This invite has already been used';
  end if;

  if v_invite.expires_at <= now() then
    raise exception 'This invite has expired';
  end if;

  select cm.couple_id into v_own_couple_id from couple_members cm where cm.user_id = auth.uid();

  if v_own_couple_id is not null then
    if (select count(*) from couple_members cm where cm.couple_id = v_own_couple_id) > 1
       or exists (select 1 from challenges ch where ch.couple_id = v_own_couple_id) then
      raise exception 'You are already in a couple';
    end if;

    -- Cascades to the placeholder couple's membership row and invites.
    delete from couples where id = v_own_couple_id;
  end if;

  insert into couple_members (couple_id, user_id) values (v_invite.couple_id, auth.uid());

  update couple_invites set used_by = auth.uid(), used_at = now() where id = v_invite.id;

  -- Qualified because `returns table (couple_id)` makes couple_id an OUT parameter.
  if not exists (
    select 1 from challenges where challenges.couple_id = v_invite.couple_id and status = 'active'
  ) then
    insert into challenges (couple_id, start_date)
    values (v_invite.couple_id, current_date)
    returning id into v_challenge_id;

    insert into challenge_participants (challenge_id, user_id)
    select v_challenge_id, cm.user_id
    from couple_members cm
    where cm.couple_id = v_invite.couple_id;
  end if;

  return query select v_invite.couple_id;
end;
$$;

revoke execute on function join_couple_by_code(text) from public;
grant execute on function join_couple_by_code(text) to authenticated;
