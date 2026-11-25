-- Records which migrations have been applied to this database, so drift
-- between the repo and a project (e.g. a migration that silently didn't
-- run) is detectable: `cd frontend && npm run check:migrations`.
--
-- Convention from here on: EVERY migration file ends with
--   insert into schema_migrations (version, name) values ('NNN', 'file_name')
--   on conflict (version) do nothing;
-- so running it records itself (and re-running it is harmless).
--
-- Why a table and not the Supabase CLI's migration history: migrations are
-- applied by hand in the SQL Editor, on two projects (real + test). This
-- needs no CLI, no database password on the dev machine, and no renaming of
-- the existing files. Moving to `supabase db push` is worth it once there's
-- an automated deploy pipeline.

create table if not exists schema_migrations (
  version text primary key,
  name text not null,
  applied_at timestamptz not null default now()
);

alter table schema_migrations enable row level security;

-- Readable by anyone holding the anon key, so the checker script can run
-- without logging in. It only lists migration file names, which reveal no
-- more than the API's own schema description already does. Nobody can
-- write through the API (no insert/update/delete policy).
drop policy if exists "schema_migrations_select_all" on schema_migrations;

create policy "schema_migrations_select_all"
  on schema_migrations for select
  to anon, authenticated
  using (true);

-- Backfill 001-018, but only for migrations whose key object actually
-- exists here -- so a partially set-up project isn't marked as complete.
insert into schema_migrations (version, name)
select v.version, v.name
from (
  values
    ('001', '001_create_profiles',                  to_regclass('public.profiles') is not null),
    ('002', '002_create_couples',                   to_regclass('public.couples') is not null),
    ('003', '003_create_couple_members',            to_regclass('public.couple_members') is not null),
    ('004', '004_create_consequence_levels',        to_regclass('public.consequence_levels') is not null),
    ('005', '005_create_achievements',              to_regclass('public.achievements') is not null),
    ('006', '006_create_challenges',                to_regclass('public.challenges') is not null),
    ('007', '007_create_challenge_participants',    to_regclass('public.challenge_participants') is not null),
    ('008', '008_create_weight_checkins',           to_regclass('public.weight_checkins') is not null),
    ('009', '009_create_weight_and_streak_views',   to_regclass('public.challenge_streaks') is not null),
    ('010', '010_create_user_achievements',         to_regclass('public.user_achievements') is not null),
    ('011', '011_create_avatar_storage',            exists (select 1 from storage.buckets where id = 'avatars')),
    ('012', '012_create_couple_challenge_streaks',  to_regclass('public.couple_challenge_streaks') is not null),
    ('013', '013_create_profile_trigger',           to_regprocedure('public.handle_new_user()') is not null),
    ('014', '014_create_couple_pairing',            to_regprocedure('public.generate_invite_code()') is not null),
    ('015', '015_create_rounds',                    to_regclass('public.rounds') is not null),
    ('016', '016_round_checkins',                   to_regclass('public.round_weigh_ins') is not null),
    ('017', '017_denda_done',                       to_regprocedure('public.set_denda_done(uuid, boolean)') is not null),
    ('018', '018_weigh_in_timeline',                to_regclass('public.weigh_in_timeline') is not null)
) as v (version, name, present)
where v.present
on conflict (version) do nothing;

insert into schema_migrations (version, name) values ('019', '019_schema_migrations')
on conflict (version) do nothing;
