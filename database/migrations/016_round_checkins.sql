-- Check-ins tied to rounds, start-weight baselines, local-time round
-- boundaries, and round evaluation (pass/fail).
--
-- Rules (product decisions, Nov 2026):
-- * Each couple has ONE time zone (default Asia/Kuala_Lumpur), set once.
--   Nothing in the app overwrites it; a settings option can come later.
-- * A round ends at 23:59:59 local time on the same weekday one week later
--   (weekly) or the same date one month later (monthly). E.g. Setuju on
--   Wed 25 Nov 15:00 MYT -> ends Wed 2 Dec 23:59:59 MYT.
-- * End check-in window: the round's last local day (weekly) or its last
--   3 local days (monthly), until ends_at. One end check-in per partner per
--   round; it can be corrected until the round ends.
-- * Each partner's pass/fail compares their END weigh-in against their
--   START weigh-in for this round (not some older weigh-in):
--     - When the round starts, a weigh-in from the 48h before is reused
--       as the start weight automatically.
--     - Otherwise the partner records one (prompted in the app). It can be
--       corrected during the round's first 24h, then it is locked.
--     - If there is still none at end check-in, their latest weigh-in from
--       the 7 days before the round started is used. Failing that, they must
--       record a start weight before the end check-in is accepted. Nobody
--       is auto-failed for a missing start weight.
-- * Team result: passed only if BOTH partners checked in and BOTH lost at
--   least target_kg. A missing end check-in counts as a fail.
--
-- Evaluation runs in evaluate_round_if_due(), reached two ways:
--   1. evaluate_my_rounds(), which the app calls whenever the dashboard /
--      round / check-in screens load. Always on, any Supabase plan.
--   2. Optionally evaluate_due_rounds() on a pg_cron schedule (see
--      database/optional/cron_evaluate_rounds.sql -- NOT enabled by this
--      migration), so rounds also close when nobody opens the app.
-- Both are idempotent and lock the round row, so running them repeatedly
-- or concurrently is harmless.
--
-- Old weight_checkins (008) is left untouched; its rows still count as
-- "earlier weigh-ins" for the reuse/fallback rules.

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

alter table couples
  add column if not exists timezone text not null default 'Asia/Kuala_Lumpur';

alter table rounds
  add column if not exists checkin_opens_at timestamptz;

alter table round_partners
  add column if not exists result text check (result in ('passed', 'failed', 'missed'));

