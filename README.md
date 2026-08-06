# TogetherFit

A couples weight-loss challenge PWA, built with Quasar (Vue 3) and Supabase.

## Status

- **Phase 1** — Quasar PWA scaffold, Supabase-backed auth, protected routing. Done.
- **Phase 1.5** — Dashboard UI built against mock data (design system, presentational components). Done.
- **Phase 2** — Database schema designed and migrated (13 SQL files in `database/migrations/`). Done.
- **Phase 3** — Wiring the UI to real Supabase data, section by section:
  - Supabase project setup — done
  - Authentication (sign up / log in / log out / session persistence) — done
  - Profile onboarding — done (profile row is created server-side by a trigger on signup; onboarding fills it in)
- **Phase 4** — Dashboard integration (real data, no mocks) and the weekly weight check-in flow. Done.
- **Not built yet** (deliberately deferred): couple invite/pairing UI, achievement auto-unlocking, habits, motivation messages, notifications.

Because there's no invite flow yet, pairing two users into a couple and starting a challenge currently requires running a one-time SQL script by hand (see [Pairing two users into a couple](#pairing-two-users-into-a-couple-manual-for-now) below).

## Project structure

```
frontend/            Quasar PWA -- the actual app (talks to Supabase directly)
backend/              Express stub -- not used by any current feature
database/migrations/  Numbered SQL migrations, apply in order
shared/types/         TypeScript types shared conceptually across frontend/backend
```

## Prerequisites

- Node.js (18+) and npm
- A [Supabase](https://supabase.com) account (free tier is enough)

## 1. Set up Supabase

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard). Save the database password it gives you.
2. **Authentication → Providers → Email**: confirm Email is enabled, and turn **off** "Confirm email" (sign-up should log the user in immediately rather than waiting on an email link).
3. **Authentication → URL Configuration**: set **Site URL** to `http://localhost:8080` (the frontend dev server's port).
4. **SQL Editor → New Query**: paste and run every file in `database/migrations/`, **in numeric order, 001 through 013**. Check for a success message before moving to the next one — migration `003` depends on `001` having already run (it drops and recreates a policy from it), and `013` depends on `001`'s `profiles_insert_own` policy existing (it drops it).
   - This also creates the `avatars` Storage bucket (migration `011`) — no separate manual step needed for that.
5. **Project Settings → API**: copy the **Project URL** and **anon public** key for the next step.

## 2. Run the frontend

```bash
cd frontend
cp .env.example .env
```

Edit `.env` and fill in the values from step 1:

```
VITE_SUPABASE_URL=<your project URL>
VITE_SUPABASE_ANON_KEY=<your anon public key>
VITE_API_BASE_URL=http://localhost:8080
```

Then:

```bash
npm install
npm run dev
```

The app runs at `http://localhost:8080`. Other useful scripts:

```bash
npm run typecheck   # tsc --noEmit
npm run build       # production build (quasar build), output in frontend/dist/spa
```

## 3. Use the app

1. Go to `http://localhost:8080/signup` and create an account (real email format required, but nothing gets sent since email confirmation is off).
2. You'll land on `/onboarding` automatically — fill in name, starting weight, goal weight, and optionally an avatar.
3. After saving, you land on `/dashboard`. Since you're not paired with anyone yet, it'll show an empty state instead of weight-progress cards — that's expected until you complete the next step.
4. Once paired (see below) and an active challenge exists, a "Check in this week" button appears on the dashboard, linking to `/check-in`. Check-ins are weekly (one per Thursday-anchored week) — submitting again before the next window just shows an "already checked in" state instead of a form.

## Pairing two users into a couple (manual, for now)

Repeat the signup + onboarding steps above for a second account. Once both accounts exist, run this in the Supabase SQL Editor (replace the two emails with the real ones used):

```sql
do $$
declare
  v_julia_id uuid;
  v_hann_id uuid;
  v_couple_id uuid;
  v_challenge_id uuid;
begin
  select id into v_julia_id from auth.users where email = 'julia@example.com';
  select id into v_hann_id from auth.users where email = 'hann@example.com';

  if v_julia_id is null or v_hann_id is null then
    raise exception 'Could not find both users by email -- check they have signed up first.';
  end if;

  insert into couples (name) values ('Julia & Hann') returning id into v_couple_id;

  insert into couple_members (couple_id, user_id) values
    (v_couple_id, v_julia_id),
    (v_couple_id, v_hann_id);

  insert into challenges (couple_id, weekly_target_kg, start_date, status)
  values (v_couple_id, 0.5, current_date, 'active')
  returning id into v_challenge_id;

  insert into challenge_participants (challenge_id, user_id) values
    (v_challenge_id, v_julia_id),
    (v_challenge_id, v_hann_id);
end $$;
```

After this, both accounts' dashboards will show each other's weight-progress cards, a shared challenge streak, and the next Thursday check-in countdown.

## Backend

`backend/` is currently an unused Express stub — no current feature calls it (Supabase Auth and all data access happen directly from the frontend). It's kept for future API/migration work. If you want to run it anyway:

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

## Notes

- Supabase Auth and all data access happen directly in the frontend.
- RLS is enabled on every table; most write access (creating couples, challenges, weight check-ins beyond what's built so far) is intentionally locked down until the corresponding feature is built.
