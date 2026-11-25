-- Penalty edits: at most 3 per round, shared between both partners
-- (product decision, Nov 2026).
--
-- Rules:
-- * Each round has ONE counter, rounds.penalty_edits_used (0..3), shared by
--   both partners -- 3 edits in total, not 3 each.
-- * The first proposal is not an edit. An edit is any later change to the
--   penalty text, by either partner. During the proposal stage, changing
--   only the target or period doesn't count.
-- * An edit counts as soon as it is submitted, even if it is later declined.
--
-- Proposal stage (status 'proposed'):
-- * update_round_proposal ("Suggest changes" / "Edit proposal") works as
--   before, but a changed penalty uses one edit.
-- * Once all 3 are used, the proposal can't be changed at all any more:
--   the partner who has to respond can only Agree (accept_round) or Cancel
--   (cancel_round_proposal, new).
-- * Cancelling deletes the proposal; a new proposal is a new round with a
--   fresh counter.
--
-- During the round (status 'active'):
-- * request_penalty_change: either partner asks for a new penalty, if edits
--   are left. It uses one edit and becomes a PENDING change; the current
--   penalty stays in force. Only one pending change at a time.
-- * respond_penalty_change: only the OTHER partner agrees or declines.
--   Agreeing replaces the penalty.
-- * Both take the round's version (015's optimistic check), so nobody
--   agrees to a penalty they didn't see, or asks for a change based on a
--   screen that is out of date.
-- * The penalty locks completely when the check-in window opens
--   (checkin_opens_at): no new requests, and a pending one can no longer be
--   answered. evaluate_my_rounds / evaluate_due_rounds mark such leftovers
--   'expired' so the history reads correctly.
--
-- History: every penalty edit is a row in round_penalty_changes (old ->
-- new, who, when, outcome). Proposal-stage edits take effect immediately,
-- so they're stored as 'applied'.
--
-- Security: same model as 015. RLS lets the two partners READ; there are no
-- insert/update/delete policies, so the only way to write is through the
-- security definer functions below. The limits are also table constraints
-- (counter 0..3, edit_number 1..3 unique per round, one pending per round),
-- so even a buggy function couldn't exceed them.

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

alter table rounds
  add column if not exists penalty_edits_used int not null default 0
    check (penalty_edits_used between 0 and 3);

create table if not exists round_penalty_changes (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references rounds (id) on delete cascade,
  -- Copied from the round so Realtime can filter by couple and RLS is a
  -- plain lookup. Always set by the functions below to the round's couple.
  couple_id uuid not null references couples (id) on delete cascade,
  -- Which of the round's 3 edits this is.
  edit_number int not null check (edit_number between 1 and 3),
  stage text not null check (stage in ('proposal', 'round')),
  requested_by uuid not null references profiles (id) on delete cascade,
  old_denda text not null,
  new_denda text not null check (char_length(btrim(new_denda)) between 1 and 200),
  -- applied: proposal-stage edit (took effect at once)
  -- pending -> agreed | declined | expired: in-round request
  status text not null check (status in ('applied', 'pending', 'agreed', 'declined', 'expired')),
  responded_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (round_id, edit_number),
  check ((stage = 'proposal') = (status = 'applied')),
  check ((status = 'pending') = (resolved_at is null))
);

-- One pending change per round.
create unique index if not exists round_penalty_changes_one_pending
  on round_penalty_changes (round_id)
  where status = 'pending';

create index if not exists round_penalty_changes_round_idx
  on round_penalty_changes (round_id, edit_number);

alter table round_penalty_changes enable row level security;

drop policy if exists "round_penalty_changes_select_couple_members" on round_penalty_changes;

create policy "round_penalty_changes_select_couple_members"
  on round_penalty_changes for select
  using (is_member_of_couple(couple_id));

-- No insert/update/delete policy: written only by the functions below.

-- ---------------------------------------------------------------------------
-- Internal helper
-- ---------------------------------------------------------------------------

