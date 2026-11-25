-- 1. "Withdraw request": the partner who asked for an in-round penalty
--    change (023) can take it back while it's still pending.
--    * Only the requester, only while pending, only before the check-in
--      window opens (after that it has expired anyway).
--    * The edit is NOT refunded: penalty_edits_used stays as it is.
--    * Recorded in the history as status 'withdrawn' (resolved_at = when;
--      requested_by is who, so responded_by stays null).
--    * Bumps the round version, so the partner's Agree on the withdrawn
--      change is refused even if their screen hadn't caught up.
--
-- 2. Live updates without DELETE events. Supabase Realtime can't check RLS
--    for a deleted row, so DELETE events would go to every subscriber of a
--    table (carrying only primary keys). The app now listens only to
--    INSERT and UPDATE, which ARE checked against RLS. The one delete a
--    partner needs to hear about is a cancelled proposal (023), so
--    cancel_round_proposal now also stamps couples.rounds_changed_at --
--    an UPDATE on the couple's own row, delivered only to its two members
--    (policy couples_select_own, 003). The couples table is published for
--    that.

-- ---------------------------------------------------------------------------
-- 1. Withdraw
-- ---------------------------------------------------------------------------

-- Allow the new status. (Postgres named 023's inline column check
-- round_penalty_changes_status_check.)
alter table round_penalty_changes drop constraint if exists round_penalty_changes_status_check;
alter table round_penalty_changes
  add constraint round_penalty_changes_status_check
  check (status in ('applied', 'pending', 'agreed', 'declined', 'expired', 'withdrawn'));

create or replace function withdraw_penalty_change(p_round_id uuid)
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

  select * into v_change
  from round_penalty_changes
  where round_id = p_round_id and status = 'pending'
  for update;

  if not found then
    raise exception 'There is no penalty change waiting for an answer';
  end if;

  if v_change.requested_by <> auth.uid() then
    raise exception 'Only the partner who asked for this change can withdraw it';
  end if;

  if v_round.status <> 'active' or now() >= v_round.checkin_opens_at then
    raise exception 'This change has already expired: the penalty locked when the check-in window opened';
  end if;

  update round_penalty_changes
  set status = 'withdrawn',
      resolved_at = now()
  where id = v_change.id;

  -- penalty_edits_used deliberately unchanged: withdrawing doesn't refund.
  update rounds
  set version = version + 1,
      updated_at = now()
  where id = p_round_id;
end;
$$;

revoke execute on function withdraw_penalty_change(uuid) from public, anon;
grant execute on function withdraw_penalty_change(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Cancel signal
-- ---------------------------------------------------------------------------

alter table couples add column if not exists rounds_changed_at timestamptz;

-- Replaces 023's version (same signature and checks); adds the stamp.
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

  -- The partner's app hears this UPDATE (RLS-checked) and refetches.
  update couples set rounds_changed_at = now() where id = v_round.couple_id;
end;
$$;

revoke execute on function cancel_round_proposal(uuid) from public, anon;
grant execute on function cancel_round_proposal(uuid) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'No supabase_realtime publication here; skipping Realtime setup';
    return;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'couples'
  ) then
    alter publication supabase_realtime add table public.couples;
  end if;
end
$$;

insert into schema_migrations (version, name) values ('024', '024_withdraw_penalty_change')
on conflict (version) do nothing;
