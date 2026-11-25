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
- **Couple pairing** — invite code / invite link flow (`/pair`, `/join/:code`, migration `014`). Done.
- **Not built yet** (deliberately deferred): achievement auto-unlocking, habits, motivation messages, notifications.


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
4. **SQL Editor → New Query**: paste and run every file in `database/migrations/`, **in numeric order, starting at 001**. Check for a success message before moving to the next one — migration `003` depends on `001` having already run (it drops and recreates a policy from it), and `013` depends on `001`'s `profiles_insert_own` policy existing (it drops it).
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
4. To pair, tap **Pair with a partner** on the dashboard: create an invite and send your partner the link (or the 8-character code), or enter a code they sent you. Once paired and an active challenge exists, a "Check in this week" button appears on the dashboard, linking to `/check-in`. Check-ins are weekly (one per Thursday-anchored week) — submitting again before the next window just shows an "already checked in" state instead of a form.

## Pairing two users by hand (optional, for testing)

The app's own invite flow is the normal way to pair. To pair two existing accounts without it, run this in the Supabase SQL Editor (replace the two emails with the real ones used):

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

## Development workflow

### Migrations

- Files live in `database/migrations/`, numbered `NNN_name.sql`, applied **in order** in the Supabase SQL Editor (with nothing selected, so the whole file runs). Never edit a migration that has already been applied — add a new one.
- Since `019`, every migration **ends by recording itself**:
  ```sql
  insert into schema_migrations (version, name) values ('NNN', 'NNN_name')
  on conflict (version) do nothing;
  ```
- Check a project is up to date (read-only):
  ```bash
  cd frontend
  npm run check:migrations            # the app's project (frontend/.env)
  npm run check:migrations -- --test  # the test project
  ```

### Tests

| Command | What it covers | Needs |
|---|---|---|
| `npm run test:db` (repo root) | All migrations in an in-process Postgres: pairing, rounds, check-ins and evaluation, denda, penalty edit limit and withdraw (023, 024), the weight timeline's RLS, migration tracking. Can fast-forward time, so it covers rounds ending. | Nothing (no network, no Docker) |
| `cd frontend && npm run verify:live` | The same RPCs the app calls, against a real **test** Supabase project. | `frontend/.env.test.local` (see below) |
| `cd frontend && npm run typecheck` / `npx vue-tsc --noEmit` / `npm run build` | Types and templates. | Nothing |

**Test Supabase project.** `verify:live` signs up throwaway `tf-verify-…@example.com` accounts, so it runs against a *separate* project and refuses the app's real one (unless `--allow-prod` is passed):

1. Create a second project at [supabase.com/dashboard](https://supabase.com/dashboard) (free tier is fine), with the same Auth settings as in step 1 above (email enabled, "Confirm email" off).
2. Paste **`database/setup_fresh.sql`** into its SQL Editor and run it once — it contains every migration in order (regenerate it with `npm run build:setup-sql` after adding a migration). It refuses to run on a database that already has TogetherFit tables, but still: **never paste it into the real project.** Then check with `npm run check:migrations -- --test`.
3. Copy `frontend/.env.test.example` to `frontend/.env.test.local` and fill in the test project's URL and **anon public** key. The file is git-ignored; never put the service_role key in it.

### Database types

`frontend/src/types/supabase.ts` is generated from the live schema — don't edit it by hand. After each migration:

```bash
cd frontend
npm run gen:types
```

This needs a Supabase personal access token (Account → Access Tokens) in `frontend/.env.local` (git-ignored) as `SUPABASE_ACCESS_TOKEN=…`.

### Secrets

- The frontend bundle may only ever contain the project URL and the **anon** key (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Vite only exposes `VITE_`-prefixed variables, and `quasar.config.js` passes no others, so `SUPABASE_ACCESS_TOKEN` (and `backend/.env`'s service key) can't reach the browser.
- `cd frontend && npm run build && npm run check:bundle` scans the build for personal access tokens, service_role keys and server-only variable names, and fails if it finds any.

### Installable app (PWA)

`cd frontend && npm run build` builds the installable app into `frontend/dist/pwa` (manifest, icons, service worker, `offline.html`). `npm run build:spa` still builds a plain web app into `dist/spa`.

- **Caching:** the app itself is saved for offline use; page loads are network-first, so a new version shows straight away. Supabase requests (data, login, live updates) are never cached. See `src-pwa/custom-service-worker.ts`.
- **Install:** Android and desktop Chrome/Edge get an "Install" button (Home card and Profile); iPhone/iPad get a short "Add to Home Screen" guide. No push notifications.
- **Check it:** `npm run check:pwa` runs the real service worker in a browser (manifest, icons, network-first, offline, offline page, nothing from Supabase cached). `npm run check:bundle` scans for secrets.
- **Icons:** generated from the logo by `node scripts/make-icons.mjs`.
- **Hosting:** must be served over HTTPS (localhost is fine for testing), with every unknown path falling back to `index.html` (history-mode routing). Serve `sw.js` with `Cache-Control: no-cache` so updates are picked up.

### Deploying (Vercel)

- Vercel project **Root Directory: `frontend`**. `frontend/vercel.json` sets the build (`npm run build` → `dist/pwa`), the history-mode rewrite (so `/join/<code>` works on refresh) and cache headers (`sw.js`, `manifest.json`, `index.html`: no-cache; hashed `/assets/*`: one year).
- Environment variables (public only): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Never the service_role key or `SUPABASE_ACCESS_TOKEN`.
- Before deploying: `cd frontend && npm run build && npm run check:bundle && npm run check:vercel && npm run check:pwa`.
- Supabase → Authentication → URL Configuration: Site URL = the Vercel address; Redirect URLs include it and `http://localhost:8081/**`.
