-- 1. English user-facing messages. The app no longer shows the Malay word
--    "denda" anywhere; these two functions raised it in error messages the
--    app displays. Same signatures and logic as 015/017 -- only the message
--    text changes. (Table/column/function NAMES stay: denda,
--    denda_done_at, set_denda_done.)
-- 2. Supabase Realtime for the four tables the app watches, so a partner
--    joining, a proposal changing, a check-in and a round closing show up
--    live instead of by polling.
--
-- Realtime and privacy: Supabase Realtime delivers a row change to a
-- subscriber only if that subscriber could SELECT the row under RLS (it
-- evaluates the table's policies with the subscriber's own login). So the
-- existing policies -- couple_members, rounds, round_partners and
-- round_weigh_ins are each readable only by the two partners -- decide who
-- hears about a change, exactly as they decide who can query it. Nothing
-- about who can read what changes here. (DELETE events carry only the
-- primary key, no row data; the app does not rely on them.)

-- ---------------------------------------------------------------------------
-- 1. Messages
-- ---------------------------------------------------------------------------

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
    raise exception 'Write a penalty for the round';
  end if;

  if char_length(btrim(p_denda)) > 200 then
    raise exception 'Keep the penalty under 200 characters';
  end if;
end;
$$;

revoke execute on function validate_round_settings(text, numeric, text) from public, anon, authenticated;

create or replace function set_denda_done(p_round_id uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
begin
  v_round := lock_my_round(p_round_id);

  if v_round.status <> 'failed' then
    raise exception 'There is no penalty to do for this round';
  end if;

  update round_partners
  set denda_done_at = case
    when p_done then coalesce(denda_done_at, now())
    else null
  end
  where round_id = p_round_id and user_id = auth.uid();
end;
$$;

revoke execute on function set_denda_done(uuid, boolean) from public, anon;
grant execute on function set_denda_done(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Realtime (idempotent: only adds tables not already published)
-- ---------------------------------------------------------------------------

do $$
declare
  v_table text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'No supabase_realtime publication here; skipping Realtime setup';
    return;
  end if;

  foreach v_table in array array['couple_members', 'rounds', 'round_partners', 'round_weigh_ins'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end
$$;

insert into schema_migrations (version, name) values ('021', '021_english_messages_and_realtime')
on conflict (version) do nothing;
