# PROGRESS.md — TripSplit handover

_Last updated: 2026-12-07 ~23:45 IST by Claude Code (end of Phase 4)._
Deadline: **2026-12-08 18:00 IST** · Target submit: ~16:30 IST · Feature freeze: 14:00 IST.

## 1. Current state

- **Phase 4 (location groups, stop categories, transport connectors) is implemented and verified** locally (typecheck, lint, **177 tests**, build) **and against the hosted Supabase project** (migration **0004 applied by the owner, `verify_security.sql` re-run by the owner: passed**; 16-check live multi-user API run; two-session browser walkthrough). See §4b and §7b. **Phase 4 is pushed (`280cc2c`, owner-approved) and live on Vercel** — verified 2026-12-07 ~23:55 IST that the deployed bundles have the same content hashes as the locally verified build (`App-CZS9KGn2.js`, `CanvasView-CfgNVzxY.js`). Not yet clicked through on the live URL itself.
- **Phase 3** (core interactive travel canvas) is verified (§7a) and pushed (`f124a88`, docs `9bddb11`).

### What works in Phase 4 (verified — see §7b)
- **Location groups** (e.g. "Delhi") gather a contiguous run of real stops. On the canvas a group is either an **expanded container** (dashed terracotta frame, header with name, stop count, derived date range, "+ add stop", details, collapse) with its stops and internal connections inside, or a **collapsed postcard card** (name, stamp icon, count, date range, Expand, details). Collapse/expand is **personal** (this browser only, `localStorage`), "Collapse all / Expand all" in the toolbar, and a "Places…" jump menu.
- When collapsed, the connections into and out of the group attach to the card and keep their **real leg ids** (mode badge, "+" and details still act on the real stops); internal connections are hidden, never deleted.
- **Create**: "Add location group" (name + where in the route + first stop) — a group is never empty; or "Start a new group with this stop" from a stop's panel. **Add stops**: "+" in the group header (end of group), "+" on any connection inside the group (automatically joins it), optional "Add to X" when inserting next to a group, "Bring in" the adjacent stop from the group panel, "Add to X" from a neighbouring stop's panel. **Remove** a first/last stop from the group (middle stops are refused because the group would split). **Rename / notes** (version-guarded). **Move the whole group** earlier/later; **change its chapter**; **Ungroup** (confirmation; stops, connections and notes stay). No nesting.
- **Positions**: dragging a group header moves the whole container (children follow); stops inside keep their own offset relative to the container; Auto Arrange resets stops and groups. Dragging never changes order or membership.
- **Stop categories**: Transit (slate, ticket-stub detail), Accommodation (mustard band; check-in/check-out are separate stops), Activity / stop (forest + terracotta pin) with 12 kinds (tea break, food, sightseeing, adventure, shopping, religious, rest, fuel, photo, entertainment, nature, custom). Node footer has a reserved indicators slot (no fake data).
- **Transport connectors**: car/cab (road), bus (wider road, mustard lane marks), train (sleepers + rails), flight (arched dashed), bike (narrow lane), walking (dotted), metro (gold line with light core), unspecified (neutral dashes + "Choose mode"); every line has a direction arrow. Only the **selected** connection animates its vehicle; a toolbar toggle turns motion off, and it starts off when the OS asks for reduced motion.
- **Timeline**: groups are expandable headings (`<details>`) containing their stops and internal connections; the connection leaving the group follows it.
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
- Hosted `supabase/tests/verify_security.sql` (checks 1–60, incl. Phase 4 checks 48–60) was **run by the owner after applying 0004 and passed** (owner's report, 2026-12-07 ~23:25 IST; I did not see the output myself).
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
| 2 Trip creation, join, workspace shell | ✅ done (hosted-verified, pushed, deployed) |
| 3a Route data layer + Timeline + structural RPCs + realtime | ✅ done (delivered with 3b as "Phase 3"; hosted-verified; pushed + deployed) |
| 3b Canvas shell | ✅ done (see above) |
| 4 Groups, node types, transport connectors | ✅ done (hosted-verified; pushed + deployed) |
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
| Supabase project | ✅ migrations **0001–0004 applied**; `verify_security.sql` passed after 0004 (owner-run); "Confirm email" OFF; `.env.local` written (git-ignored) | Apply each new migration **before** pushing code that needs it |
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

## 4b. Implemented in Phase 4

**New dependencies: none.**

**Migration** `supabase/migrations/0004_location_groups.sql` (forward-only; full reference in `docs/DATABASE.md` → "Migration 0004"):
- Tables `location_groups` (id, trip_id, name 1–80, notes ≤ 2000, version, soft delete) and `group_layout` (trip_id, group_id, dx, dy); column `stops.group_id` with a composite FK `(trip_id, group_id)` so a stop can only point at a group of its own trip.
- Invariants (`route_assert_groups`, called from `route_assert_valid` at the end of every structural RPC): no live stop in a deleted group, **no empty live group** (cleanup removes emptied groups), **one chapter per group**, **contiguity** (a group's stops form one run). Violations roll the whole RPC back (`group_not_contiguous`, `group_mixed_sections`).
- RPCs (all revision-guarded except the visual one): `insert_stop` (+`p_group_id`, `p_new_group_name`; forced into a group when inserted between two of its stops; `group_nesting`), `create_group`, `set_stop_group` (add/remove an edge stop), `ungroup`, `move_group`, `set_group_section`, `set_group_position` (visual only, no revision bump); `move_stop` now uses a generic block swap (`route_move_block`: an ungrouped stop or a whole group jumps the whole neighbouring group; a grouped stop reorders only inside its group, `move_leaves_group`); `delete_stop`, `reset_layout`, `get_route` (+`groups`, `group_layout`) updated.
- RLS: members read; clients may UPDATE only `location_groups.name/notes` (version-guarded); every structural change goes through the RPCs. Both tables are in the realtime publication.

**Code**
- Pure/tested: `src/domain/route.ts` (groups in the model: `items`, `groupStops`, `checkMove`/`checkGroupMove`, `insertGroupChoice`, `joinableNeighbours`, `joinableGroups`, `canLeaveGroup`, `groupSectionOptions`, `groupTimeRange`), `src/domain/layout.ts` (rewritten: group containers/cards, child-relative positions), `src/domain/groupView.ts` (new: visible/hidden legs for a collapse state), `src/domain/transport.ts` (categories + 25 kinds), `src/domain/zonedTime.ts` (+`formatZonedDayRange`). Tests: `src/domain/groups.test.ts` (new), `route.test.ts` updated.
- Data: `src/services/route.ts` (+group RPCs, `updateGroup`, `saveGroupPosition`), `src/types/database.ts`, `src/features/trips/messages.ts` (8 new error messages).
- UI: `src/features/route/GroupNode.tsx` (new), `useCollapsedGroups.ts` (new), `TravelCanvas.tsx`, `StopNode.tsx`, `LegEdge.tsx`, `icons.tsx`, `canvasActions.ts`, `DetailsPanel.tsx` (+group panel, stop "Location group" section), `InsertStopDialog.tsx` (+group targets), `schemas.ts`, `RouteProvider.tsx`/`routeContext.ts`; `CanvasView.tsx`, `TimelineView.tsx`; `src/styles/tokens.css` (+slate, slate-deep, mustard-deep).
- DB tests: `tests/db/groups.test.ts` (20 new), `supabase/tests/verify_security.sql` checks 48–60.
- Screenshots: `docs/screenshots/phase4-*.jpg`.

**Group layout and persistence.** Order and membership live only in the database (`stops.order_key`, `stops.group_id`), changed only by revision-guarded RPCs. The layout is derived: each chapter lays out its *items* (standalone stops and groups) left to right; a collapsed group takes a card slot, an expanded group takes a container sized from its stops, and its stops are React Flow child nodes positioned **relative to the container** (activities on the lower row, as elsewhere). Saved drags are offsets from those slots: `stop_layout` for stops (relative to the container for grouped stops), `group_layout` for the container/card. Joining or leaving a group resets that stop's offset (its coordinate space changed). Collapse state is personal (`localStorage` key `tripsplit:collapsed-groups:<tripId>`, default expanded) and changes only the view.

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
| 2026-12-07 | **Phase 4:** a location group is born with its first stop and is removed automatically when its last stop leaves — empty groups never exist, so they can't create phantom stops or legs. | Decided |
| 2026-12-07 | **Phase 4:** groups must be contiguous and in one chapter; only a group's first/last stop can leave it; groups never nest; inserting between two stops of a group puts the new stop in that group. Enforced in SQL, mirrored in `domain/`. | Decided |
| 2026-12-07 | **Phase 4:** "deleting" a group = **Ungroup** only (stops, legs, notes stay). Deleting stops stays a per-stop action. | Decided |
| 2026-12-07 | **Phase 4:** collapse/expand is personal presentation state in `localStorage` (default expanded), never written to the DB. | Decided |
| 2026-12-07 | **Phase 4:** group drag = `group_layout` offset of the container; grouped stops' offsets are relative to their container; a membership change resets that stop's offset. | Decided |
| 2026-12-07 | **Phase 4:** the group date range is derived from the stops' times, never stored. | Decided |
| 2026-12-07 | **Phase 4:** the old `location_group` stop category is kept as the legacy "Place" category (used by the three anchors; `ensure_route` uses the literal) and hidden from new-stop pickers; groups are a separate table. Renaming the enum value was not worth the risk. | Decided |
| 2026-12-07 | **Phase 4:** the start/return anchors are not offered as "join group" suggestions (the DB would allow it); groups containing an anchor cannot change chapter. | Decided |
| 2026-12-07 | **Phase 4:** vehicle animation only on the selected connection; toggle in the zoom panel; off by default under `prefers-reduced-motion`. | Decided |
| 2026-12-07 | **Phase 4 fix (Phase 3 bug):** React Flow 13 treats numeric `padding` as **pixels**; fit/jump now use percentage strings (`'5%'`, `'8%'`), so Jump-to-chapter really fits the chapter. | Decided |

## 6. Verification walkthrough and test-data cleanup

**Done 2026-12-07 on the hosted project** — see §7. To re-run the live API script: it lives outside the repo (session scratchpad), so it is not reproducible from the repo; the equivalent DB behaviour is covered by `tests/db/rls.test.ts`.

### Cleaning up test data on the hosted project
Verification runs leave throwaway accounts (`tripsplit-livetest-…@example.com`) and trips (some named `__live_test__…`, some created through the UI as "Manali Diaries"). Direct user deletion fails because of `ON DELETE RESTRICT`, so run in the SQL Editor, in this order (route tables since Phase 3, group tables since Phase 4 — `location_groups` must go **after** `stops`, which reference it):
```sql
delete from public.stop_layout
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.group_layout
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.legs
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.stops
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
delete from public.location_groups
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
(`profiles` rows cascade from `auth.users`.) Phase 3 test trips are named `__live_test__ Phase3 route`, `__live_test__ UI Manali`, `__live_test__ UI 36 stops` (accounts `tripsplit-livetest-p3*`, `…-ui-*`). Phase 4 added `__live_test__ Phase4 groups` (×2), `__live_test__ P4 pos`, `__live_test__ Manali Diaries` (×2, one partial from a failed seed run) and `__live_test__ 40 stops 5 groups` (accounts `…-p4*`, `…-ui4-*`). Do this before the demo/submission so the public project is clean. **This SQL has not been executed** (the route-table deletes are untested; if one errors, it tells you which table to clear first).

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

## 7b. Phase 4 test results (2026-12-07 ~23:40 IST, this machine)

| Check | Result |
|---|---|
| `npm run typecheck` / `npm run lint` | ✅ 0 errors, 0 warnings |
| `npx vitest run` | ✅ 9 files, **177 tests** (108 DB: 20 new group tests + Phase 3 route tests unchanged + `verify_security.sql` checks 1–60 in PGlite; 69 unit incl. new `groups.test.ts`) |
| `npm run build` | ✅ |
| Group DB tests (`tests/db/groups.test.ts`) | ✅ creation via insert / `create_group`, forced join between two group stops, optional adjacent join, no nesting, name validation, mixed chapters refused, contiguity (non-adjacent add refused, middle removal refused), empty group auto-removed, ungroup keeps stops/legs, whole-group jumps, legs re-pointed, internal-only moves, origin blocked, chapter adoption, `set_group_section`, stale revision on 5 RPCs, position has no revision bump, rename version guard, clients can't write structure, outsiders/cross-trip refused, `route_assert_valid` detects a split, completed trip frozen, 36+-stop mixed-ops run stays valid |
| Domain tests (`src/domain/groups.test.ts`) | ✅ collapsed-edge mapping (boundary legs keep real ids, internal legs hidden, nothing lost), route continuity, layout of containers/cards/child offsets, move/insert/join rules mirror the DB |
| **Hosted live API run, 3 accounts, 16 checks** | ✅ all passed: A creates "Delhi" with its first stop; B sees 6 stops in order; B sets an internal leg to Walking, A sees it; rename version guard (stale editor 0 rows); C (non-member) reads no groups/layout and cannot create/ungroup/move/rename; members can't insert groups or write `stops.group_id` directly; insert between two group stops joins the group; middle-stop removal refused; **two parallel structural edits on one revision → one wins, the other `route_conflict`, route valid**; move group past a stop; group position saved, visible to B, revision unchanged; ungroup keeps every stop, leg and mode. _(First run reported 1 FAIL that was my script expecting HTTP 200 where the void RPC returns 204; re-checked manually and re-ran clean.)_ |
| **Browser, two sessions (A `localhost`, B `[::1]`), demo "Manali Diaries"** | ✅ expanded Delhi container with 6 stops and car/metro/walk/metro/car internal connections, train in and car out; collapsed card with derived "15 Dec – 16 Dec" and boundary connections on the card; group details panel; rename + notes saved and **appeared live for B**; **B collapsed/expanded independently of A** (state is per browser, survives reload); B changed Tea Break→Checkout to Bus, **A saw it live**; "+" in group header added "India Gate" as last stop (cab details kept on the chosen half); "Add location group" created "Old Manali" with "Cafe 1947" between two stops; Solang Valley "Add to Old Manali"; move group earlier (order verified); "+" inside the group shows "goes inside Old Manali"; drag of the group header moved the container and its children, persisted after reload and showed for B; Auto Arrange reset it; Ungroup with confirmation (stops kept); Timeline shows Delhi/Old Manali as expandable headings with internal connections; selected connection animates its vehicle, toggle stops it; 7 arrowheads present |
| All 8 transport styles | ✅ seen on one trip: train, car/cab, metro, walking, bus, bike, flight (arched), unspecified ("Choose mode") — `docs/screenshots/phase4-*-transport-styles.jpg` |
| 33 stops / 5 groups (desktop) | ✅ expanded 41 nodes / 32 connections; Collapse all → 16 nodes / 12 connections (correct); toggle ≈ 0.4–0.7 s in the **dev** build |
| Mobile 375×812 | ✅ no horizontal overflow; toolbar now one scrollable 44 px row (was 5 rows — fixed); canvas 560 px tall; zoom % hidden on small screens |
| Not verified | ⚠️ `prefers-reduced-motion` default (code path only); real touch/pinch on a device; screen reader; other browsers; production-build performance; the group card's own Expand/⋯ buttons are small at low zoom (tapping the card opens the panel, which has a 44 px Expand button) |

## 8. Known bugs / limitations / mocks

- **Mocks: none.** Phase 4 known issues:
  - Moving a stop or group re-points the existing connections, so a connection's mode stays with its position, not with the pair of places (Phase 3 semantics; e.g. after moving "Old Manali" earlier, Bike ended up on Solang Valley → Hadimba Temple). Users re-pick the mode.
  - On-canvas buttons *inside* nodes (⋯, card Expand) are not counter-scaled like the connection buttons; at low zoom they are small. The whole card is tappable and opens the panel with full-size actions.
  - Collapse state is per browser; a new device starts with every group expanded.
  - Hosted test data from Phase 4 runs is still in the shared project (cleanup SQL §6).
- Phase 3 known issues:
  - xyflow only draws connections after it has measured the nodes, which needs a *visible* page; in a hidden/background tab connections can be missing until it is shown again (seen only in test tabs; resolves on focus).
  - Below ~70 % zoom the "+"/mode buttons are counter-scaled (max 2×); at the 20 % minimum zoom they are ≈ 18 px — use the Fit/Jump controls.
  - Drag positions are saved per gesture; if two people drag the *same* card simultaneously, last write wins (visual only, by design).
  - Realtime reconnect after a network drop is still unverified (refetch on focus works).
  - Repeated inserts at the same spot lengthen `order_key`s; no rebalance is implemented (measured: longest key 4 chars after 34 sequential inserts; a 43-stop mixed-ops DB test stays valid).
  - Several stops cannot be dragged as a group, and drag is mouse/touch only (keyboard users use the panel's earlier/later buttons).
  - Estimated costs and day partitions are not built (Phase 5+).
- The Expenses, Members-participation and Analysis views remain honest placeholders where later phases apply.
- Invites never expire; there is no per-invite revocation; no `join_trip` attempt throttling.
- `useWorkspaceData` swallows background-refresh errors by design (keeps showing the last good data); a persistent outage is only surfaced on the next explicit load.
- Two `<dialog>`s can exist on the Members route (layout + view each mount an `InviteDialog`); harmless but slightly redundant.
- `src/types/database.ts` is hand-written; regenerate with the Supabase CLI later.
- Build emits one lazy chunk > 300 kB; revisit in Phase 9.
- Vite 8 / react-router 8 / TypeScript 6 are very new; pin to the previous major if a dependency problem appears.

## 9. Readiness for Phase 5

Ready. The Details panel already shows stops, connections and groups (with parent group and chapter); stop and leg times are stored as UTC instants with trip-timezone input/output (`zonedTime.ts`); `groupTimeRange` derives ranges; check-in/check-out exist as separate accommodation stops (no automatic expenses). Phase 5 (timing, day partitions) can bucket stops/legs by `dayKeyInZone` without schema changes to groups; the node footer's `data-slot="indicators"` is reserved for participants/spend/status indicators.

## 10. Recommended next steps

1. Owner: smoke-test groups on https://trip-split-olive.vercel.app/ (Phase 4 is deployed).
2. Owner: run the cleanup SQL (§6) before the demo/submission.
3. Phase 5 (details panel timing, day partitions) — only when the owner starts it.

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
| 2026-12-07 ~22:50 | Phase 3 pushed; Vercel deployment live |
| 2026-12-07 ~23:45 | Phase 4 implemented, hosted-verified (migration 0004 + verify_security by owner, 16 live checks, two-session browser run); committed locally |
