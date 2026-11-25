-- Rounds: the unit of the couple's challenge. A round is weekly or monthly,
-- has ONE shared weight-loss target for both partners, and a denda
-- (penalty, free text) that both partners owe if the team fails.
--
-- Lifecycle:  proposed --(other partner taps Setuju)--> active --> passed | failed
--
-- * One partner proposes period + target + denda. Their own agreement is
--   recorded at the same time.
-- * The other partner either accepts, or suggests changes. Suggesting
--   changes edits the proposal in place, makes the editor the new
--   proposer, and clears the other partner's agreement -- so it always
--   needs a fresh "Setuju" from whoever didn't write the current version.
-- * When both have agreed the round becomes active: it starts at that
--   moment and ends one week / one calendar month later.
-- * passed/failed are set when a round is evaluated (migration 016+).
--
-- Times are timestamptz (starts_at/ends_at), not plain dates: the database
-- runs in UTC, so a date-only "ends on Thursday" would really end at 07:00
-- in Indonesia. Exact instants also give the dashboard a precise countdown.
--
-- Security model (same as pairing, 014): RLS lets the two partners READ
-- their rounds; there are no insert/update/delete policies at all, so every
-- write goes through the security definer functions below, which enforce
-- the rules RLS can't express column-by-column (only the non-proposer may
-- accept, only a proposal may be edited, etc).

create table rounds (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references couples (id) on delete cascade,
  challenge_id uuid not null references challenges (id) on delete cascade,
  period text not null check (period in ('weekly', 'monthly')),
  target_kg numeric(4, 2) not null check (target_kg > 0 and target_kg <= 20),
  denda text not null check (char_length(btrim(denda)) between 1 and 200),
  status text not null default 'proposed'
    check (status in ('proposed', 'active', 'passed', 'failed')),
  proposed_by uuid not null references profiles (id) on delete cascade,
  -- Bumped on every edit; accept_round() must be given the version the
  -- partner actually looked at, so nobody can "agree" to terms that changed
  -- under them a second ago.
  version int not null default 1,
  starts_at timestamptz,
  ends_at timestamptz,
  evaluated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'proposed') = (starts_at is null)),
  check ((starts_at is null) = (ends_at is null)),
  check (ends_at is null or ends_at > starts_at)
);

-- At most one round in play (being negotiated or running) per couple.
create unique index rounds_one_open_per_couple
  on rounds (couple_id)
  where status in ('proposed', 'active');

create index rounds_couple_created_idx on rounds (couple_id, created_at desc);

alter table rounds enable row level security;

create policy "rounds_select_couple_members"
  on rounds for select
  using (is_member_of_couple(couple_id));

