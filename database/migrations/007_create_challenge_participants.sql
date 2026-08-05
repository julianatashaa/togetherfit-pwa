-- Membership: which profiles are checking in for a given challenge.
-- Kept separate from challenges/couples so a couple can run multiple
-- challenges over time (restarts, seasons) without reshaping this table.
create table challenge_participants (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references challenges (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (challenge_id, user_id)
);

alter table challenge_participants enable row level security;

create policy "challenge_participants_select_own_or_partner"
  on challenge_participants for select
  using (user_id = auth.uid() or is_same_couple(user_id));

-- No insert/update/delete policy yet -- see note in 006_create_challenges.sql.