create table round_weigh_ins (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references rounds (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  kind text not null check (kind in ('start', 'end')),
  weight_kg numeric(5, 2) not null check (weight_kg between 20 and 400),
  -- entered: typed in for this round; reused: weigh-in from <=48h before
  -- the start, applied automatically; fallback: weigh-in from <=7 days
  -- before the start, applied at end check-in because none was recorded.
  source text not null default 'entered' check (source in ('entered', 'reused', 'fallback')),
  -- When the weight was actually measured (for reused/fallback: the
  -- original weigh-in's time).
  weighed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (round_id, user_id, kind)
);

create index round_weigh_ins_user_weighed_idx on round_weigh_ins (user_id, weighed_at desc);

alter table round_weigh_ins enable row level security;

create policy "round_weigh_ins_select_couple_members"
  on round_weigh_ins for select
  using (
    exists (
      select 1 from rounds r
      where r.id = round_weigh_ins.round_id
        and is_member_of_couple(r.couple_id)
    )
  );

-- No insert/update/delete policy: written only by the functions below.

-- ---------------------------------------------------------------------------
-- Helpers (internal)
-- ---------------------------------------------------------------------------

-- A user's most recent weigh-in strictly before p_before, from either the
-- round weigh-ins or the legacy weekly check-ins.
create or replace function latest_weigh_in(p_user_id uuid, p_before timestamptz)
returns table (weight_kg numeric, weighed_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select w.weight_kg, w.weighed_at
  from (
    select rw.weight_kg, rw.weighed_at
    from round_weigh_ins rw
    where rw.user_id = p_user_id and rw.weighed_at < p_before
    union all
    select wc.weight_kg, wc.created_at
    from weight_checkins wc
    where wc.user_id = p_user_id and wc.created_at < p_before
  ) w
  order by w.weighed_at desc
  limit 1
$$;

revoke execute on function latest_weigh_in(uuid, timestamptz) from public, anon, authenticated;

-- Locks and returns a round the caller belongs to, or raises.
create or replace function lock_my_round(p_round_id uuid)
returns rounds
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

  return v_round;
end;
$$;

revoke execute on function lock_my_round(uuid) from public, anon, authenticated;

-- Closes one round if its end has passed. Safe to call any number of times.
create or replace function evaluate_round_if_due(p_round_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
  v_all_passed boolean;
begin
  -- skip locked: if another call is already evaluating it, let that one.
  select * into v_round from rounds where id = p_round_id for update skip locked;

  if not found or v_round.status <> 'active' or v_round.ends_at > now() then
    return false;
  end if;

  -- missed: no end check-in. passed: lost at least the target since their
  -- start weight. (An end check-in always has a start weight -- see
  -- submit_end_checkin -- so the coalesce is only a backstop.)
  with w as (
    select
      rp.user_id,
      (select weight_kg from round_weigh_ins
        where round_id = rp.round_id and user_id = rp.user_id and kind = 'start') as start_kg,
      (select weight_kg from round_weigh_ins
        where round_id = rp.round_id and user_id = rp.user_id and kind = 'end') as end_kg
    from round_partners rp
    where rp.round_id = p_round_id
  )
  update round_partners rp
  set result = case
    when w.end_kg is null then 'missed'
    when coalesce(w.start_kg - w.end_kg >= v_round.target_kg, false) then 'passed'
    else 'failed'
  end
  from w
  where rp.round_id = p_round_id and rp.user_id = w.user_id;

  select bool_and(result = 'passed') into v_all_passed from round_partners where round_id = p_round_id;

  update rounds
  set status = case when v_all_passed then 'passed' else 'failed' end,
      evaluated_at = now(),
      updated_at = now()
  where id = p_round_id;

  return true;
end;
$$;

revoke execute on function evaluate_round_if_due(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Round start: local-time end, check-in window, auto-reused start weights.
-- Replaces 015's accept_round (same signature and checks).
-- ---------------------------------------------------------------------------

create or replace function accept_round(p_round_id uuid, p_version int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
  v_tz text;
  v_now timestamptz := now();
  v_start_local date;
  v_end_local date;
  v_ends_at timestamptz;
  v_opens_at timestamptz;
begin
  v_round := lock_my_round(p_round_id);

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

  if exists (select 1 from round_partners where round_id = p_round_id and agreed_at is null) then
    return;
  end if;

  select timezone into v_tz from couples where id = v_round.couple_id;

  v_start_local := (v_now at time zone v_tz)::date;
  v_end_local := case
    when v_round.period = 'weekly' then v_start_local + 7
    else (v_start_local + interval '1 month')::date
  end;
  v_ends_at := (v_end_local + time '23:59:59') at time zone v_tz;
  v_opens_at := (case when v_round.period = 'weekly' then v_end_local else v_end_local - 2 end)::timestamp
                at time zone v_tz;

  update rounds
  set status = 'active',
      starts_at = v_now,
      ends_at = v_ends_at,
      checkin_opens_at = v_opens_at,
      updated_at = v_now
  where id = p_round_id;

  -- Reuse a weigh-in from the 48h before the start as each partner's
  -- start weight, so back-to-back rounds need no extra weigh-in.
  insert into round_weigh_ins (round_id, user_id, kind, weight_kg, source, weighed_at)
  select p_round_id, rp.user_id, 'start', l.weight_kg, 'reused', l.weighed_at
  from round_partners rp
  cross join lateral latest_weigh_in(rp.user_id, v_now + interval '1 second') l
  where rp.round_id = p_round_id
    and l.weighed_at >= v_now - interval '48 hours';
end;
$$;

-- ---------------------------------------------------------------------------
-- Client-callable
-- ---------------------------------------------------------------------------

-- The caller's latest weigh-in before a moment (default: now). Used to
-- prefill weight inputs and to tell whether the 7-day fallback applies.
create or replace function my_latest_weigh_in(p_before timestamptz default now())
returns table (weight_kg numeric, weighed_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  return query select * from latest_weigh_in(auth.uid(), p_before);
end;
$$;

-- Records (or, during the first 24h, corrects) the caller's start weight.
create or replace function record_start_weight(p_round_id uuid, p_weight_kg numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
  v_existing round_weigh_ins%rowtype;
begin
  v_round := lock_my_round(p_round_id);

  if v_round.status <> 'active' then
    raise exception 'Start weights can only be recorded while the round is running';
  end if;

  if p_weight_kg is null or p_weight_kg < 20 or p_weight_kg > 400 then
    raise exception 'Enter a realistic weight in kg';
  end if;

  if exists (
    select 1 from round_weigh_ins
    where round_id = p_round_id and user_id = auth.uid() and kind = 'end'
  ) then
    raise exception 'You already checked in for this round, so your start weight is locked';
  end if;

  select * into v_existing
  from round_weigh_ins
  where round_id = p_round_id and user_id = auth.uid() and kind = 'start';

  if found then
    if now() > v_round.starts_at + interval '24 hours' then
      raise exception 'Your start weight can only be changed during the first 24 hours of the round';
    end if;

    update round_weigh_ins
    set weight_kg = round(p_weight_kg, 2), source = 'entered', weighed_at = now(), updated_at = now()
    where id = v_existing.id;
  else
    insert into round_weigh_ins (round_id, user_id, kind, weight_kg, source)
    values (p_round_id, auth.uid(), 'start', round(p_weight_kg, 2), 'entered');
  end if;
end;
$$;

-- The end-of-round check-in. Allowed inside the check-in window; can be
-- corrected until the round ends.
create or replace function submit_end_checkin(p_round_id uuid, p_weight_kg numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
  v_fallback record;
begin
  v_round := lock_my_round(p_round_id);

  if v_round.status <> 'active' then
    raise exception 'This round is not running';
  end if;

  if now() < v_round.checkin_opens_at then
    raise exception 'Check-in has not opened yet';
  end if;

  if now() > v_round.ends_at then
    raise exception 'This round has ended';
  end if;

  if p_weight_kg is null or p_weight_kg < 20 or p_weight_kg > 400 then
    raise exception 'Enter a realistic weight in kg';
  end if;

  if not exists (
    select 1 from round_weigh_ins
    where round_id = p_round_id and user_id = auth.uid() and kind = 'start'
  ) then
    select * into v_fallback from latest_weigh_in(auth.uid(), v_round.starts_at);

    if v_fallback.weighed_at is not null and v_fallback.weighed_at >= v_round.starts_at - interval '7 days' then
      insert into round_weigh_ins (round_id, user_id, kind, weight_kg, source, weighed_at)
      values (p_round_id, auth.uid(), 'start', v_fallback.weight_kg, 'fallback', v_fallback.weighed_at);
    else
      raise exception 'Record your start weight for this round first';
    end if;
  end if;

  insert into round_weigh_ins (round_id, user_id, kind, weight_kg, source)
  values (p_round_id, auth.uid(), 'end', round(p_weight_kg, 2), 'entered')
  on conflict (round_id, user_id, kind)
  do update set weight_kg = excluded.weight_kg, weighed_at = now(), updated_at = now();
end;
$$;

-- Closes the caller's couple's rounds whose end has passed. Called by the
-- app on load. Returns how many rounds were closed.
create or replace function evaluate_my_rounds()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_id uuid;
  v_count int := 0;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  for v_round_id in
    select r.id from rounds r
    join couple_members cm on cm.couple_id = r.couple_id and cm.user_id = auth.uid()
    where r.status = 'active' and r.ends_at <= now()
  loop
    if evaluate_round_if_due(v_round_id) then
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

-- Closes every couple's due rounds. For pg_cron (runs as postgres); not
-- callable by app users.
create or replace function evaluate_due_rounds()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_id uuid;
  v_count int := 0;
begin
  for v_round_id in
    select id from rounds where status = 'active' and ends_at <= now()
  loop
    if evaluate_round_if_due(v_round_id) then
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

revoke execute on function evaluate_due_rounds() from public, anon, authenticated;

revoke execute on function my_latest_weigh_in(timestamptz) from public, anon;
revoke execute on function record_start_weight(uuid, numeric) from public, anon;
revoke execute on function submit_end_checkin(uuid, numeric) from public, anon;
revoke execute on function evaluate_my_rounds() from public, anon;
grant execute on function my_latest_weigh_in(timestamptz) to authenticated;
grant execute on function record_start_weight(uuid, numeric) to authenticated;
grant execute on function submit_end_checkin(uuid, numeric) to authenticated;
grant execute on function evaluate_my_rounds() to authenticated;
