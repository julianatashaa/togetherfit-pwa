-- One weight timeline per user, for the dashboard, history and charts.
--
-- Weight data lives in three places; this read-only view combines them
-- without moving or copying anything:
--   onboarding  -- profiles.starting_weight_kg (at profile creation): the
--                  origin point for progress and charts
--   weekly      -- weight_checkins (008), the old Thursday check-ins. No
--                  longer written to since 016, kept as history.
--   round_start / round_end -- round_weigh_ins (016) that were actually
--                  typed in. 'reused' and 'fallback' rows are excluded:
--                  they are copies of an earlier weigh-in that is already
--                  on the timeline, so including them would double points.
--
-- security_invoker = true is REQUIRED: by default a view runs with its
-- owner's privileges and would bypass the RLS policies on profiles,
-- weight_checkins and round_weigh_ins. With it, each underlying table's
-- own policy applies to the caller, so a user sees exactly their own and
-- their partner's weigh-ins, and nobody else's. No new policies needed.
--
-- New kinds of weigh-in (e.g. daily weigh-ins between rounds) should be a
-- new table UNIONed in here, so every reader keeps working unchanged.

create or replace view weigh_in_timeline
with (security_invoker = true) as
select
  p.id as user_id,
  p.created_at as weighed_at,
  p.starting_weight_kg as weight_kg,
  'onboarding'::text as kind,
  null::uuid as round_id
from profiles p
where p.starting_weight_kg is not null

union all

select
  wc.user_id,
  wc.created_at,
  wc.weight_kg,
  'weekly'::text,
  null::uuid
from weight_checkins wc

union all

select
  rw.user_id,
  rw.weighed_at,
  rw.weight_kg,
  case rw.kind when 'start' then 'round_start' else 'round_end' end,
  rw.round_id
from round_weigh_ins rw
where rw.source = 'entered';

-- The reuse/fallback rules (016) now read the same timeline, so "a
-- weigh-in" means one thing everywhere. Onboarding weights are excluded
-- here: they're often a historical "where I started" figure, not a fresh
-- weigh-in, so they must not become a round's start weight. Same
-- signature as 016, so callers are unaffected. (Runs as security definer,
-- i.e. as the owner -- the view's invoker -- so it sees both partners'
-- rows, which accept_round needs.)
create or replace function latest_weigh_in(p_user_id uuid, p_before timestamptz)
returns table (weight_kg numeric, weighed_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select t.weight_kg, t.weighed_at
  from weigh_in_timeline t
  where t.user_id = p_user_id
    and t.weighed_at < p_before
    and t.kind <> 'onboarding'
  order by t.weighed_at desc
  limit 1
$$;

revoke execute on function latest_weigh_in(uuid, timestamptz) from public, anon, authenticated;
