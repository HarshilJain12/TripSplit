# TripSplit

A shared journal for group trips: plan multi-stop routes together, track shared expenses, and settle up with the fewest payments.
Built for **Prompt Wars — GDG IIT Patna × Hack2Skill** (problem statement: *TripSplit*).

> **Status: Phase 2 of 12 — trips, invitations and the workspace shell.** Sign-up/login, creating and joining trips (invite link or code),
> a members list, admin-only trip settings and the five-view workspace shell (Canvas skeleton, Timeline, Expenses, Members, Analysis) work today.
> The interactive canvas, expenses and settlement are built in later phases. See [PROGRESS.md](PROGRESS.md) for exactly what works today.

Documentation: [PROJECT_PLAN.md](PROJECT_PLAN.md) (spec) · [AGENTS.md](AGENTS.md) (engineering rules) · [PROGRESS.md](PROGRESS.md) (state) · [docs/DATABASE.md](docs/DATABASE.md) (schema + security)

## Tech stack

React 19 · TypeScript · Vite · React Router · Tailwind CSS v4 · Supabase (Postgres, Auth, Realtime, Storage) · Zod · Lucide icons · Vitest · PGlite (database tests) · Vercel.
Planned for later phases: React Flow (canvas), Recharts (analysis).

## Local setup

Requirements: Node.js 20+ (developed on Node 26), npm.

```powershell
npm install
```

### 1. Create the Supabase project (one-time)

1. Create a project at <https://supabase.com> (region **Mumbai / ap-south-1** recommended).
   Under *Data access*: keep **Enable Data API** on, **Grant API access to new tables automatically** off, **Enable RLS on new tables automatically** on.
2. **SQL Editor → New query**: run each file in `supabase/migrations/` in order — `0001_foundation.sql`, then `0002_trip_creation_and_invites.sql`. (The editor warns about "destructive operations" for 0002 because it replaces two functions; that is expected.)
3. **SQL Editor → New query**: paste `supabase/tests/verify_security.sql` and run it. It must return `ALL SECURITY CHECKS PASSED`.
4. **Authentication → Sign In / Providers → Email**: turn **off** "Confirm email" (otherwise sign-ups wait for an email, and the built-in email sender is heavily rate-limited).
5. **Authentication → URL Configuration**: set *Site URL* to `http://localhost:5173` for development (add your Vercel URL later).
6. **Project Settings → API** (or *Connect*): copy the **Project URL** and the public **anon / publishable** key.

### 2. Configure the app

```powershell
Copy-Item .env.example .env.local
```

Edit `.env.local`:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Project URL, e.g. `https://abcd1234.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The public anon / publishable key |

**Never** put the `service_role` / secret key or the database password in the frontend or in any committed file. `.env*` (except `.env.example`) is git-ignored.
Without these variables the app shows a "Connect the database" page instead of running against a fake backend.

### 3. Run

```powershell
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build
npm run typecheck
npm run lint
npm test           # unit tests + database/RLS tests (in-process Postgres)
```

## Project structure

```
supabase/migrations/   version-controlled SQL (schema, RLS, RPCs)
supabase/tests/        verify_security.sql — run on the hosted project
tests/db/              migration + RLS tests (PGlite with Supabase roles emulated)
docs/                  database documentation
src/
  ui/                  reusable design-system components
  layouts/             AppLayout, AuthLayout
  pages/               route-level pages
  features/auth/       session provider, route guards, validation, error messages
  services/            Supabase data access (profiles, trips)
  hooks/               shared hooks
  lib/                 env, Supabase client, formatting
  types/               database types
  styles/tokens.css    design tokens (colours, type, radii, shadows)
```

## Deployment

Vercel: import the repo, framework preset *Vite*, add the two `VITE_SUPABASE_*` environment variables, deploy. `vercel.json` rewrites all paths to the SPA so deep links work.

## Open-source libraries

react, react-dom, react-router, @supabase/supabase-js, zod, lucide-react, tailwindcss, @fontsource-variable/inter, @fontsource-variable/fraunces, vite, @vitejs/plugin-react, typescript, eslint (+ typescript-eslint, react-hooks and react-refresh plugins), vitest, @electric-sql/pglite (tests only). Fonts: Inter and Fraunces (SIL OFL), self-hosted via Fontsource.
