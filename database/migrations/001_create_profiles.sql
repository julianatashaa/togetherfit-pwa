-- Extends auth.users with app-specific profile data. Never duplicates
-- auth fields (email, password) that already live on auth.users.
create extension if not exists pgcrypto;

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  avatar_url text,
  starting_weight_kg numeric(5, 2),
  goal_weight_kg numeric(5, 2),
  created_at timestamptz not null default now()
);

alter table profiles enable row level security;

-- Partner visibility is added once couple_members exists
-- (see 003_create_couple_members.sql, which replaces this policy).
create policy "profiles_select_own"
  on profiles for select
  using (id = auth.uid());

create policy "profiles_insert_own"
  on profiles for insert
  with check (id = auth.uid());

create policy "profiles_update_own"
  on profiles for update
  using (id = auth.uid());
