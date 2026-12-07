# PROGRESS.md — TripSplit handover

_Last updated: 2026-12-07 ~21:05 IST by Claude Code (end of Phase 2)._
Deadline: **2026-12-08 18:00 IST** · Target submit: ~16:30 IST · Feature freeze: 14:00 IST.

## 1. Current state

- **Phase 2 (trip creation, invitations, workspace shell) is implemented and verified** locally (typecheck, lint, 87 tests, build) **and on the real hosted Supabase project** (migration 0002 applied; 43-check live API run with three accounts; two-session browser walkthrough). See §7 for exactly what was and was not verified.
- Phase 1 (foundation, DB, auth) remains verified on the hosted project (35/35 live checks earlier today).
- Git: local `main`, remote `origin` = `https://github.com/HarshilJain12/TripSplit.git` (**private**; must be made public before submission). Phase 1 commits are pushed (`ffc21cb`). **Phase 2 is committed locally only — push needs the owner's OK.**
- **Nothing is deployed** (no Vercel project yet). Only `http://localhost:5173` is configured as the Supabase Auth Site URL.
- "Phase 1.5" is mentioned in the Phase 2 brief but does not exist in the plan; it was read as "Phase 1 + its hosted verification", which is complete.

### What works (verified)
- **My Trips** (`/trips`): personalised heading, Create trip / Join trip buttons, empty state, status-grouped postcard cards (name, route incl. return if different, dates, active-member count, Admin/Member role, status, Open trip). Real data only.
- **Create trip** (`/trips/new`): name, start, destination, dates, currency (default INR), "Return to the starting location" or a custom return destination. Client validation (zod) + server validation; entered data is preserved on error; double-submit guarded (verified with a double click → exactly one trip); creator becomes Admin atomically; lands in the new workspace.
- **Workspace** (`/trip/:tripId/...`): one shared shell; Canvas (default), Timeline, Expenses, Members, Analysis are child routes, plus `/settings`. Compact header (name, route, dates, status, member count, Invite, admin-only Settings gear, account/log out, back to My trips). Tabs under the header on desktop; fixed bottom tab bar on phones.
- **Canvas skeleton**: dotted paper grid, three chapter cards (Departure / Exploration / Return) derived **only** from the trip row (`origin_label`, `destination_label`, `return_label ?? origin_label`). No stops are created; nothing is editable; the page says what comes next.
- **Invitations**: Invite dialog (link, join code, Copy buttons, "doesn't expire" note). Admins can turn joining off/on and replace the code (revocation). `/join/:code` shows a minimal preview (host, name, route, dates, member count, status) and an explicit **Join this trip** button; handles invalid/replaced/disabled codes, already-member, completed trip, network errors, repeat clicks. Signed-out visitors go to `/login?next=/join/CODE` (or sign-up) and resume after authenticating. "Join trip" on My Trips accepts a bare code (any case, with/without hyphen) or a pasted invite link.
- **Members view**: avatar initials, name, Admin/Member, "Joined the workspace" date, participation text ("Travelling from …", default = join time per PROJECT_PLAN §13), real active count. No participation editing (Phase 6).
- **Settings**: admins edit name, origin, destination, return, dates (only changed columns are sent, with a version check against lost updates). Members and completed trips see a read-only view. Currency is displayed but **not editable** (see decisions).
- **Live updates**: a per-trip Realtime channel (`trips` row + `trip_members` rows for that trip only) plus refetch on tab focus. Verified between two sessions (member count, trip rename and settings edits appeared in the other session with no reload).

