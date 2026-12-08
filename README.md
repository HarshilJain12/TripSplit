# TripSplit

A shared journal for group trips: plan multi-stop routes together, track shared expenses, and settle up with the fewest payments.
Built for **Prompt Wars — GDG IIT Patna × Hack2Skill** (problem statement: *TripSplit*).

> **Status: Phase 8 of 12 — trip report and settlement.** The Analysis view is a full trip report: total, budget used, **who pays
> whom with the fewest payments**, paid vs share per person, spending by category (doughnut) and by day (bars), estimated vs actual,
> and a travel recap of the itinerary. Every chart has a matching table. The settlement is deterministic and exact: the **minimum
> number of payments for up to 16 people with a non-zero balance** (bitmask DP over zero-sum groups), and above that a clearly
> labelled **"simplified"** largest-first plan that still settles everyone to the paisa. An **admin closes the trip** after a
> confirmation showing the final figures; the database closes it only if no expense changed since that screen loaded, and from then
> on refuses every expense, budget, itinerary and membership change (an admin can reopen it). Open trips show a *preliminary*
> report that updates live; closed trips a *final* one.
>
> Phase 7 — the expense ledger. One shared ledger in exact paise/cents (no floating point): record an expense
> from the header on any view, the Expenses page, or a stop's / journey's panel — general, on a stop, or on a journey. Split it
> **equally** (remainders to the earliest joiners) or by **exact amounts** (must add up to the paisa). The split is suggested from
> who was travelling at that moment: late joiners and early leavers are left out with a reason, and only an admin can include them
> (recorded override). Advance bookings (e.g. a hotel paid in November) are judged at the moment of use. The Expenses page shows the
> total, *you paid / your share / your balance*, everyone's balance, search and filters; stop cards, journeys and collapsed groups
> show what was spent there (never "₹0"). **Estimates and a trip budget** are planning figures kept visibly separate — they never
> change totals or balances. Edits and deletes are version-checked (recorder or admin) and sync live; deleting or splitting a stop
> never loses its expenses. *Receipts and mark-as-paid (optional) are not built.*
>
> Phase 6: admins set when each member joins and leaves the group separately from workspace access, and start the trip; every stop
> and journey shows who takes part ("3/4"); concurrent edits to different fields both survive; a header indicator shows sync status.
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
> See [PROGRESS.md](PROGRESS.md) for exactly what works today.

Documentation: [PROJECT_PLAN.md](PROJECT_PLAN.md) (spec) · [AGENTS.md](AGENTS.md) (engineering rules) · [PROGRESS.md](PROGRESS.md) (state) · [docs/DATABASE.md](docs/DATABASE.md) (schema + security)

## Tech stack

React 19 · TypeScript · Vite · React Router · Tailwind CSS v4 · Supabase (Postgres, Auth, Realtime, Storage) · Zod · Lucide icons · Vitest · PGlite (database tests) · Vercel.
Canvas: React Flow (`@xyflow/react`). Report charts: hand-written SVG/CSS (Recharts was planned but not needed).

## Local setup

Requirements: Node.js 20+ (developed on Node 26), npm.

```powershell
npm install
```

### 1. Create the Supabase project (one-time)

1. Create a project at <https://supabase.com> (region **Mumbai / ap-south-1** recommended).
   Under *Data access*: keep **Enable Data API** on, **Grant API access to new tables automatically** off, **Enable RLS on new tables automatically** on.
2. **SQL Editor → New query**: run each file in `supabase/migrations/` in order — `0001_foundation.sql`, `0002_trip_creation_and_invites.sql`, `0003_route_itinerary.sql`, `0004_location_groups.sql`, `0005_timing.sql`, `0006_participation.sql`, `0007_member_embed_fix.sql`, `0008_expenses.sql`, `0009_expense_balance_check_definer.sql`, then `0010_trip_closure.sql`. (The editor warns about "destructive operations" for 0002 and 0004 because they replace functions; that is expected.)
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
  domain/              pure TypeScript: money, splits, ledger/balances, settlement, report, eligibility, route, timing (no React/Supabase)
  features/            UI by feature (auth, trips, workspace, route canvas, expenses, report)
  services/            Supabase data access (profiles, trips, route, expenses)
  hooks/               shared hooks
  lib/                 env, Supabase client, formatting
  types/               database types
  styles/tokens.css    design tokens (colours, type, radii, shadows)
```

## How the money works

* **Exact amounts.** Money is stored and computed as whole paise/cents (`bigint` in Postgres); no floating point anywhere, including chart percentages (integer basis points).
* **Splits.** Equal: `floor(total / n)` each, the remainder goes one unit at a time to the earliest joiners (`joined_at`, then id). Exact: the amounts must add up to the total, or the save is refused with the difference. The allocations are stored and never recomputed from today's member list.
* **Late joiners / early leavers.** A member can share an expense only if they were travelling at that moment (advance bookings: at the moment of use). Anyone else needs an admin's explicit, recorded override.
* **Balances.** paid − share. Estimates and the budget never enter totals, balances or settlement (test-enforced).
* **Settlement.** From the net balances, the plan with the **fewest payments** is computed exactly for up to 16 people with a non-zero balance: the number of payments is (people − largest number of disjoint zero-sum groups), found with a bitmask DP, then each group is settled largest-first. Above 16 people the app uses a deterministic largest-creditor ↔ largest-debtor plan and labels it **"Simplified"**. Ties follow join order, so the same ledger always gives the same plan. Circular debts cancel automatically. Tests check, among others, that applying the payments brings every balance to exactly 0 and that the exact plan equals a brute-force minimum for up to 8 people.
* **Closing.** Admin-only, confirmed against a fingerprint of the ledger; a database lock makes a close and a concurrent expense save strictly one-after-the-other, so a closed trip never contains an expense the admin did not see.

Screenshots: [trip report (desktop)](docs/screenshots/phase8-trip-report.jpg) · [trip report (phone)](docs/screenshots/phase8-trip-report-mobile.jpg) · [expenses (phone)](docs/screenshots/phase7-expenses-mobile.jpg)

## Deployment

**Live app: https://trip-split-olive.vercel.app/**

Vercel: import the repo, framework preset *Vite*, add the two `VITE_SUPABASE_*` environment variables, deploy. `vercel.json` rewrites all paths to the SPA so deep links work.

## Open-source libraries

react, react-dom, react-router, @supabase/supabase-js, @xyflow/react (React Flow — canvas rendering and pan/zoom only; itinerary logic is ours), zod, lucide-react, tailwindcss, @fontsource-variable/inter, @fontsource-variable/fraunces, vite, @vitejs/plugin-react, typescript, eslint (+ typescript-eslint, react-hooks and react-refresh plugins), vitest, fast-check (property-based tests only), @electric-sql/pglite (tests only). Charts are hand-written SVG/CSS (no chart library). Fonts: Inter and Fraunces (SIL OFL), self-hosted via Fontsource.
