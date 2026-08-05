-- Append-only weekly check-in log. target_weight_loss_kg and status are
-- frozen at insert time (via the trigger below) from whatever
-- challenges.weekly_target_kg is in effect that week, so a later change
-- to the challenge's target never retroactively changes a past week's
-- pass/fail result -- the challenge has real consequences riding on it.
create table weight_checkins (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references challenges (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  check_in_date date not null,
  weight_kg numeric(5, 2) not null,
  target_weight_loss_kg numeric(4, 2) not null,
  status text not null check (status in ('passed', 'failed')),
  created_at timestamptz not null default now(),
  unique (challenge_id, user_id, check_in_date)
);

alter table weight_checkins enable row level security;

create policy "weight_checkins_select_own_or_partner"
  on weight_checkins for select
  using (user_id = auth.uid() or is_same_couple(user_id));

create policy "weight_checkins_insert_own"
  on weight_checkins for insert
  with check (user_id = auth.uid());

-- Deliberately no update/delete policy: this is an audit trail. A wrong
-- entry should get a correcting row, not a silent edit -- once a week is
-- graded 'passed' or 'failed', that result is permanent.

-- Freezes target_weight_loss_kg and status at insert time. Unconditionally
-- overwrites whatever the client sent for these two columns, so a client
-- can never fake a 'passed' result.
create or replace function set_weight_checkin_result()
returns trigger
language plpgsql
as $$
declare
  v_previous_weight numeric(5, 2);
  v_target numeric(4, 2);
begin
  select weekly_target_kg into v_target
  from challenges
  where id = new.challenge_id;

  if v_target is null then
    raise exception 'Challenge % not found', new.challenge_id;
  end if;

  new.target_weight_loss_kg := v_target;

  -- Most recent prior check-in for this user+challenge, chronologically
  -- (not by insertion order, so an out-of-order backdated insert still
  -- finds the right baseline for itself).
  select weight_kg into v_previous_weight
  from weight_checkins
  where challenge_id = new.challenge_id
    and user_id = new.user_id
    and check_in_date < new.check_in_date
  order by check_in_date desc
  limit 1;

  -- First check-in of the challenge: fall back to the user's starting weight.
  if v_previous_weight is null then
    select starting_weight_kg into v_previous_weight
    from profiles
    where id = new.user_id;
  end if;

  if v_previous_weight is null then
    raise exception
      'Cannot determine a baseline weight for user % (no prior check-in and no starting_weight_kg set)',
      new.user_id;
  end if;

  new.status := case
    when (v_previous_weight - new.weight_kg) >= v_target then 'passed'
    else 'failed'
  end;

  return new;
end;
$$;

create trigger trg_set_weight_checkin_result
  before insert on weight_checkins
  for each row
  execute function set_weight_checkin_result();
