-- No unlocked/unlocked_status boolean: a row existing *is* the unlock.
-- "Locked" achievements are the set-difference between achievements and
-- a user's rows here, computed at query time.
create table user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  achievement_code text not null references achievements (code) on delete cascade,
  unlocked_at timestamptz not null default now(),
  unique (user_id, achievement_code)
);

alter table user_achievements enable row level security;

create policy "user_achievements_select_own_or_partner"
  on user_achievements for select
  using (user_id = auth.uid() or is_same_couple(user_id));

-- No insert/update/delete policy for the authenticated role: achievements
-- are granted by server-side/trigger logic (not yet built) based on
-- weight_checkins history, not self-reported by the client.