### What is NOT verified / not done
- **Clipboard success path**: the in-app browser pane blocks clipboard writes, so only the "text is selected — press Ctrl+C" fallback was seen. Copy-to-clipboard in a normal Chrome/Edge tab is **untested**.
- Only one browser engine (the app's built-in Chromium) was used; no Firefox/Safari run.
- Realtime **reconnect** behaviour (network drop → resubscribe → refetch) was not tested; only live delivery and tab-focus refetch.
- Hosted `supabase/tests/verify_security.sql` was **not re-run after migration 0002** (the same script passes in PGlite; the live API run covers the 0002 surface). Re-run it in the SQL editor if you want the extra assurance.
- Screen-reader and full keyboard-only walkthrough (labels, `aria-*`, focus order, 44 px targets, Esc-to-close and focus-into-dialog were checked).
- Not deployed to Vercel; the Auth Site URL / redirect list doesn't include a deployed origin yet.
- Invitation **expiry** does not exist (codes are static; replace/disable is the revocation). `join_trip` still has no attempt throttling.
- Estimated-vs-actual money, expenses, balances, settlement, route data, drag/drop: all later phases by design.

## 2. Phase checklist

| Phase | Status |
|---|---|
| 0 Context & architecture | ✅ done |
| 1 Scaffold, DB foundation, auth, first deploy | ✅ code + hosted Supabase verified; 🟡 **Vercel deploy still pending** |
| 7a Finance core (pure TS + tests) — *proposed early/parallel* | ⏳ not started |
| 2 Trip creation, join, workspace shell | ✅ done (hosted-verified; push + deploy pending) |
| 3a Route data layer + Timeline + structural RPCs + realtime | ⏳ next |
| 3b Canvas shell | ⏳ |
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
| Supabase project | ✅ migrations **0001 and 0002 applied**; `verify_security.sql` passed after 0001; "Confirm email" OFF; `.env.local` written (git-ignored) | Optionally re-run `verify_security.sql` after 0002 |
| Auth Site URL / redirect | 🟡 `http://localhost:5173` | Add the Vercel URL (Site URL + redirect list) once deployed |
| Test data on the hosted DB | 🟡 throwaway accounts/trips from verification runs | Run the cleanup SQL in §6 before the demo/submission |
| Vercel project | ❌ | Import repo, preset Vite, add the two `VITE_SUPABASE_*` env vars |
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

## 6. Verification walkthrough and test-data cleanup

**Done 2026-12-07 on the hosted project** — see §7. To re-run the live API script: it lives outside the repo (session scratchpad), so it is not reproducible from the repo; the equivalent DB behaviour is covered by `tests/db/rls.test.ts`.

### Cleaning up test data on the hosted project
Verification runs leave throwaway accounts (`tripsplit-livetest-…@example.com`) and trips (some named `__live_test__…`, some created through the UI as "Manali Diaries"). Direct user deletion fails because of `ON DELETE RESTRICT`, so run in the SQL Editor, in this order:
```sql
delete from public.trip_members
 where user_id in (select id from auth.users where email like 'tripsplit-livetest-%@example.com')
    or trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.trips
 where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com');
delete from auth.users where email like 'tripsplit-livetest-%@example.com';
```
(`profiles` rows cascade from `auth.users`.) Do this before the demo/submission so the public project is clean. This SQL has not been executed.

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

## 8. Known bugs / limitations / mocks

- No known functional bugs in implemented code. **Mocks: none.**
- The Canvas, Timeline, Expenses and Analysis views are honest placeholders (they say what is missing and show no fabricated data).
- Invites never expire; there is no per-invite revocation; no `join_trip` attempt throttling.
- `useWorkspaceData` swallows background-refresh errors by design (keeps showing the last good data); a persistent outage is only surfaced on the next explicit load.
- Two `<dialog>`s can exist on the Members route (layout + view each mount an `InviteDialog`); harmless but slightly redundant.
- `src/types/database.ts` is hand-written; regenerate with the Supabase CLI later.
- Build emits one lazy chunk > 300 kB; revisit in Phase 9.
- Vite 8 / react-router 8 / TypeScript 6 are very new; pin to the previous major if a dependency problem appears.

## 9. Readiness for Phase 3

Ready. The three decisions Phase 3a depends on are settled: single ordered itinerary (no section-boundary stops), canvas sections derived from the trip row for now, and every future table carries `trip_id`. Phase 3a should add the `stops`/`legs` schema (fractional `order_key`, soft delete, `pos_dx/pos_dy`), structural RPCs, and replace `CanvasView`'s body and `TimelineView`'s placeholder list; the workspace shell, context (`useTripWorkspace`), Realtime channel pattern and `Dialog` component are reusable as-is.

## 10. Recommended next steps

1. Owner: OK the Phase 2 push; run the cleanup SQL (§6) when convenient.
2. Create the Vercel project, set the two env vars, deploy; add the Vercel URL to Supabase Auth Site URL/redirects; smoke-test `/join/CODE` on the deployed origin (also closes the copy-to-clipboard check in a real browser).
3. Phase 3a (route data layer + Timeline + realtime) — or Phase 7a (finance core) in parallel.

## 11. Time log

| Time (IST) | Event |
|---|---|
| 2026-12-07 09:00 | Official kick-off (per PS) |
| 2026-12-07 ~19:12 | Phase 0 started |
| 2026-12-07 ~19:30 | Phase 0 docs written; Node, Git installed; repo + remote set; docs pushed |
| 2026-12-07 ~20:20 | Phase 1 implemented and locally verified |
| 2026-12-07 ~20:50 | Hosted verification of Phase 1 done; Phase 1 pushed |
| 2026-12-07 ~21:05 | Phase 2 implemented, hosted-verified; committed locally |
