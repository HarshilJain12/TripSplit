# TripSplit

**Plan the route. Split the trip. Settle up fairly.**
TripSplit is a shared journal for group trips: the group lays out its route on one horizontal canvas, records every shared cost where it
happened, and finishes with the fewest possible payments between friends, computed exactly to the paisa.

Built for **Prompt Wars — GDG IIT Patna × Hack2Skill** (problem statement: *TripSplit*).

**Live app: https://trip-split-olive.vercel.app/** · Repository: https://github.com/HarshilJain12/TripSplit

![Trip canvas of the demo trip](docs/screenshots/v2-canvas.jpg)

> **Travel-journal design (V2, live since 8 Dec 2026).** Aged map paper, location groups as pinned Polaroids, stops as tickets /
> reservation slips / memo notes, sketched vehicles on every route, handwritten day dividers and chapter titles. Presentation only:
> the database, permissions and all money logic are unchanged from V1 (all 357 V1 tests still pass). The previous design is kept as
> tag `v1-stable` / branch `backup/v1-stable`.
> Screenshots: [Polaroids close-up](docs/screenshots/v2-canvas-polaroids.jpg) · [opened group](docs/screenshots/v2-canvas-expanded-group.jpg) ·
> [my trips](docs/screenshots/v2-trips.jpg) · [phone](docs/screenshots/v2-mobile-canvas.jpg) · V1 for comparison: [canvas](docs/screenshots/v1-canvas.jpg).

## Try it in two minutes

1. Open the live app and choose **Try the demo trip** (or *Get started*). Sign-up needs only a name, an e-mail and a password; there is no
   e-mail confirmation step.
2. On **My trips** choose **Try the demo trip**. The app creates **"Manali Diaries (demo)" for you alone**: a private copy with three
   sample companions (Riya, Karan and Neha), a full route and 13 expenses. Change anything; nobody else can see it. (The companions are
   inactive accounts that nobody can sign in to. You can create up to three demo copies.)
3. Explore the **Canvas**, **Timeline**, **Expenses**, **Members** and **Analysis** tabs, then **Close trip** to see the final settlement.

To try collaboration, create a trip of your own, open **Invite friends**, and open the invite link in a second browser (or a private window)
with another account. Changes appear live in both windows.

What the demo contains: a Mumbai → Manali → Mumbai trip that started 6 days ago and ends tomorrow, so it is always "ongoing". It has a
**Delhi location group** (railway station, hotel check-in, Sarojini Market, tea break, hotel checkout, cab pickup), and Manali, Solang Valley,
a "Lahaul day trip" group (Sissu, plus Rohtang Pass, which was **skipped**) and Kasol. The return runs Manali → Delhi → Mumbai. You will see
train, cab, metro, walking, scooter, bus and flight legs; an **unspecified** leg ("Choose mode"); **overnight** journeys; and a "time to be
decided" flight. Neha is a **late joiner** (she joins at Manali). Karan is an **early leaver** (he leaves after Solang Valley). The expenses
include an **advance tour package split by exact amounts**, equal splits with paisa remainders, a single-person purchase, a paragliding stop
for three people only, and **estimates** on the upcoming legs that never touch the balances.

## Features

### Required by the problem statement (all working on the live site)

| Area | What you can do |
|---|---|
| **Accounts and trips** | E-mail/password sign-up and login. Create a trip (name, origin, destination, return point, dates, currency). Trips are grouped as On the road / Coming up / Past. |
| **Invites and roles** | Join by invite link or 8-character code (with a preview of the trip before joining). Admins can rotate or disable the code. The join time is recorded. **Admin / Member roles are enforced in the database** (Row-Level Security and checked RPCs), not just by hiding buttons. |
| **Shared route** | Three chapters (Departure → Exploration → Return) on a canvas that runs left to right on computers and top to bottom on phones. Add, insert (the "+" on any connection), rename, reorder and delete stops. Stops are Transit, Accommodation or Activity with specific kinds. Choose the transport for every leg: car/cab, bus, train, flight, bike, walk or metro, or leave it undecided. Arrival and departure dates and times, "time TBD", duration of stay, notes, status (planned / in progress / completed / skipped). A day-by-day **Timeline** shows the same route. |
| **Expenses** | Title, amount, category, date and time, payer, and who shares it. **Equal** or **exact** split. Link a cost to a stop or a journey, or leave it general. **Advance / prepaid** bookings (e.g. a package paid a month before) are judged at the moment they are used. Add an expense from the header on any screen. |
| **Late joiners and early leavers** | Each member has travel dates separate from when they joined the app. The split is suggested only among people travelling at that moment. A member cannot include anyone outside their dates; an admin can, with a recorded reason. |
| **Live balances** | Paid, share and balance per person, updated in real time for every member. |
| **Trip report and settlement** | Total spent, budget used, **who pays whom with the fewest payments**, paid vs share per person, spending by category (doughnut) and by day (bars), estimated vs actual, and a travel recap. Every chart has a matching table. Admins **close** the trip after a confirmation screen; a closed trip refuses changes until an admin reopens it. |
| **Responsive** | Works from 320 px phones to desktops, with loading, empty and error states and a retry everywhere data loads. |

