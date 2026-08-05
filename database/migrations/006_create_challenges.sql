create table challenges (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references couples (id) on delete cascade,
  weekly_target_kg numeric(4, 2) not null default 0.5,
  start_date date not null,
  status text not null default 'active' check (status in ('active', 'paused', 'completed')),
  created_at timestamptz not null default now()
);

alter table challenges enable row level security;

create policy "challenges_select_couple_members"
  on challenges for select
  using (is_member_of_couple(couple_id));

-- No insert/update/delete policy for the authenticated role yet: creating
-- and configuring a challenge is app/admin logic to be designed alongside
-- the couple invite flow, not a raw client insert.
