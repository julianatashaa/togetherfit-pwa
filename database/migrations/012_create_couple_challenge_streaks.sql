-- Per-person status already exists (challenge_streaks, migration 009).
-- These two views collapse that down to a couple-level result: a week only
-- counts as "successful" if every participant in the challenge checked in
-- AND passed that day. Missing a check-in counts the same as failing it.
create view challenge_weekly_results
with (security_invoker = true) as
with participant_counts as (
  select challenge_id, count(*) as participant_count
  from challenge_participants
  group by challenge_id
),
weekly_pass_counts as (
  select
    challenge_id,
    check_in_date,
    count(*) filter (where status = 'passed') as passed_count,
    count(*) as checkin_count
  from weight_checkins
  group by challenge_id, check_in_date
)
select
  w.challenge_id,
  w.check_in_date,
  case
    when w.checkin_count = pc.participant_count and w.passed_count = pc.participant_count
      then 'passed'
    else 'failed'
  end as status
from weekly_pass_counts w
join participant_counts pc on pc.challenge_id = w.challenge_id;

-- Same gaps-and-islands technique as challenge_streaks (009), applied to
-- couple-level weeks instead of per-user weeks.
create view couple_challenge_streaks
with (security_invoker = true) as
with ordered as (
  select
    challenge_id,
    check_in_date,
    status,
    row_number() over (partition by challenge_id order by check_in_date)
      - row_number() over (partition by challenge_id, status order by check_in_date)
      as island_id
  from challenge_weekly_results
),
failed_islands as (
  select challenge_id, island_id, count(*) as run_length, max(check_in_date) as island_end_date
  from ordered
  where status = 'failed'
  group by challenge_id, island_id
),
latest_per_challenge as (
  select challenge_id, max(check_in_date) as last_check_in_date
  from challenge_weekly_results
  group by challenge_id
)
select
  l.challenge_id,
  l.last_check_in_date,
  (
    select count(*) from challenge_weekly_results w
    where w.challenge_id = l.challenge_id and w.status = 'passed'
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
from latest_per_challenge l
left join failed_islands fi
  on fi.challenge_id = l.challenge_id
  and fi.island_end_date = l.last_check_in_date;