### Problem-statement edge cases: what happens, and where to see it

Every row was checked through the live API with separate accounts (27/27 checks passed) and is also covered by automated tests.
"Demo" = the private **Manali Diaries (demo)** trip every account can create from *My trips*.

| Situation | What TripSplit does | Where to see it |
|---|---|---|
| **Member joins midway** | Their travel dates start later, so earlier expenses are split without them; a member cannot add them to an expense from before they joined. Old expenses are never recalculated. | Demo: Neha joins at Manali and is not in the Delhi expenses (Expenses → any Delhi item). |
| **Member leaves early** | Excluded from expenses after their last travel day by default. | Demo: Karan leaves after Solang Valley; later expenses list 3 people. |
| **Expense among selected members only** | Only the ticked people share it; everyone else's balance is untouched. | Demo: the paragliding expense at Solang Valley (3 people). |
| **Payer is also a participant** | The payer's own share is never owed to themselves: ₹100 paid by A among A, B, C leaves A at +₹66.66. | Expenses → Member balances. |
| **Equal split with a remainder** | ₹100 among 3 = ₹33.34 + ₹33.33 + ₹33.33; the extra paisa goes to the earliest joiner. Always sums exactly. | Add an expense of ₹100 for 3 people. |
| **Exact amounts that don't add up** | The save is refused and the difference is shown ("₹0.01 short"). | Add expense → Exact amounts. |
| **Circular debts** (A owes B, B owes C, C owes A) | They cancel out; the settlement shows the fewest payments, and applying them brings every balance to exactly 0. | Analysis → Settle up. |
| **Simultaneous edits** | Every change carries a version; if two people save the same thing, the second is asked to reload instead of silently overwriting. Changes appear live for everyone. | Open the same trip in two browsers. |
| **Stop inserted between two stops** | The **+** on a connection inserts it in place; everyone sees the same new order live, and the connections are rebuilt around it. | Canvas → **+** on any connection. |
| **Transport mode changed on a leg** | Saved once and shown to every member immediately (train, car/cab, bus, flight, metro, bike, walk, or undecided). | Canvas → click a vehicle → choose a mode. |
| **Prepaid / advance booking** | Judged at the moment it is used, not when it was paid (e.g. a package paid a month before). | Demo: the tour package (exact split) and the train booking. |
| **Closed trip** | After an admin closes the trip, the database refuses new expenses and edits until an admin reopens it; the report becomes final. | Analysis → Close trip (admin). |
| **Not a member** | Reads nothing from the trip: every table is protected by Row-Level Security in the database. | Open a trip link while signed in as someone else. |

### Extras (also working on the live site)

- **Real-time collaboration** on the route, expenses, members and trip status, with a sync indicator ("Synced", "Saving…", "Reconnecting…"). Two people
  editing the same thing never silently overwrite each other: the second save is told to reload.
- **Location groups** (e.g. "everything in Delhi") that expand into a container or collapse into one card. Collapsing is personal to
  each viewer.
- **Day bands** on the canvas ("DAY 03 · 4 DEC"), derived from the dates. Overnight journeys stay one connection. Timing conflicts are
  flagged but never block a save.
- **Who takes part** in each stop or journey ("3/4"), used as the default split.
- **Estimates and a trip budget**, kept visibly separate from real money.
- **Per-user demo trip** (above).
- **Reduced motion:** canvas animations respect the system setting and can be switched off.
- **Phone layout.** On a phone-sized screen, the first time you open a trip TripSplit asks whether you are on a phone or a computer
  (computers go straight to the left-to-right layout). On a phone the journey runs **top to bottom**: chapters stacked down the page, activities stepping slightly to
  the side, day dividers across the page, the vehicle and + on every connection. On a computer it runs left to right as before.
  Switch any time with **Phone layout / Computer layout** in the canvas toolbar; the choice is remembered on that device.
- **Guided tour.** On the first trip you open, TripSplit asks "Every journey starts somewhere." and offers a one-minute, 10-step
  spotlight tour of the real interface (chapters, moving around the canvas, inserting stops, location groups, transport, stop details,
  Timeline, Members, Expenses, Analysis). It switches views by itself, adapts when something is missing (no location group yet, a
  read-only trip), never saves anything and returns you to where you started. ← / → and Esc work. The **?** button in the header
  replays it and lists the basic controls. Screenshots: [invitation](docs/screenshots/v2-tour-invite.jpg) ·
  [a step](docs/screenshots/v2-tour-step.jpg) · [phone](docs/screenshots/v2-tour-mobile.jpg).

