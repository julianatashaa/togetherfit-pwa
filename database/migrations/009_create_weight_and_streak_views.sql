-- security_invoker = true is required on both views: Postgres views run
-- with the view *owner's* privileges by default, which would silently
-- bypass the underlying tables' RLS policies. Without this option, any
-- authenticated user could read every couple's data through the view
-- regardless of weight_checkins' own policies.

-- previous_weight_kg/weight_difference_kg are display-only convenience
-- columns computed via lag(), not frozen columns like status/target -- they
-- don't depend on any externally-mutable setting (unlike weekly_target_kg),
-- so there's no retroactive-change risk in deriving them live. (Editing
-- history is impossible anyway: weight_checkins has no update/delete policy.)
create view weight_checkins_with_status
with (security_invoker = true) as
select
  c.id,
  c.challenge_id,
  c.user_id,
  c.check_in_date,
  c.weight_kg,
  coalesce(
    lag(c.weight_kg) over (partition by c.challenge_id, c.user_id order by c.check_in_date),
    p.starting_weight_kg
  ) as previous_weight_kg,
  c.weight_kg - coalesce(
    lag(c.weight_kg) over (partition by c.challenge_id, c.user_id order by c.check_in_date),
    p.starting_weight_kg
  ) as weight_difference_kg,
  c.target_weight_loss_kg,
  c.status
from weight_checkins c
join profiles p on p.id = c.user_id;

-- Per (challenge, user): total passed weeks, and the current trailing
-- consecutive-failed streak (0 if the most recent check-in passed, or
-- there are no check-ins yet). Uses the classic "gaps and islands"
-- technique: two row_number()s (overall, and within each status run) --
-- their difference is constant within one consecutive run of the same
-- status, which groups each run into an "island".
create view challenge_streaks
with (security_invoker = true) as
with ordered as (
  select
    challenge_id,
    user_id,
    check_in_date,
    status,
    row_number() over (partition by challenge_id, user_id order by check_in_date)
      - row_number() over (partition by challenge_id, user_id, status order by check_in_date)
      as island_id
  from weight_checkins
),
failed_islands as (
  select challenge_id, user_id, island_id, count(*) as run_length, max(check_in_date) as island_end_date
  from ordered
  where status = 'failed'
  group by challenge_id, user_id, island_id
),
latest_per_user as (
  select challenge_id, user_id, max(check_in_date) as last_check_in_date
  from weight_checkins
  group by challenge_id, user_id
)
select
  l.challenge_id,
  l.user_id,
  l.last_check_in_date,
  (
    select count(*) from weight_checkins w
    where w.challenge_id = l.challenge_id and w.user_id = l.user_id and w.status = 'passed'
  ) as successful_weeks,
  coalesce(fi.run_length, 0) as failed_streak,
  coalesce(
    (
      select cl.level from consequence_levels cl
      where cl.level <= coalesce(fi.run_length, 0)
      order by cl.level desc
      limit 1
    ),
    0
  ) as consequence_level
from latest_per_user l
left join failed_islands fi
  on fi.challenge_id = l.challenge_id
  and fi.user_id = l.user_id
  and fi.island_end_date = l.last_check_in_date;
