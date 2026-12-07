# TripSplit

A shared journal for group trips: plan multi-stop routes together, track shared expenses, and settle up with the fewest payments.
Built for **Prompt Wars — GDG IIT Patna × Hack2Skill** (problem statement: *TripSplit*).

> **Status: Phase 6 of 12 — collaboration, member participation and real-time sync.** Admins set when each member joins and
> leaves the group (date, time, optional joining/leaving stop) separately from workspace access, and start the trip; every stop and journey
> shows who takes part ("3/4"), following travel dates automatically or as a hand-picked list that any member can edit together.
> Two people editing different fields of the same stop both keep their changes; editing the same field shows a clear conflict choice.
> A header indicator shows Synced / Saving / Reconnecting / Connection interrupted.
>
> Earlier phases: sign-up/login, creating and joining trips (invite link or code),
> a members list, admin-only trip settings, and a live, shared itinerary work today: a three-chapter horizontal canvas
> (Departure / Exploration / Return) where members add stops, insert stops on a connection with "+", choose a travel mode per leg,
> reorder, delete, drag cards (position only) and Auto Arrange — all synced between members in real time, with a matching Timeline.
> Stops can be gathered into **location groups** (e.g. everything in Delhi) that expand into a container or collapse into one postcard
> (collapse is personal to each viewer); stops are Transit / Accommodation / Activity with specific kinds; each travel mode
> (car, bus, train, flight, bike, walking, metro, undecided) has its own connector style.
> Stops and journeys take planned dates with optional times ("Time TBD"), tentative flags and a Planned / In progress / Completed / Skipped
> status; the canvas shows "DAY 02 · 16 DEC" separators derived from the dates, overnight journeys stay one connection, conflicting
> schedules are flagged (never blocked), and the Timeline reads day by day with the same editing panel.
> Expenses and settlement are built in later phases. See [PROGRESS.md](PROGRESS.md) for exactly what works today.

Documentation: [PROJECT_PLAN.md](PROJECT_PLAN.md) (spec) · [AGENTS.md](AGENTS.md) (engineering rules) · [PROGRESS.md](PROGRESS.md) (state) · [docs/DATABASE.md](docs/DATABASE.md) (schema + security)

## Tech stack

React 19 · TypeScript · Vite · React Router · Tailwind CSS v4 · Supabase (Postgres, Auth, Realtime, Storage) · Zod · Lucide icons · Vitest · PGlite (database tests) · Vercel.
Canvas: React Flow (`@xyflow/react`). Planned for later phases: Recharts (analysis).

## Local setup

Requirements: Node.js 20+ (developed on Node 26), npm.

```powershell
npm install
```

### 1. Create the Supabase project (one-time)

1. Create a project at <https://supabase.com> (region **Mumbai / ap-south-1** recommended).
   Under *Data access*: keep **Enable Data API** on, **Grant API access to new tables automatically** off, **Enable RLS on new tables automatically** on.
2. **SQL Editor → New query**: run each file in `supabase/migrations/` in order — `0001_foundation.sql`, `0002_trip_creation_and_invites.sql`, `0003_route_itinerary.sql`, `0004_location_groups.sql`, `0005_timing.sql`, `0006_participation.sql`, then `0007_member_embed_fix.sql`. (The editor warns about "destructive operations" for 0002 and 0004 because they replace functions; that is expected.)
3. **SQL Editor → New query**: paste `supabase/tests/verify_security.sql` and run it. It must return `ALL SECURITY CHECKS PASSED`.
4. **Authentication → Sign In / Providers → Email**: turn **off** "Confirm email" (otherwise sign-ups wait for an email, and the built-in email sender is heavily rate-limited).
5. **Authentication → URL Configuration**: set *Site URL* to `http://localhost:5173` for development; for a deployment set it to your Vercel URL and add `https://<your-url>/**` to the redirect list.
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
docs/                  database documentation, screenshots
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

**Live app: https://trip-split-olive.vercel.app/**

Vercel: import the repo, framework preset *Vite*, add the two `VITE_SUPABASE_*` environment variables, deploy. `vercel.json` rewrites all paths to the SPA so deep links work.

## Open-source libraries

react, react-dom, react-router, @supabase/supabase-js, @xyflow/react (React Flow — canvas rendering and pan/zoom only; itinerary logic is ours), zod, lucide-react, tailwindcss, @fontsource-variable/inter, @fontsource-variable/fraunces, vite, @vitejs/plugin-react, typescript, eslint (+ typescript-eslint, react-hooks and react-refresh plugins), vitest, fast-check (property-based tests only), @electric-sql/pglite (tests only). Fonts: Inter and Fraunces (SIL OFL), self-hosted via Fontsource.