Not built: receipt uploads, recorded settlement payments ("mark as paid"), currency conversion, offline editing, photo uploads on the journal cards.

| | |
|---|---|
| ![Landing page](docs/screenshots/v2-landing.jpg) | ![Timeline](docs/screenshots/v2-timeline.jpg) |
| ![Expenses and balances](docs/screenshots/v2-expenses.jpg) | ![Trip report and settlement](docs/screenshots/v2-analysis.jpg) |
| ![Members and travel dates](docs/screenshots/v2-members.jpg) | ![Trip report on a phone](docs/screenshots/phase8-trip-report-mobile.jpg) |

More screenshots: [docs/screenshots](docs/screenshots).

## How the money works

All of this is deterministic code (`src/domain/` and the database functions), covered by unit, property-based and database tests. No AI
model is involved in any calculation.

* **Exact amounts.** Money is stored and computed as whole paise/cents (`bigint` in Postgres, safe integers in TypeScript). No floating
  point is used anywhere, including chart percentages (integer basis points).
* **Equal split.** Each person gets `floor(total / n)`. The remaining paise go one at a time to the earliest joiners (by `joined_at`, then
  id). Example: ₹100 among 3 is 33.34 + 33.33 + 33.33.
* **Exact split.** The amounts must add up to the total, or the save is refused with the difference ("₹0.01 short").
* **Stored allocations.** Each person's share is saved with the expense and never recomputed from today's member list, so people joining
  or leaving later never change old expenses.
* **Late joiners and early leavers.** A person can share an expense only if they were travelling at that moment: `participates_from ≤
  time < participates_until`. For advance bookings, the moment of use counts (or, if no date is given, any overlap with the trip). A member
  cannot include anyone else; an admin can, but must confirm and the override is recorded. The database re-checks all of this, so the rule
  cannot be bypassed from outside the app.
* **Balances.** Each person's balance is what they paid minus their share. The payer's own share is never owed to themselves. Balances
  always sum to exactly 0. Estimates and the budget never enter totals, balances or the settlement (a test enforces this).
* **Settlement (fewest payments).** Everyone with a non-zero balance is split into the largest possible number of separate groups whose
  balances cancel out. The minimum number of payments is then (people − groups), and each group is settled largest-first. This is
  **computed exactly (bitmask dynamic programming) for up to 16 people with a non-zero balance**. Above 16 the app uses a deterministic
  "largest creditor ↔ largest debtor" plan and labels it **"Simplified"**: it still settles everyone exactly, but may use a few more
  payments than the minimum. Ties follow join order, so the same ledger always gives the same plan. Circular debts cancel automatically.
  Tests check that applying the payments brings every balance to exactly 0, and that the exact plan equals a brute-force minimum for up to
  8 people.
* **Closing.** Only an admin can close a trip. The confirmation screen carries a fingerprint of the ledger, and the database closes the
  trip only if no expense changed since that screen was loaded. A lock makes a close and a simultaneous expense save happen strictly one
  after the other, so a closed trip never contains an expense the admin did not see. Reopening keeps every record; closing again gives the
  updated settlement.

## Tech stack

React 19 · TypeScript (strict) · Vite · React Router · Tailwind CSS v4 · React Flow (`@xyflow/react`, canvas rendering, pan and zoom) ·
Supabase (Postgres, Auth, Realtime) · Zod · Lucide icons · Vitest · fast-check · PGlite (in-process Postgres for database tests) · Vercel.
The report charts are hand-written SVG/CSS.

```
src/domain/      pure TypeScript: money, splits, ledger and balances, settlement, report, eligibility, route, timing (no React or Supabase)
src/features/    UI by feature: auth, trips, workspace, route canvas, expenses, report, guided tour
src/services/    Supabase data access
src/ui/          design-system components     src/styles/tokens.css  design tokens
supabase/migrations/   schema, Row-Level Security, RPCs (0001–0011)
supabase/seed/         demo_companions.sql (inactive demo companions, run once)
supabase/tests/        verify_security.sql (run on the hosted project)
tests/db/              migrations + security tests against PGlite with the Supabase roles emulated
```

Security model: every table has Row-Level Security; people who are not members of a trip can read nothing from it. Structural and financial
changes go through `SECURITY DEFINER` functions that check the caller, their role and the trip status. Only the public anon/publishable
key is used in the browser. Details: [docs/DATABASE.md](docs/DATABASE.md).

## Local setup

Requirements: Node.js 20+ (developed on Node 26) and npm.