-- Per-partner state for a round: when they agreed, and (if the team
-- failed) when they marked their denda as done.
create table round_partners (
  round_id uuid not null references rounds (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  agreed_at timestamptz,
  denda_done_at timestamptz,
  primary key (round_id, user_id)
);

alter table round_partners enable row level security;

create policy "round_partners_select_couple_members"
  on round_partners for select
  using (
    exists (
      select 1 from rounds r
      where r.id = round_partners.round_id
        and is_member_of_couple(r.couple_id)
    )
  );

-- No insert/update/delete policy on either table for the authenticated
-- role: all writes go through the functions below.

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

-- The caller's couple, only if it is complete (2 members). Raises otherwise.
create or replace function require_full_couple()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_couple_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select couple_id into v_couple_id from couple_members where user_id = auth.uid();

  if v_couple_id is null
     or (select count(*) from couple_members where couple_id = v_couple_id) < 2 then
    raise exception 'You need to be paired with a partner first';
  end if;

  return v_couple_id;
end;
$$;

-- Friendly validation messages (the table checks above are the backstop).
create or replace function validate_round_settings(p_period text, p_target_kg numeric, p_denda text)
returns void
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_period is null or p_period not in ('weekly', 'monthly') then
    raise exception 'Choose weekly or monthly';
  end if;

  if p_target_kg is null or p_target_kg <= 0 then
    raise exception 'The target must be more than 0 kg';
  end if;

  if p_target_kg > 20 then
    raise exception 'The target can be at most 20 kg';
  end if;

  if p_denda is null or char_length(btrim(p_denda)) = 0 then
    raise exception 'Write a denda for the round';
  end if;

  if char_length(btrim(p_denda)) > 200 then
    raise exception 'Keep the denda under 200 characters';
  end if;
end;
$$;

revoke execute on function require_full_couple() from public, anon, authenticated;
revoke execute on function validate_round_settings(text, numeric, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Client-callable functions
-- ---------------------------------------------------------------------------

-- Proposes the couple's next round. Fails if a round is already being
-- negotiated or running. Returns the new round's id.
create or replace function propose_round(p_period text, p_target_kg numeric, p_denda text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_couple_id uuid;
  v_challenge_id uuid;
  v_round_id uuid;
begin
  v_couple_id := require_full_couple();
  perform validate_round_settings(p_period, p_target_kg, p_denda);

  select id into v_challenge_id
  from challenges
  where couple_id = v_couple_id and status = 'active'
  order by created_at desc
  limit 1;

  if v_challenge_id is null then
    raise exception 'Your couple has no active challenge';
  end if;

  begin
    insert into rounds (couple_id, challenge_id, period, target_kg, denda, proposed_by)
    values (v_couple_id, v_challenge_id, p_period, round(p_target_kg, 2), btrim(p_denda), auth.uid())
    returning id into v_round_id;
  exception when unique_violation then
    raise exception 'There is already a round in progress or waiting for agreement';
  end;

  insert into round_partners (round_id, user_id, agreed_at)
  select v_round_id, cm.user_id, case when cm.user_id = auth.uid() then now() end
  from couple_members cm
  where cm.couple_id = v_couple_id;

  return v_round_id;
end;
$$;

-- "Suggest changes" (or the proposer revising their own proposal): rewrites
-- the terms of a still-proposed round. The caller becomes the proposer,
-- their agreement is recorded, and the partner's agreement is cleared.
create or replace function update_round_proposal(
  p_round_id uuid,
  p_period text,
  p_target_kg numeric,
  p_denda text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_round from rounds where id = p_round_id for update;

  if not found or not is_member_of_couple(v_round.couple_id) then
    raise exception 'Round not found';
  end if;

  if v_round.status <> 'proposed' then
    raise exception 'This round has already started and can no longer be changed';
  end if;

  perform validate_round_settings(p_period, p_target_kg, p_denda);

  update rounds
  set period = p_period,
      target_kg = round(p_target_kg, 2),
      denda = btrim(p_denda),
      proposed_by = auth.uid(),
      version = version + 1,
      updated_at = now()
  where id = p_round_id;

  update round_partners
  set agreed_at = case when user_id = auth.uid() then now() end
  where round_id = p_round_id;
end;
$$;

-- "Setuju": the non-proposer agrees to the exact version they were shown.
-- When everyone has agreed, the round starts now.
create or replace function accept_round(p_round_id uuid, p_version int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_round from rounds where id = p_round_id for update;

  if not found or not is_member_of_couple(v_round.couple_id) then
    raise exception 'Round not found';
  end if;

  if v_round.status <> 'proposed' then
    raise exception 'This round is no longer waiting for agreement';
  end if;

  if v_round.proposed_by = auth.uid() then
    raise exception 'You proposed this round -- your partner needs to agree to it';
  end if;

  if v_round.version <> p_version then
    raise exception 'Your partner just changed the proposal. Please review it again.';
  end if;

  update round_partners
  set agreed_at = v_now
  where round_id = p_round_id and user_id = auth.uid();

  if not exists (
    select 1 from round_partners where round_id = p_round_id and agreed_at is null
  ) then
    update rounds
    set status = 'active',
        starts_at = v_now,
        ends_at = v_now + case when v_round.period = 'weekly' then interval '7 days' else interval '1 month' end,
        updated_at = v_now
    where id = p_round_id;
  end if;
end;
$$;

revoke execute on function propose_round(text, numeric, text) from public, anon;
revoke execute on function update_round_proposal(uuid, text, numeric, text) from public, anon;
revoke execute on function accept_round(uuid, int) from public, anon;
grant execute on function propose_round(text, numeric, text) to authenticated;
grant execute on function update_round_proposal(uuid, text, numeric, text) to authenticated;
grant execute on function accept_round(uuid, int) to authenticated;