-- Marks pending changes 'expired' once they can no longer be answered (the
-- check-in window opened, or the round is no longer running). For one
-- couple, or every couple when p_couple_id is null. Returns how many.
create or replace function expire_penalty_changes(p_couple_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  update round_penalty_changes c
  set status = 'expired', resolved_at = now()
  from rounds r
  where c.round_id = r.id
    and c.status = 'pending'
    and (p_couple_id is null or r.couple_id = p_couple_id)
    and (r.status <> 'active' or now() >= r.checkin_opens_at);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function expire_penalty_changes(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Proposal stage
-- ---------------------------------------------------------------------------

-- Replaces 015's version (same signature): a changed penalty uses one of
-- the round's 3 edits; once all 3 are used the proposal is frozen.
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
  v_new_denda text;
begin
  v_round := lock_my_round(p_round_id);

  if v_round.status <> 'proposed' then
    raise exception 'This round has already started and can no longer be changed';
  end if;

  if v_round.penalty_edits_used >= 3 then
    raise exception 'All 3 penalty edits have been used, so this proposal can only be agreed to or cancelled';
  end if;

  perform validate_round_settings(p_period, p_target_kg, p_denda);
  v_new_denda := btrim(p_denda);

  if v_new_denda <> v_round.denda then
    insert into round_penalty_changes
      (round_id, couple_id, edit_number, stage, requested_by, old_denda, new_denda, status, resolved_at)
    values
      (p_round_id, v_round.couple_id, v_round.penalty_edits_used + 1, 'proposal', auth.uid(),
       v_round.denda, v_new_denda, 'applied', now());
  end if;

  update rounds
  set period = p_period,
      target_kg = round(p_target_kg, 2),
      denda = v_new_denda,
      penalty_edits_used = penalty_edits_used + case when v_new_denda <> v_round.denda then 1 else 0 end,
      proposed_by = auth.uid(),
      version = version + 1,
      updated_at = now()
  where id = p_round_id;

  update round_partners
  set agreed_at = case when user_id = auth.uid() then now() end
  where round_id = p_round_id;
end;
$$;

-- Cancel: either partner may withdraw / turn down a proposal that hasn't
-- started. Deletes it (partners and penalty history cascade); the next
-- proposal is a new round with a fresh counter.
create or replace function cancel_round_proposal(p_round_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
begin
  v_round := lock_my_round(p_round_id);

  if v_round.status <> 'proposed' then
    raise exception 'Only a proposal that has not started yet can be cancelled';
  end if;

  delete from rounds where id = p_round_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- During the round
-- ---------------------------------------------------------------------------

-- Ask for a new penalty. Uses one edit immediately (even if it's later
-- declined). p_version: the round version the caller was looking at.
create or replace function request_penalty_change(p_round_id uuid, p_denda text, p_version int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
  v_new_denda text;
begin
  v_round := lock_my_round(p_round_id);

  if v_round.status = 'proposed' then
    raise exception 'This round has not started yet -- use Suggest changes to change its penalty';
  end if;

  if v_round.status <> 'active' then
    raise exception 'This round has ended, so its penalty can no longer be changed';
  end if;

  if now() >= v_round.checkin_opens_at then
    raise exception 'The penalty is locked because the check-in window is open';
  end if;

  if v_round.penalty_edits_used >= 3 then
    raise exception 'All 3 penalty edits for this round have been used, so the penalty is locked';
  end if;

  if exists (select 1 from round_penalty_changes where round_id = p_round_id and status = 'pending') then
    raise exception 'A penalty change is already waiting for an answer';
  end if;

  if v_round.version <> p_version then
    raise exception 'The round just changed. Please review it again.';
  end if;

  perform validate_round_settings(v_round.period, v_round.target_kg, p_denda);
  v_new_denda := btrim(p_denda);

  if v_new_denda = v_round.denda then
    raise exception 'That is already the penalty';
  end if;

  insert into round_penalty_changes
    (round_id, couple_id, edit_number, stage, requested_by, old_denda, new_denda, status)
  values
    (p_round_id, v_round.couple_id, v_round.penalty_edits_used + 1, 'round', auth.uid(),
     v_round.denda, v_new_denda, 'pending');

  update rounds
  set penalty_edits_used = penalty_edits_used + 1,
      version = version + 1,
      updated_at = now()
  where id = p_round_id;
end;
$$;

-- The OTHER partner agrees (p_agree = true: the new penalty replaces the
-- current one) or declines (the current one stays) -- for the exact round
-- version they were shown.
create or replace function respond_penalty_change(p_round_id uuid, p_version int, p_agree boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
  v_change round_penalty_changes%rowtype;
begin
  v_round := lock_my_round(p_round_id);

  if p_agree is null then
    raise exception 'Choose Agree or Decline';
  end if;

  select * into v_change
  from round_penalty_changes
  where round_id = p_round_id and status = 'pending'
  for update;

  if not found then
    raise exception 'There is no penalty change waiting for an answer';
  end if;

  if v_round.status <> 'active' then
    raise exception 'This round has ended, so its penalty can no longer be changed';
  end if;

  if v_change.requested_by = auth.uid() then
    raise exception 'You asked for this change -- your partner needs to answer it';
  end if;

  if now() >= v_round.checkin_opens_at then
    raise exception 'This change expired: the penalty locked when the check-in window opened';
  end if;

  if v_round.version <> p_version then
    raise exception 'The round just changed. Please review it again.';
  end if;

  update round_penalty_changes
  set status = case when p_agree then 'agreed' else 'declined' end,
      responded_by = auth.uid(),
      resolved_at = now()
  where id = v_change.id;

  update rounds
  set denda = case when p_agree then v_change.new_denda else denda end,
      version = version + 1,
      updated_at = now()
  where id = p_round_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Expiry: run alongside round evaluation (replaces 016's versions; same
-- signatures and return values).
-- ---------------------------------------------------------------------------

create or replace function evaluate_my_rounds()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_id uuid;
  v_couple_id uuid;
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

  select couple_id into v_couple_id from couple_members where user_id = auth.uid();
  if v_couple_id is not null then
    perform expire_penalty_changes(v_couple_id);
  end if;

  return v_count;
end;
$$;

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

  perform expire_penalty_changes(null);

  return v_count;
end;
$$;

revoke execute on function evaluate_due_rounds() from public, anon, authenticated;

revoke execute on function update_round_proposal(uuid, text, numeric, text) from public, anon;
revoke execute on function cancel_round_proposal(uuid) from public, anon;
revoke execute on function request_penalty_change(uuid, text, int) from public, anon;
revoke execute on function respond_penalty_change(uuid, int, boolean) from public, anon;
revoke execute on function evaluate_my_rounds() from public, anon;
grant execute on function update_round_proposal(uuid, text, numeric, text) to authenticated;
grant execute on function cancel_round_proposal(uuid) to authenticated;
grant execute on function request_penalty_change(uuid, text, int) to authenticated;
grant execute on function respond_penalty_change(uuid, int, boolean) to authenticated;
grant execute on function evaluate_my_rounds() to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: the partner sees requests and answers live. Privacy is the same
-- as 021: a change is delivered only to someone who can SELECT the row
-- under RLS, i.e. the two partners.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'No supabase_realtime publication here; skipping Realtime setup';
    return;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'round_penalty_changes'
  ) then
    alter publication supabase_realtime add table public.round_penalty_changes;
  end if;
end
$$;

insert into schema_migrations (version, name) values ('023', '023_penalty_edit_limit')
on conflict (version) do nothing;