```powershell
npm install
Copy-Item .env.example .env.local
```

### 1. Supabase project (one-time)

1. Create a project at <https://supabase.com> (region **Mumbai / ap-south-1** recommended). Under *Data access*: keep **Enable Data API**
   on, **Grant API access to new tables automatically** off, and **Enable RLS on new tables automatically** on.
2. **SQL Editor:** run each file in `supabase/migrations/` in order, `0001_foundation.sql` through `0011_demo_trip.sql`. (The editor warns
   about "destructive operations" for 0002 and 0004 because they replace functions; that is expected.)
3. **SQL Editor:** run `supabase/seed/demo_companions.sql` once. It creates the three inactive demo companions and should list 3 rows.
4. **SQL Editor:** run `supabase/tests/verify_security.sql`. It must return `ALL SECURITY CHECKS PASSED` (and leaves no data behind).
5. **Authentication → Sign In / Providers → Email:** turn **off** "Confirm email".
6. **Authentication → URL Configuration:** set *Site URL* to `http://localhost:5173` (or your deployed URL) and add `https://<your-url>/**`
   to the redirect list.

### 2. Environment variables (`.env.local`)

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Project URL, e.g. `https://abcd1234.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The **public** anon / publishable key |

Never put the `service_role` / secret key or the database password in the frontend or in any committed file. `.env*` (except
`.env.example`) is git-ignored. Without these variables the app shows a "Connect the database" page.

### 3. Run and test

```powershell
npm run dev        # http://localhost:5173
npm run typecheck
npm run lint
npm test           # 377 tests: unit + property-based + database/security tests (in-process Postgres, no external services)
npm run build      # type-check + production build into dist/
```

### Deployment

Vercel: import the repo, framework preset *Vite*, add the two `VITE_SUPABASE_*` variables, deploy. `vercel.json` rewrites all paths to the
app so deep links work.

## Testing and verification

* **377 automated tests** (24 files): money parsing and formatting, equal/exact splits, eligibility, balances, settlement (circular debts,
  brute-force equivalence up to 8 people, the simplified fallback, determinism), day bucketing, fractional ordering, the trip report, plus
  property-based tests (allocations sum to the total, balances sum to 0, the payments zero every balance, no payment to yourself, results
  independent of input order). The real migrations run in PGlite with the Supabase roles to test Row-Level Security, every RPC's rules,
  closing races and the demo trip. The guided tour's step order, fallbacks and per-user preference are tested too.
* **On the hosted project**, each phase was checked through the public API with several disposable accounts. The final run covered the
  problem statement's edge cases (late joiner, early leaver, selected members only, payer in the split, remainders, exact-sum mismatch,
  circular debts, simultaneous edits, inserting a stop, changing a leg's mode, prepaid packages, estimates, deleting a stop with expenses,
  rotated invite codes, admin override, closing / reopening / re-closing, and outsider access): **27/27 passed**. The details are in
  [docs/PROGRESS.md](docs/PROGRESS.md).

## Limitations

* The exact minimum number of payments is guaranteed for up to 16 people with a non-zero balance; above that the plan is labelled
  "Simplified".
* Payments are made outside TripSplit; there is no "mark as paid" yet, so balances stay as computed after settling.
* One currency per trip, no conversion. Receipt uploads are not built.
* Real-time sync needs a connection; offline edits are not queued.
* Invite codes do not expire (admins can rotate or disable them).
* Collapsing a location group, having seen the guided tour, and the phone / computer layout are remembered per browser.
* The phone layout is always arranged automatically; dragging cards to tidy the page works in the computer layout.

## Open-source libraries

react, react-dom, react-router, @supabase/supabase-js, @xyflow/react (React Flow; canvas rendering and pan/zoom only, the itinerary logic is
ours), zod, lucide-react, tailwindcss, @tailwindcss/vite, @fontsource-variable/inter, @fontsource-variable/fraunces, @fontsource/caveat,
@fontsource/special-elite, vite,
@vitejs/plugin-react, typescript, eslint (+ typescript-eslint, react-hooks and react-refresh plugins), vitest, fast-check (tests only),
@electric-sql/pglite (tests only). Fonts: Inter, Fraunces and Caveat (SIL Open Font License) and Special Elite (Apache License 2.0),
self-hosted via Fontsource. No chart library. All V2 illustrations (scenes, vehicles, compass, map paper) are original SVG drawn for
TripSplit; no external images are fetched.

Project documents (in `docs/`): [PROJECT_PLAN.md](docs/PROJECT_PLAN.md) (specification) · [AGENTS.md](docs/AGENTS.md) (engineering rules) ·
[PROGRESS.md](docs/PROGRESS.md) (state, test results, known issues) · [docs/DATABASE.md](docs/DATABASE.md) (schema and security).
