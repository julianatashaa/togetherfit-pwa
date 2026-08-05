create table couples (
  id uuid primary key default gen_random_uuid(),
  name text,
  created_at timestamptz not null default now()
);

alter table couples enable row level security;

-- Select policy is added in 003_create_couple_members.sql once
-- is_member_of_couple() exists. No insert/update/delete policy for the
-- authenticated role yet: pairing two users together is an invite/accept
-- flow to be designed in a later phase, so for now couples are created
-- via the service role only.
