-- Achievements awarded from rounds (product decisions, Nov 2026). The
-- per-person user_achievements table (010) stays; a row existing is the
-- unlock. Codes are unchanged so the app needs no changes; names and
-- descriptions are updated to match the new rules:
--
--   first_week  -> "First round completed together": BOTH partners, when the
--                  couple's first round closes with BOTH end check-ins (the
--                  first closed round where neither partner missed; pass or
--                  fail doesn't matter).
--   10_checkins -> "10 rounds passed together": BOTH partners, once the
--                  team has passed 10 rounds.
--   5kg_lost    -> personal: onboarding weight minus latest weight on the
--                  timeline (018) >= 5 kg. Once unlocked it stays unlocked.
--
-- How they're awarded: triggers, so no existing function is rewritten:
--   * a round closing (status active -> passed/failed)  -> couple awards
--   * a round weigh-in saved (start or end)              -> personal award
-- The award functions are idempotent (on conflict do nothing) and are also
-- what the backfill at the bottom runs, so history and future agree.
--
-- unlocked_at for couple awards is when the qualifying round closed
-- (evaluated_at), so backfilled unlocks carry their real date.
--
-- Writes only happen inside these security definer functions; there is
-- still no client insert policy on user_achievements.

update achievements
set name = 'First round completed together',
    description = 'Finish your first round with both of you checking in.'
where code = 'first_week';

update achievements
set name = '10 rounds passed together',
    description = 'Pass 10 rounds as a team.'
where code = '10_checkins';

update achievements
set name = '5kg lost',
    description = 'Lose 5 kg from your onboarding weight.'
where code = '5kg_lost';

-- ---------------------------------------------------------------------------
-- Award functions (internal)
-- ---------------------------------------------------------------------------

create or replace function award_couple_achievements(p_couple_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first record;
  v_tenth record;
begin
  -- First closed round in which every partner has a check-in (none missed).
  select r.id, r.evaluated_at into v_first
  from rounds r
  where r.couple_id = p_couple_id
    and r.status in ('passed', 'failed')
    and not exists (
      select 1 from round_partners rp
      where rp.round_id = r.id and (rp.result is null or rp.result = 'missed')
    )
  order by r.evaluated_at, r.created_at
  limit 1;

  if v_first.id is not null then
    insert into user_achievements (user_id, achievement_code, unlocked_at)
    select rp.user_id, 'first_week', coalesce(v_first.evaluated_at, now())
    from round_partners rp
    where rp.round_id = v_first.id
    on conflict (user_id, achievement_code) do nothing;
  end if;

  -- The team's 10th passed round.
  select r.id, r.evaluated_at into v_tenth
  from rounds r
  where r.couple_id = p_couple_id and r.status = 'passed'
  order by r.evaluated_at, r.created_at
  offset 9
  limit 1;

  if v_tenth.id is not null then
    insert into user_achievements (user_id, achievement_code, unlocked_at)
    select rp.user_id, '10_checkins', coalesce(v_tenth.evaluated_at, now())
    from round_partners rp
    where rp.round_id = v_tenth.id
    on conflict (user_id, achievement_code) do nothing;
  end if;
end;
$$;

create or replace function award_personal_achievements(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start numeric;
  v_latest numeric;
begin
  select starting_weight_kg into v_start from profiles where id = p_user_id;

  -- Latest actual weigh-in (the onboarding point itself never counts: it
  -- is the baseline, and comparing it with itself is always 0).
  select t.weight_kg into v_latest
  from weigh_in_timeline t
  where t.user_id = p_user_id and t.kind <> 'onboarding'
  order by t.weighed_at desc
  limit 1;

  if v_start is not null and v_latest is not null and v_start - v_latest >= 5 then
    insert into user_achievements (user_id, achievement_code)
    values (p_user_id, '5kg_lost')
    on conflict (user_id, achievement_code) do nothing;
  end if;
end;
$$;

revoke execute on function award_couple_achievements(uuid) from public, anon, authenticated;
revoke execute on function award_personal_achievements(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create or replace function trg_round_closed_award()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform award_couple_achievements(new.couple_id);
  return null;
end;
$$;

drop trigger if exists round_closed_award on rounds;

create trigger round_closed_award
  after update of status on rounds
  for each row
  when (old.status = 'active' and new.status in ('passed', 'failed'))
  execute function trg_round_closed_award();

create or replace function trg_weigh_in_award()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform award_personal_achievements(new.user_id);
  return null;
end;
$$;

drop trigger if exists weigh_in_award on round_weigh_ins;

create trigger weigh_in_award
  after insert or update of weight_kg on round_weigh_ins
  for each row
  execute function trg_weigh_in_award();

revoke execute on function trg_round_closed_award() from public, anon, authenticated;
revoke execute on function trg_weigh_in_award() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Backfill: everything that already happened
-- ---------------------------------------------------------------------------

select award_couple_achievements(c.id) from couples c;
select award_personal_achievements(p.id) from profiles p;

insert into schema_migrations (version, name) values ('020', '020_round_achievements')
on conflict (version) do nothing;
