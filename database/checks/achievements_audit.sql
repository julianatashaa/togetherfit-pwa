-- READ-ONLY audit: does every user have exactly the achievements the rules
-- in migration 020 say they should? Safe to run on the real project (it only
-- SELECTs). Run in the SQL Editor.
--
-- One row per user. `ok` is false where the expected and actual awards
-- differ. Expected = recomputed from the data, independently of the award
-- functions:
--   first_round  -- partner in the couple's first closed round where
--                   neither partner missed the end check-in
--   ten_passed   -- their couple has passed >= 10 rounds
--   five_kg      -- onboarding weight - latest actual weigh-in >= 5 kg
--
-- Note: five_kg stays unlocked once earned, so if someone's weight later
-- went back up, "has it but no longer expected" is fine -- shown as
-- five_kg_note = 'kept (earned earlier)'.

with people as (
  select p.id as user_id, u.email, p.name, p.starting_weight_kg, cm.couple_id
  from profiles p
  join auth.users u on u.id = p.id
  left join couple_members cm on cm.user_id = p.id
),
first_round as (
  select distinct on (r.couple_id) r.couple_id, r.id as round_id
  from rounds r
  where r.status in ('passed', 'failed')
    and not exists (
      select 1 from round_partners rp
      where rp.round_id = r.id and (rp.result is null or rp.result = 'missed')
    )
  order by r.couple_id, r.evaluated_at, r.created_at
),
passed as (
  select couple_id, count(*) as n from rounds where status = 'passed' group by couple_id
),
latest as (
  select distinct on (user_id) user_id, weight_kg
  from weigh_in_timeline
  where kind <> 'onboarding'
  order by user_id, weighed_at desc
),
audit as (
  select
    pe.email,
    pe.name,
    exists (
      select 1 from first_round f
      join round_partners rp on rp.round_id = f.round_id
      where rp.user_id = pe.user_id
    ) as first_round_expected,
    exists (select 1 from user_achievements ua where ua.user_id = pe.user_id and ua.achievement_code = 'first_week') as first_round_has,
    coalesce((select n from passed where passed.couple_id = pe.couple_id), 0) >= 10 as ten_passed_expected,
    exists (select 1 from user_achievements ua where ua.user_id = pe.user_id and ua.achievement_code = '10_checkins') as ten_passed_has,
    coalesce(pe.starting_weight_kg - l.weight_kg >= 5, false) as five_kg_expected,
    exists (select 1 from user_achievements ua where ua.user_id = pe.user_id and ua.achievement_code = '5kg_lost') as five_kg_has,
    pe.starting_weight_kg as onboarding_kg,
    l.weight_kg as latest_kg,
    coalesce((select n from passed where passed.couple_id = pe.couple_id), 0) as team_rounds_passed
  from people pe
  left join latest l on l.user_id = pe.user_id
)
select
  (first_round_expected = first_round_has
    and ten_passed_expected = ten_passed_has
    and (five_kg_expected = five_kg_has or (five_kg_has and not five_kg_expected))) as ok,
  email,
  name,
  first_round_expected, first_round_has,
  ten_passed_expected, ten_passed_has,
  five_kg_expected, five_kg_has,
  case when five_kg_has and not five_kg_expected then 'kept (earned earlier)' end as five_kg_note,
  onboarding_kg, latest_kg, team_rounds_passed
from audit
order by ok, email;
