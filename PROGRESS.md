# PROGRESS.md — TripSplit handover

_Last updated: 2026-12-07 ~22:15 IST by Claude Code (end of Phase 3)._
Deadline: **2026-12-08 18:00 IST** · Target submit: ~16:30 IST · Feature freeze: 14:00 IST.

## 1. Current state

- **Phase 3 (core interactive travel canvas) is implemented and verified** locally (typecheck, lint, 142 tests, build) **and on the hosted Supabase project** (migration 0003 applied by the owner; 43-check live multi-user API run; two-session browser walkthrough). See §7a for exactly what was and was not verified. **Phase 3 is committed locally only — not pushed (needs the owner's OK).**
- Phase 2 (trips, invitations, workspace shell) is hosted-verified and pushed (`18a093c`); the owner has **not yet personally tested Phase 2 or 3**.
- Git: local `main`, remote `origin` = `https://github.com/HarshilJain12/TripSplit.git` (**private**; must be made public before submission).
- **Deployed on Vercel (2026-12-07 ~22:50 IST): https://trip-split-olive.vercel.app/** — auto-redeploys on every push to `main`. Supabase Auth Site URL = that URL; redirect list = `https://trip-split-olive.vercel.app/**` + `http://localhost:5173`. Verified: landing, `/login` and deep-link rewrite load with no console errors; signed-out `/trips` redirects to login; **the owner confirmed sign-in works on the live site**. Not yet verified by me on the live site: create trip / canvas / two-user sync (identical code paths were verified locally against the same hosted database). The live site and local dev share one Supabase project, so tester data mixes with dev data.

### What works in Phase 3 (verified — see §7a)
- **Canvas** (`/trip/:id`): three continuous dashed chapter regions (Departure / Exploration / Return) whose width follows their stops; stop cards (name, icon, category, timing); connections drawn with a mode-specific lightweight SVG style and a mode badge; "+" at each connection's midpoint opens an Insert dialog (name, category, chapter, and — only when the old connection had mode/time/notes — an explicit choice of which new connection keeps them); "Add stop" toolbar button; zoom −/+/fit, pan, minimap (≥ lg), jump to chapter, Auto Arrange.
- **Details panel** (right side on desktop, bottom sheet on phones): stop (name, category, kind, times in trip timezone, notes, status, earlier/later, move chapter, delete with confirmation) and connection (8 modes incl. "Not decided yet", times, notes). Origin/Destination/Return cannot be deleted or displaced.
- **Persistence/concurrency**: every structural change is an RPC guarded by the trip's route revision; stale changes are rejected with "Someone else just changed the route…" and the latest route is reloaded; field edits are version-guarded and the panel keeps the user's draft with a banner. Dragging a card writes position only, once, at drag end.
- **Timeline** shows the same itinerary (chapters, stops, connection mode/times between them).
- **Live sync** between sessions for insert, delete, mode change, move, drag and Auto Arrange.

### What works from Phases 1–2 (verified earlier)
- **My Trips** (`/trips`): personalised heading, Create trip / Join trip buttons, empty state, status-grouped postcard cards (name, route incl. return if different, dates, active-member count, Admin/Member role, status, Open trip). Real data only.
- **Create trip** (`/trips/new`): name, start, destination, dates, currency (default INR), "Return to the starting location" or a custom return destination. Client validation (zod) + server validation; entered data is preserved on error; double-submit guarded (verified with a double click → exactly one trip); creator becomes Admin atomically; lands in the new workspace.
- **Workspace** (`/trip/:tripId/...`): one shared shell; Canvas (default), Timeline, Expenses, Members, Analysis are child routes, plus `/settings`. Compact header (name, route, dates, status, member count, Invite, admin-only Settings gear, account/log out, back to My trips). Tabs under the header on desktop; fixed bottom tab bar on phones.
- _(Phase 2's static canvas skeleton was replaced by the Phase 3 canvas.)_
- **Invitations**: Invite dialog (link, join code, Copy buttons, "doesn't expire" note). Admins can turn joining off/on and replace the code (revocation). `/join/:code` shows a minimal preview (host, name, route, dates, member count, status) and an explicit **Join this trip** button; handles invalid/replaced/disabled codes, already-member, completed trip, network errors, repeat clicks. Signed-out visitors go to `/login?next=/join/CODE` (or sign-up) and resume after authenticating. "Join trip" on My Trips accepts a bare code (any case, with/without hyphen) or a pasted invite link.
- **Members view**: avatar initials, name, Admin/Member, "Joined the workspace" date, participation text ("Travelling from …", default = join time per PROJECT_PLAN §13), real active count. No participation editing (Phase 6).
- **Settings**: admins edit name, origin, destination, return, dates (only changed columns are sent, with a version check against lost updates). Members and completed trips see a read-only view. Currency is displayed but **not editable** (see decisions).
- **Live updates**: a per-trip Realtime channel (`trips` row + `trip_members` rows for that trip only) plus refetch on tab focus. Verified between two sessions (member count, trip rename and settings edits appeared in the other session with no reload).

### What is NOT verified / not done
- **Clipboard success path**: the in-app browser pane blocks clipboard writes, so only the "text is selected — press Ctrl+C" fallback was seen. Copy-to-clipboard in a normal Chrome/Edge tab is **untested**.
- Only one browser engine (the app's built-in Chromium) was used; no Firefox/Safari run.
- Realtime **reconnect** behaviour (network drop → resubscribe → refetch) was not tested; only live delivery and tab-focus refetch.
- Hosted `supabase/tests/verify_security.sql` was **not re-run after migrations 0002/0003** (the same script, now with Phase 3 checks 31–47, passes in PGlite; the live API runs cover the surface). **Owner: please run it in the SQL editor; it must end with `ALL SECURITY CHECKS PASSED`.**
- Screen-reader and full keyboard-only walkthrough (labels, `aria-*`, focus order, 44 px targets, Esc-to-close and focus-into-dialog were checked).
- Deployed to Vercel (see §1); clipboard copy and real-device touch on the live URL still untested.
- Invitation **expiry** does not exist (codes are static; replace/disable is the revocation). `join_trip` still has no attempt throttling.
- Estimated-vs-actual money, expenses, balances, settlement, route data, drag/drop: all later phases by design.

## 2. Phase checklist

| Phase | Status |
|---|---|
| 0 Context & architecture | ✅ done |
| 1 Scaffold, DB foundation, auth, first deploy | ✅ code + hosted Supabase verified; 🟡 **Vercel deploy still pending** |
| 7a Finance core (pure TS + tests) — *proposed early/parallel* | ⏳ not started |
| 2 Trip creation, join, workspace shell | ✅ done (hosted-verified; push + deploy pending) |
| 3a Route data layer + Timeline + structural RPCs + realtime | ✅ done (delivered with 3b as "Phase 3"; hosted-verified; push pending) |
| 3b Canvas shell | ✅ done (see above) |
| 4 Groups, node types, transport connectors | ⏳ |
| 5 Details panel, timing, day partitions | ⏳ |
| 6 Collaboration, roles, participation | ⏳ |
| 7 Expense engine & estimates | ⏳ |
| 8 Balances, close, analysis, settlement, recap | ⏳ |
| 9 Responsive & journal styling polish | ⏳ |
| 10 Edge-case testing, demo, deploy, README, submission | ⏳ |
| 11 Stable V1 backup (`v1.0.0`) | ⏳ |
| 12 Optional V2 redesign | ⏳ |

## 3. Setup requirements / remaining steps

| Need | Status | Owner action |
|---|---|---|
| Node 26.14 / npm 11 / Git 2.56 | ✅ installed | — |
| Repo-local git identity | ✅ `Harshil Jain <harshiljain2607@gmail.com>` | — |
| GitHub remote + login | ✅ Phase 1 pushed | OK the Phase 2 push; make repo **public** before submission |
| Supabase project | ✅ migrations **0001, 0002 and 0003 applied**; `verify_security.sql` passed after 0001 (re-run needed); "Confirm email" OFF; `.env.local` written (git-ignored) | Optionally re-run `verify_security.sql` after 0002 |
| Auth Site URL / redirect | ✅ Vercel URL + `http://localhost:5173` | — |
| Test data on the hosted DB | 🟡 throwaway accounts/trips from verification runs | Run the cleanup SQL in §6 before the demo/submission |
| Vercel project | ✅ `trip-split-olive.vercel.app` (Vite preset, two `VITE_SUPABASE_*` vars, no Supabase integration) | Keep a migration-before-push order: apply new SQL on Supabase **before** pushing code that needs it |
| Anonymous sign-ins / Google OAuth | not attempted | Optional, later |

Never share or commit the Supabase **service-role / secret** key or the DB password.

## 4. Implemented in Phase 2

**New dependencies: none.** (All UI is built on the existing React/Tailwind/Lucide/zod/react-router stack; the native `<dialog>` is used for modals.)

**Migration** `supabase/migrations/0002_trip_creation_and_invites.sql` (forward-only; details in `docs/DATABASE.md`):
- `is_supported_currency()` + `trips_currency_supported` check (18 currencies).
- `create_trip(...)` replaced by an 8-argument version with `p_return_label` (last, defaulted; old call shapes still work); explicit `invalid_dates` / `unsupported_currency`; trip + admin membership in one transaction.
- `preview_trip(code)` now also returns `host_name`.

**New / changed files**
- Database: `supabase/migrations/0002_…sql` (new); `tests/db/rls.test.ts` (updated 3 assertions, **+14 tests**); `docs/DATABASE.md`.
- Data layer: `src/services/trips.ts` (rewritten: `listMyTrips`, `getTripWorkspace`, `createTrip`, `previewTrip`, `joinTrip`, `rotateJoinCode`, `setJoinEnabled`, `updateTripSettings`); `src/types/database.ts` (`p_return_label`, `host_name`).
- Trip logic (pure, tested): `src/features/trips/{schemas,invite,display,currencies,messages}.ts`, `trips.test.ts` (+17 tests; `format.test.ts` +2). Total new tests this phase: **33** (54 → 87).
- Trip UI: `src/features/trips/{TripDetailsFields,TripCard,JoinCodeDialog}.tsx`; pages `src/pages/{TripsPage,CreateTripPage,JoinTripPage}.tsx` (`TripWorkspacePage.tsx` deleted).
- Workspace: `src/features/workspace/{TripWorkspaceLayout,WorkspaceHeader,InviteDialog}.tsx`, `workspaceContext.ts`, `useWorkspaceData.ts`, `views/{Canvas,Timeline,Expenses,Members,Analysis,Settings}View.tsx`, `views/ViewFrame.tsx`.
- Shared UI: `src/ui/{Dialog,CopyField,SelectField}.tsx`; `src/features/auth/AccountControls.tsx` (extracted from the site header); `src/layouts/AppLayout.tsx` (uses it; brand link now ≥44 px); `src/lib/format.ts` (+`formatInstantDate`, `inclusiveDayCount`, `initialsOf`); `src/App.tsx` (routes).
- Docs: `README.md`, `PROJECT_PLAN.md` (Phase 2 deviation note), `docs/DATABASE.md`, this file.

**Routing**
```
/                      landing (AppLayout)
/login /signup         guests only (honour ?next=)
/trips                 ProtectedRoute + AppLayout
/trips/new
/join/:code            invite landing (signed-out → /login?next=/join/CODE and back)
/trip/:tripId          ProtectedRoute + TripWorkspaceLayout (own compact shell, no site footer)
   index               Canvas (default)
   timeline | expenses | members | analysis | settings
   *                   falls back to Canvas
```
Membership is enforced by RLS: a non-member (or unknown id) gets the "Trip not found" state and no data.

**Invitation flow**: admin/member opens Invite → link `<window.location.origin>/join/CODE` + code. Visitor opens link → (login/sign-up if needed, then back) → `preview_trip` → explicit confirm → `join_trip` (role fixed to `member`, `joined_at = participates_from = now()`, idempotent) → `/trip/:id`. Admin controls: turn joining off/on, replace the code (old link/code stop working immediately).

## 4a. Implemented in Phase 3

**New dependency (declared in README):** `@xyflow/react` 13.0.3 — canvas rendering, pan/zoom, drag. Justification: building a pannable, zoomable, draggable node graph with accessibility and touch support from scratch is far larger than the risk of the dependency; it is used as a *presentation* layer only. All itinerary logic is ours (`src/domain/route.ts`) and database-enforced.

**Migration** `supabase/migrations/0003_route_itinerary.sql` — schema, RPCs, RLS and error codes are documented in `docs/DATABASE.md` ("Migration 0003").

**Code**
- Pure/tested: `src/domain/{route,layout,transport,zonedTime}.ts` (+ `route.test.ts`, `zonedTime.test.ts`). Order comparison uses code-point comparison (never `localeCompare`) to match the database's `COLLATE "C"`.
- Data: `src/services/route.ts`; types in `src/types/database.ts`; error messages in `src/features/trips/messages.ts`.
- UI: `src/features/route/*` (`RouteProvider`, `RouteLayout`, `TravelCanvas`, `StopNode`, `RegionNode`, `LegEdge`, `InsertStopDialog`, `DetailsPanel`, icons, schemas); `src/ui/TextAreaField.tsx`; `CanvasView` and `TimelineView` rewritten; `App.tsx` routes the Canvas lazily.
- DB tests: `tests/db/route.test.ts` (33), `supabase/tests/verify_security.sql` checks 31–47.

**Ordering vs positioning.** *Itinerary order* = fractional `order_key` on stops (+ the leg chain) and only changes through RPCs. *Visual position* = `stop_layout` offsets from the auto-layout slot, which the layout function derives from the order. Dragging writes only `stop_layout`; Auto Arrange sets offsets to 0; neither touches `order_key`, `section`, legs, times or the route revision. A test enforces this.

**Mutation safety.** No optimistic updates. Structural RPCs lock `trip_routes`, check `expected_revision`, validate invariants (`route_assert_valid`) and roll back on any violation. Field edits send only changed columns with `.eq('version', n)`. Realtime and tab-focus events re-pull one consistent `get_route` snapshot.

## 5. Decisions log

| When | Decision | Status |
|---|---|---|
| 2026-12-07 | Stack kept as proposed; extra libs added only when needed. | Confirmed in practice |
| 2026-12-07 | Visual position stored as offset from auto-layout slot; order separate (fractional `order_key`). | Proposed (Phase 3) |
| 2026-12-07 | Structural + financial writes via RPC; soft delete; per-trip realtime channel. | Proposed (Phase 3+) |
| 2026-12-07 | Eligibility reference time = expense `occurred_at` (G2). | **Needs owner confirmation** |
| 2026-12-07 | "Explore demo" via anonymous auth + `clone_demo_trip()` (G17). | **Needs owner confirmation** |
| 2026-12-07 | Roadmap deviations (finance core early; 3a/3b split; realtime in 3a; deploy in Phase 1; incremental demo seed). | **Needs owner confirmation** |
| 2026-12-07 | Phase 1: foundation RPCs implemented in SQL up front; trips/members write-protected from clients; completed trips frozen at DB level. | Decided |
| 2026-12-07 | Phase 1: no fake backend; missing env → "Connect the database" page. Env names `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. | Decided |
| 2026-12-07 | **Phase 2:** `create_trip` creates **no stops**; the three canvas sections are derived from the trip row, to avoid a temporary route model conflicting with Phase 3a (owner's brief). Supersedes the earlier "extend `create_trip` with skeleton stops" note. | Decided (owner) |
| 2026-12-07 | **Phase 2:** return destination is `trips.return_label`, `NULL` = "return to the starting location" (follows origin edits). | Decided |
| 2026-12-07 | **Phase 2:** supported currencies enforced in the database (18 codes); the client list mirrors it. | Decided |
| 2026-12-07 | **Phase 2:** base currency is **not client-editable** at all (no column grant). A later RPC will allow changing it only while no expense exists, so recorded money can never be reinterpreted. (The brief said "may be editable"; this is the safe subset.) | Decided |
| 2026-12-07 | **Phase 2:** invitations = the existing static join code. No expiry and no per-invite revocation; revocation = replace/disable the code (admin). The UI says so rather than showing a fake expiry. | Decided |
| 2026-12-07 | **Phase 2:** members may *see* the join code and invite; only admins rotate/disable (PROJECT_PLAN §12). | Confirmed |
| 2026-12-07 | **Phase 2:** settings edits are plain column `UPDATE`s with `.eq('version', …)` rather than an RPC (AGENTS.md §3); a stale version matches no row and the UI says to reload. | Decided |
| 2026-12-07 | **Phase 2:** new member's physical participation defaults to their join time (PROJECT_PLAN §13); the Members view labels "joined the workspace" and "participation" separately and says editing comes later. | Decided |
| 2026-12-07 | **Phase 2:** targeted Realtime only (that trip's `trips` row + `trip_members`), with refetch on tab focus; no global subscriptions. | Decided |
| 2026-12-07 | **Phase 2:** workspace uses its own shell (no site footer); view navigation is one `<nav>` — tab row on desktop, bottom tab bar on phones. | Decided |
| 2026-12-07 | **Phase 2:** no new npm dependencies; native `<dialog>` for modals. | Decided |
| 2026-12-07 | **Phase 3:** 3a + 3b delivered together (owner's brief). | Decided (owner) |
| 2026-12-07 | **Phase 3:** revision lives in its own `trip_routes` table, not on `trips`, so itinerary edits don't bump `trips.version` and spuriously conflict Settings edits. | Decided |
| 2026-12-07 | **Phase 3:** the itinerary is created idempotently by `ensure_route` on first open (not by `create_trip`), matching the Phase 2 decision that `create_trip` creates no stops. Safe under simultaneous opens (verified). | Decided |
| 2026-12-07 | **Phase 3 deviation:** no `group_id` / group table yet. The `location_group` node type is just a place category now; Phase 4 adds the groups table and the column together. | Decided |
| 2026-12-07 | **Phase 3:** the three anchor stops' names are kept in two-way sync with `trips.origin_label / destination_label / return_label` by trigger, so Settings and the canvas never disagree. | Decided |
| 2026-12-07 | **Phase 3:** "Delete" soft-deletes the stop and its two legs and creates a fresh unspecified A→B leg (so the path stays simple). When inserting onto a connection that has info, the user must choose which new leg keeps it (first / second / none). | Decided |
| 2026-12-07 | **Phase 3:** moving a stop swaps it with its neighbour and adopts the neighbour's chapter; chapters must stay monotonic (departure → exploration → return); anchors cannot be moved or deleted. | Decided |
| 2026-12-07 | **Phase 3:** on-canvas mode/"+" buttons are counter-scaled up to 2× when zoomed out so touch targets stay ≈ 44 px; the canvas opens at ≥ 55 % zoom (fit-all stays available from the Fit button). | Decided |
| 2026-12-07 | **Phase 3:** edit rights = any active member (Admin or Member) of a non-completed trip, as briefed. PROJECT_PLAN §12's matrix is unchanged for later phases. | Decided |

## 6. Verification walkthrough and test-data cleanup

**Done 2026-12-07 on the hosted project** — see §7. To re-run the live API script: it lives outside the repo (session scratchpad), so it is not reproducible from the repo; the equivalent DB behaviour is covered by `tests/db/rls.test.ts`.

### Cleaning up test data on the hosted project
Verification runs leave throwaway accounts (`tripsplit-livetest-…@example.com`) and trips (some named `__live_test__…`, some created through the UI as "Manali Diaries"). Direct user deletion fails because of `ON DELETE RESTRICT`, so run in the SQL Editor, in this order (the first four statements are new since Phase 3 — route tables also restrict deletes):
```sql
delete from public.stop_layout
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.legs
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.stops
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.trip_routes
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.trip_members
 where user_id in (select id from auth.users where email like 'tripsplit-livetest-%@example.com')
    or trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.trips
 where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com');
delete from auth.users where email like 'tripsplit-livetest-%@example.com';
```
(`profiles` rows cascade from `auth.users`.) Phase 3 test trips are named `__live_test__ Phase3 route`, `__live_test__ UI Manali`, `__live_test__ UI 36 stops` (accounts `tripsplit-livetest-p3*`, `…-ui-*`). Do this before the demo/submission so the public project is clean. **This SQL has not been executed** (the route-table deletes are untested; if one errors, it tells you which table to clear first).

## 7. Test results (actual, 2026-12-07 evening, this machine)

| Check | Result |
|---|---|
| `npx tsc -b` (strict) | ✅ exit 0 |
| `npx eslint .` | ✅ exit 0 |
| `npx vitest run` | ✅ 4 files, **87 tests passed** (55 DB/RLS incl. the hosted-script run + 32 unit) |
| `npm run build` | ✅ (JS 224 kB + lazy `App` chunk 408 kB; CSS 31 kB) |
| New DB tests (PGlite, roles emulated) | ✅ return label stored/NULL, atomic create (no orphans on failure), invalid dates/currency/blank name, 5-arg compat, currency column locked, admin settings edit + version bump, member cannot edit / touch protected columns / self-promote, stranger sees nothing, preview host name + already_member, join idempotent, invite never grants admin, completed trip refuses joiners and edits |
| **Hosted live API run — 43 checks, 3 accounts, real GoTrue + PostgREST** | ✅ **all passed** (create with return label; atomic admin membership; invalid dates/currency/blank name rejected with no orphan trip; preview limited fields + host name; join via lower-case code; repeat joins idempotent; embedded member names visible to co-members; stranger sees no trip/members/other profiles and cannot edit or toggle joining; member cannot edit settings or write `join_code`/`status`/`currency_code`/`join_enabled`; admin partial update bumps `version`; stale version matches no row; end-before-start rejected; currency not client-writable; return label clearable; member cannot self-promote via UPDATE or RPC; member cannot rotate; disable → preview empty + join rejected; rotate → old code dead, new code joins as member). _Note: my first two runs of this script reported 7 FAILs that were bugs in the PowerShell helper (single-row results lost `.Count`), visible in the failing checks' own output; I fixed the helper and the third run was clean. Each run created 3 accounts/1–2 trips (cleanup SQL above)._ |
| Browser, desktop-width session on `localhost:5173` (user A) + second session on `[::1]:5173` (user B) | ✅ empty-state dashboard; create-form required-field, end-before-start and missing-return validation with focus on first error and values kept; create → workspace (one trip despite a deliberate double click); invite dialog; Esc closes dialog; signed-out invite link → login → sign-up → **resumes the invite** → preview → Join (double-clicked: one membership); B sees both members with correct roles; B's settings read-only; A's open tab showed "2 members" and later a rename (made via API) **with no reload**; admin edit of destination + return in the UI saved and appeared live in B; malformed code and unknown code messages; already-member visit shows "already part of this trip"; logout → login resumes the invite link; trips persist after logout/login; unknown trip id → "Trip not found" |
| Responsive: 375×812 and 1280×800 emulation | ✅ no horizontal overflow on `/trips`, `/trips/new`, `/join/…`, and all six workspace routes at 375 px; header = 2 short rows + bottom tab bar; all interactive targets ≥ 44 px after fixing two (brand link, header member-count link); desktop shows tab row + large canvas |
| Console | ✅ no application errors on a fresh load. Two `ERR_CONNECTION_CLOSED` resource errors appeared on the second tab exactly between Vite hot-reload updates (dev-server artefact); a 400 on the first tab is the deliberate wrong-password test from earlier. |
| Phase 1 regression (auth, route guards, DB security) | ✅ existing 40+ DB tests unchanged except three assertions that reflect the new error codes / preview shape; login/logout/redirects re-exercised in the browser |
| Clipboard copy success | ⚠️ **not verified** (blocked in the embedded browser; fallback message verified) |
| Realtime reconnect / hosted `verify_security.sql` re-run after 0002 / non-Chromium browsers / screen reader | ⚠️ **not verified** |

## 7a. Phase 3 test results (2026-12-07 evening, this machine)

| Check | Result |
|---|---|
| `npm run typecheck` / `npm run lint` | ✅ 0 errors |
| `npx vitest run` | ✅ 7 files, **142 tests** (88 DB incl. 33 route tests + `verify_security.sql` run; 54 unit incl. 17 route-domain and zoned-time tests) |
| `npm run build` | ✅ (index 224 kB; lazy CanvasView chunk 279 kB; App 424 kB) |
| **Hosted live API run, 3 accounts, 43 checks** | ✅ all passed: 3 simultaneous first opens → one itinerary; A inserts / B sees; independent leg modes; version-guarded edit conflict (0 rows); unrelated user C denied everywhere; structural columns and hard delete denied; two parallel inserts on one revision → exactly one wins, other `route_conflict`, retry works; info retention first/second; move/delete/anchor protection; layout save/reset leaves revision and order unchanged; absurd positions rejected; label sync; 34 sequential inserts → valid 40-stop route (`get_route` ≈ 0.9 s, longest `order_key` 4 chars) |
| **Browser, two sessions (A `localhost`, B `[::1]`)** | ✅ first-open creation; insert via "+" dialog; retention dialog; mode change → train-track style, visible live in the other session; drag → exactly one `set_stop_positions` call per gesture, synced; Auto Arrange synced; move earlier/later; delete with confirmation (A→B reconnected as "not decided"); origin/return panel shows "can't be deleted"; **UI stale-revision test**: dialog open, competing insert made, submit → "Someone else just changed the route…", latest route loaded, dialog kept, retry succeeds; Timeline matches the canvas |
| 36-stop route (desktop pane) | ✅ 36 nodes / 35 edges rendered; synthetic wheel-zoom stress ≈ 50 fps |
| Mobile 375×812 | ✅ no horizontal overflow; bottom sheet for details (mode buttons readable, 44 px); bottom tab bar; on-canvas buttons 44 px after counter-scaling fix |
| Not verified | ⚠️ real touch gestures/pinch on a physical device (emulation sends mouse events); other browsers; screen reader; hosted `verify_security.sql`; true many-client parallel load beyond the 2- and 3-way tests |

## 8. Known bugs / limitations / mocks

- **Mocks: none.** Phase 3 known issues:
  - xyflow only draws connections after it has measured the nodes, which needs a *visible* page; in a hidden/background tab connections can be missing until it is shown again (seen only in test tabs; resolves on focus).
  - Below ~70 % zoom the "+"/mode buttons are counter-scaled (max 2×); at the 20 % minimum zoom they are ≈ 18 px — use the Fit/Jump controls.
  - Drag positions are saved per gesture; if two people drag the *same* card simultaneously, last write wins (visual only, by design).
  - Realtime reconnect after a network drop is still unverified (refetch on focus works).
  - Repeated inserts at the same spot lengthen `order_key`s; no rebalance is implemented (measured: longest key 4 chars after 34 sequential inserts; a 43-stop mixed-ops DB test stays valid).
  - Several stops cannot be dragged as a group, and drag is mouse/touch only (keyboard users use the panel's earlier/later buttons).
  - Estimated costs, group nodes, day partitions and check-in/out are not built (Phases 4–5).
- The Expenses, Members-participation and Analysis views remain honest placeholders where later phases apply.
- Invites never expire; there is no per-invite revocation; no `join_trip` attempt throttling.
- `useWorkspaceData` swallows background-refresh errors by design (keeps showing the last good data); a persistent outage is only surfaced on the next explicit load.
- Two `<dialog>`s can exist on the Members route (layout + view each mount an `InviteDialog`); harmless but slightly redundant.
- `src/types/database.ts` is hand-written; regenerate with the Supabase CLI later.
- Build emits one lazy chunk > 300 kB; revisit in Phase 9.
- Vite 8 / react-router 8 / TypeScript 6 are very new; pin to the previous major if a dependency problem appears.

## 9. Readiness for Phase 4

Ready. Stops carry `node_type`, `subtype`, `section`, `order_key`, per-row `version` and soft delete; legs form one DB-enforced path; layout is separate. Phase 4 (location groups) should add a `groups` table and `stops.group_id` in one migration, enforce contiguity inside the existing structural RPCs (under the same revision lock, validated by an extended `route_assert_valid`), and extend `computeLayout` for collapsed groups. `RouteProvider`, `canvasActions`, the Details panel and `InsertStopDialog` are reusable.

## 10. Recommended next steps

1. Owner: test Phases 2–3 in the browser; OK the push of Phase 3; run `supabase/tests/verify_security.sql` on the hosted project; run the cleanup SQL (§6) before the demo.
2. Smoke-test create-trip, canvas and two-user sync on the live URL (and clipboard copy there); let the friend test.
3. Phase 4 (groups, node categories polish) — or Phase 7a (finance core, pure TS) in parallel.

## 11. Time log

| Time (IST) | Event |
|---|---|
| 2026-12-07 09:00 | Official kick-off (per PS) |
| 2026-12-07 ~19:12 | Phase 0 started |
| 2026-12-07 ~19:30 | Phase 0 docs written; Node, Git installed; repo + remote set; docs pushed |
| 2026-12-07 ~20:20 | Phase 1 implemented and locally verified |
| 2026-12-07 ~20:50 | Hosted verification of Phase 1 done; Phase 1 pushed |
| 2026-12-07 ~21:05 | Phase 2 implemented, hosted-verified; committed locally (later pushed) |
| 2026-12-07 ~22:15 | Phase 3 implemented, hosted-verified (migration 0003, 43 live checks, two-session browser run); committed locally |
