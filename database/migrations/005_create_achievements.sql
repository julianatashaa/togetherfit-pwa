-- Catalog of possible achievements. code is a stable, human-readable
-- identifier the frontend already keys off of (see AchievementBadge).
create table achievements (
  code text primary key,
  name text not null,
  description text,
  icon text,
  created_at timestamptz not null default now()
);

alter table achievements enable row level security;

create policy "achievements_select_all"
  on achievements for select
  to authenticated
  using (true);

-- No insert/update/delete policy for the authenticated role: managed via
-- migrations or the service role only.

insert into achievements (code, name, description, icon)
values
  ('first_week', 'First week completed', 'Complete your first weekly check-in.', 'flag'),
  ('5kg_lost', '5kg lost', 'Lose a total of 5kg from your starting weight.', 'monitor_weight'),
  ('10_checkins', '10 successful check-ins', 'Pass 10 weekly check-ins.', 'verified');
