# PROGRESS.md — TripSplit handover

_Last updated: 2026-12-08 ~15:05 IST by Claude Code (V2 + guided tour merged into `main` and live — see §16; Phase 13 tour — §15; Phase 12 redesign — §14)._
Deadline: **2026-12-08 18:00 IST** · Target submit: ~16:30 IST · Feature freeze: 14:00 IST (lifted by the owner at ~14:20 IST for Phase 13 only — see §15).

## 1. Current state

- **V2 is in production** (owner-approved, 2026-12-08 ~15:00 IST): `visual-redesign` fast-forwarded into `main` at `56a06bc` and deployed by Vercel; the live site serves the same bundle as the verified local build and the guided tour was walked through on it (§16). V1 stays recoverable from `v1-stable` / `backup/v1-stable` (§13).
- **Phase 13 — interactive guided tour done on branch `visual-redesign`** (§15): first-visit invitation, a 10-step spotlight tour over the real UI (canvas → Timeline → Members → Expenses → Analysis), and a Help (?) button to replay it plus a controls reference. No dependency, no database change (per-user preference in `localStorage`). Typecheck, lint, **370 tests** (361 + 9 new) and build pass; walked through in headless Edge at 1440×900 and 390×844 plus edge cases. **Pushed (owner-approved, 2026-12-08 ~14:40 IST) → Vercel preview** `trip-split-git-visual-redesign-parole-jewellers.vercel.app` (Ready, commit `b26b36a`; behind Vercel login) — **the owner checked the tour there and confirmed it works.** Not merged to `main`, not in production.
- **Phase 12 — V2 visual redesign done on branch `visual-redesign`** (§14): presentation-only "authentic travel journal" look. Typecheck, lint, **361 tests** (357 V1 + 4 new) and build pass; screenshots reviewed at 1440 px and 390 px. **Not merged to `main`, not in production.** Pushing the branch (for a Vercel preview) waits for the owner's approval.
- **Phase 11 — V1 stable backup secured** (§13): tags `v1.0.0` and `v1-stable` and branch `backup/v1-stable` all point at **`8f42cfc`**, pushed to GitHub. Redesign work happens on **`visual-redesign`** only; production keeps deploying from `main`.
- **Phases 9–10 (V1 polish, demo, final verification) are done** locally (typecheck, lint, **357 tests**, build) **and against the hosted project** (migration **0011 + `supabase/seed/demo_companions.sql` applied by the owner**, `verify_security.sql` incl. new checks 115–118c passed (owner-run, companions present so 118–118c ran); **27/27 consolidated live API checks** covering the whole edge-case matrix; demo trip created on the hosted API and inspected in the browser; 320 / 375 / 390 / 768 px sweep). See §4g and §7g, and the **PS compliance checklist in §7g**.
- **Pushed (`8bef6d8`, owner-approved) and live on Vercel** since 2026-12-08 ~12:14 IST: the live `index.html` references the same bundle as the verified local build (`index-Zn0-tabo.js`; `App-D9WM42S_.js` contains `create_demo_trip`); `/trips`, a deep trip link and `/signup?next=…` return 200. **On the live URL**, signed in as the disposable admin, "Open the demo trip" created a new demo and opened its canvas (28 canvas nodes rendered); its Analysis shows ₹88,100, 97 % of ₹90,000, 3 payments / ₹34,999.99.
- **V1 is feature-complete.** No mocks. P2 items not built: receipts, mark-as-paid, FX. The stable V1 commit hash is recorded in §9 once pushed; the `v1.0.0` tag and the V2 branch are **not** created (owner's instruction).

### What works in Phases 9–10 (verified — see §7g)
- **Per-user demo trip:** "Try the demo trip" on My trips (and in the empty state) and on the landing page (logged out: sign-up → `/trips?demo=1` shows an "Explore a ready-made trip" card). `create_demo_trip()` builds **"Manali Diaries (demo)" owned by the caller only**: 4 members (you + dormant companions Riya / Karan / Neha that nobody can sign in as), 15 stops (Delhi group of 6, "Lahaul day trip" group, skipped Rohtang Pass, return via Manali Volvo stand → Delhi ISBT), train / cab / metro / walk / scooter / bus / flight legs + one unspecified, two overnight journeys, a TBD flight time, late joiner Neha (from Manali), early leaver Karan (after Solang), 13 expenses (advance package with an exact split, an advance train booking with a use date, equal splits with remainders, a single-person purchase, a 3-person paragliding stop), estimates on upcoming items, budget ₹90,000. Ongoing (started 6 days ago, ends tomorrow). Hosted: created in ~0.8 s; another account reads nothing of it; balances reconcile (₹88,100; you +34,999.99; 3 payments).
- **Landing page:** "Get started / Sign in / Try the demo trip" and four short feature cards (no statistics).
- **Fixes from the audit:** "Invite friends" hidden on completed trips (it was the primary button there); Analysis overflowed horizontally on phones when there are many day buckets (`sr-only` labels escaped the chart's scroll box) → fixed; Everyone/Mine toggle and canvas "Places…" select raised to 44 px.
- **Network failure:** with every request failing, opening a trip shows "We couldn't open this trip — Could not reach the server…" with **Try again**, which recovers once the network is back (verified in the browser by failing `fetch`).

- **Phase 8 (trip report, settlement, close/reopen) is implemented and verified** locally (typecheck, lint, **351 tests**, build) **and against the hosted Supabase project** (migration **0010 applied by the owner**, `verify_security.sql` incl. new checks 105–114b passed (owner-run); **20/20 live API checks** incl. **6 rounds of a close racing a concurrent expense**; two-session browser run; 320 / 390 px). See §4f and §7f. **Pushed (`4aa6b56`, owner-approved) and live on Vercel** since 2026-12-08 ~11:15 IST: the deployed bundles have the same content hashes as the verified local build (`index-N1Y2ZkwN.js`, `App-CiHNhiDq.js`), and the live Analysis page of the demo trip loads signed in as the admin with the final figures (₹12,600, 84 % used, 3 payments / ₹4,900, Reopen offered).
- ⚠️ **Limitation found while writing the cleanup SQL:** once a trip is completed, its expenses cannot be hard-deleted (the 0010 guard also fires on the cascaded allocation deletes), so the test-data cleanup must reopen test trips first (§6 SQL updated). No app feature deletes trips. A follow-up migration could drop DELETE from that trigger (§10).

### What works in Phase 8 (verified — see §7f)
- **Trip report (Analysis view)** for every member, live while the trip is open ("Preliminary report") and frozen once closed ("Final report — closed on … by …"): financial overview (total, budget, remaining / over, % used with a bar), **Settle up**, **Paid vs share** per member (bars + exact figures), **By category** (SVG doughnut + table with amounts and shares), **Day by day** (bars by the day each expense was *paid*, trip time zone, with "Before the trip" / "After" buckets and an expandable table with running totals), **Estimated vs actual** (per scope: journeys / stays / places — estimates only against expenses linked to the same items; items with no expense are counted, not treated as ₹0), **Travel recap** (planned days, days from start to close, stops done / skipped, activities, groups, planned transport modes incl. "Not decided") and **The journey** (chapters → stops / collapsed groups with the onward mode).
- **Settlement:** deterministic, integer-only. **Exact minimum number of payments** (bitmask DP over zero-sum subsets) for up to **16 people with a non-zero balance**; above that a **deterministic largest-first plan labelled "Simplified"** that still settles everyone exactly. Ties by `(joined_at, id)`. "Everyone / Mine" toggle, "You pay / receive … in total", an all-settled state. Rajasthan demo: Riya → Aman ₹1,700, Karan → Aman ₹2,900, Neha → Aman ₹300 (3 payments, ₹4,900).
- **Close trip (admin only)** from the report or the Trip status card (Members / Settings): a confirmation with the final total, expense count and the payment list. The database closes **only if the ledger still matches what the admin saw** (fingerprint); otherwise "Someone added, edited or deleted an expense while you were reviewing…" and the summary reloads. After closing: expenses, budget, itinerary, participation and joins are refused **by the database**; everyone's view switches to "Final" live.
- **Reopen trip (admin only)** with a confirmation; the report becomes preliminary again and edits work.
- **Not built (P2, by decision):** mark-as-paid / recorded settlement payments, a node-and-arrow settlement diagram (the plan is shown as payment cards). No fake buttons.

- **Phase 7 (expense engine, contextual expenses, estimates) is implemented and verified** locally (typecheck, lint, **308 tests**, build) **and against the hosted Supabase project** (migrations **0008 and 0009 applied by the owner**, `verify_security.sql` passed after each (owner-run); **20/20 live API checks** incl. true parallel edits/creates; two-session browser run; 390 px mobile). See §4e and §7e. **Pushed (`eb4b50e`, owner-approved) and live on Vercel** since 2026-12-08 ~03:40 IST: the deployed bundles have the same content hashes as the verified local build (`index-CHoVBQxZ.js`, `App-CfzNCrhB.js`), and the live Expenses page of the demo trip loads signed in with the exact demo balances.
- ⚠️ **Bug found and fixed during hosted verification:** with 0008 alone, **every expense save failed on the hosted DB** ("permission denied for function expense_assert_balanced"). The allocation-sum constraint trigger is deferred, so it fires at COMMIT, after the RPC's SECURITY DEFINER scope, as the `authenticated` role. Fix = migration **0009** (the trigger functions + helper run as their owner). Neither the PGlite suite nor `verify_security.sql` (which rolls back, so deferred triggers never fire) could catch it; CHECK 104 + a DB test now pin the fix structurally. Nothing was deployed with the bug (Phase 7 code was never pushed before 0009).

### What works in Phase 7 (verified — see §7e)
- **One ledger, three contexts.** An expense is general, on a stop, or on a journey (leg); all of them sit in the same ledger and the same totals. Fields: title, amount (exact minor units, per-currency exponent), category (Stay / Food / Transport / Activities / Shopping / Other), paid by (anyone may record for another payer), when, regular vs **advance / fixed** (+ optional "used on" moment), split **equally** or **exact amounts**, notes. Equal split remainder goes to the earliest joiners (`joined_at`, `id`); exact split must sum exactly (live total / allocated / remaining with the signed difference).
- **Eligibility suggestion** (who was travelling then): late joiners / early leavers are unticked and explained ("Not joined yet", "Had left"); members can't include them; an **admin can override** with an explicit tick + optional reason (stored as `override_by` / `override_reason`). An advance is judged at the moment of use, not the payment date. The stored allocations are the truth; later travel-date edits never touch them.
- **Where you add them:** a primary **"Add expense" button in the workspace header on every view** (icon-only on phones), the Expenses page, and **"Add expense to this stop / journey"** in the canvas/Timeline details panel (context, category, moment and participants pre-filled). Edit / delete (with confirmation) by the **recorder or an admin**, version-checked; others see a read-only view.
- **Expenses page:** total spent, **you paid / your share / your balance**, member balances (paid − share; positive = owed; left members kept), budget & estimates card, history with search and filters (category, payer, day, general/stop/journey, regular/advance), filtered total, empty states, reconciliation alert if paid ≠ consumed.
- **Canvas & Timeline totals:** stop cards, journey chips, collapsed group cards and Timeline rows show the recorded actual (never "₹0"/"Free" when nothing is recorded); an item with only an estimate shows it dashed and italic ("est. ₹15,000"); with both, the card shows the actual and the tooltip / accessible name / panel give the estimate ("₹9,000 spent (1 expense), estimated ₹15,000"). A collapsed group's total = its stops + journeys *between* its stops (connections into/out of the group are not counted, so nothing is double-counted).
- **Estimates & budget:** any member sets an estimate on a stop/journey in its panel (field-level save, like other fields); an admin sets a trip budget. The Budget card keeps **budget vs actual** and **estimates vs the actuals linked to those items** apart; estimates never enter totals or balances (test-enforced). "Record the estimate as an actual expense…" is an explicit action that opens the form pre-filled.
- **Route edits keep money:** deleting a stop/journey keeps its expenses (shown as "Amber Fort (removed stop)"); inserting a stop on a journey keeps that journey's expenses on the half you choose (the dialog says so); nothing is duplicated or lost.
- **Live sync:** expenses are in the realtime publication; other members' adds/edits/deletes update totals, balances, badges and panels without reload (verified with two sessions).
- **Receipts (P2): not built** — documented as pending.

- **Phase 6 (collaboration, member participation, real-time sync) is implemented and verified** locally (typecheck, lint, **249 tests**, build) **and against the hosted Supabase project** (migrations **0006 and 0007 applied by the owner**, `verify_security.sql` passed after 0006 (owner-run); **25/25 live API checks**; two-session browser run; 390 px mobile). See §4d and §7d. **Pushed (`428f6c8`, owner-approved) and live on Vercel** since 2026-12-08 ~02:25 IST: the deployed entry/app bundles have the same content hashes as the verified local build (`index-ZJ6rUBHQ.js`, `App-D7B7bpyh.js`, which contains the Phase 6 code), and the live Members page of the demo trip loads signed in (summary 4 / 2 / 2 / 0, statuses, admin actions).
- ⚠️ **Incident (fixed):** applying 0006 added a second `trip_members → profiles` foreign key (`participation_set_by`), which made the client's `profiles(display_name)` embed ambiguous in PostgREST (`PGRST201`), so **no trip could be opened on the live site** from ~01:40 until the owner applied hotfix **0007** at ~02:00 IST (it drops that FK). Confirmed afterwards: the Phase 5 query returns 200 again and the deployed site opens trips. The Phase 6 client now names the relationship (`profiles!user_id`), and a DB test + `verify_security` CHECK 84 guard against a repeat. The PGlite tests could not catch this: they don't go through PostgREST.

### What works in Phase 6 (verified — see §7d)
- **Members page**: summary tiles (Members / Travelling now / Joining later / Have left), per-member card with initials, Admin/Member label, status chip (*Travel dates not set*, *Joins later*, *Travelling*, *Left the trip* — text, not colour only), "Joined the workspace" date, and "Travels with the group: From 8 Dec · 10 AM at Hotel Check-in / Until 11 Dec · 8 AM at Mall Road Bus Stand"; an unconfirmed default says "— default (trip start), not yet confirmed". Read-only workspace access is labelled separately ("Read-only (no longer editing)").
- **Admin travel-dates editor** (dialog): joining stop (optional) with a one-click "Use the stop's arrival: …" suggestion (never copied automatically), required date + time, "From the start of the trip", "Joined just now" (ongoing trips); "Leaves before the trip ends" with leaving stop, "Use the stop's departure", "Left just now", and the note that leavers keep access, expenses, balance and settlement. Validation (leave after join); "Confirm early departure" wording. Saved with the expected old window (concurrent admin edits → conflict message).
- **Role change** with confirmation (Make admin / Make member); the database keeps at least one admin.
- **Trip lifecycle card** (Members and Settings): admins "Start the trip" (confirmation) → *Ongoing*, `started_at` recorded and shown ("On the road since 8 Dec · 1:53 AM"). No Close button yet (Phase 8).
- **Who's taking part** on every stop and journey (details panel, any active member): "Everyone travelling then" (follows travel dates) vs "Only selected people" (fixed list; new members are not added), checkbox list with initials and reasons ("Joins the group 9 Dec · 12 PM", "Left the group …", "Joins or leaves during this day", "Leaves during this journey — check", "Outside their travel dates — only an admin can add them"), "Select everyone travelling then", "Clear", search when > 8 members, tentative note for undated items. Each tick saves at once and merges with other people's ticks.
- **Indicators**: canvas cards and Timeline stops show initials + "3/4" (+ checklist icon when the list is explicit, italic when tentative); journey chips/Timeline connections show the count only when not everyone travels; group panel "Taking part: Mixed · 2–4 of 4 per stop". Full sentence in the accessible name/tooltip.
- **Field-level conflicts**: stop/leg edits send only the changed fields + the value each had when editing began. Different fields edited by two people both survive; the same field edited by both shows "Someone else changed the name of this stop" with **Use their version** / **Keep mine (overwrite on save)**, and Save is disabled until resolved. Untouched fields update live inside an open form.
- **Sync status** in the header: Synced / Saving… / Connecting… / Reconnecting… / Connection interrupted (offline) / Couldn't save (10 s notice), announced politely; a channel that comes back or the browser going online triggers a re-read.
- **Deleted while open**: "This stop was deleted by another member. Any unsaved edits to it couldn't be kept." (+ journey / group variants) with a Close button.

### What works in Phase 5 (verified — see §7c)
- **Phase 5 (timing, dynamic day partitions, chronological planning) is implemented and verified** locally (typecheck, lint, **209 tests**, build) **and against the hosted Supabase project** (migration **0005 applied by the owner, `verify_security.sql` re-run by the owner: passed**; 11 live API checks; two-session browser run incl. a mobile Timeline edit). See §4c and §7c. **Pushed (68b614c) and live on Vercel** since 2026-12-08 ~01:20 IST (migration 0005 was applied on the hosted DB first).

### What works in Phase 5 (verified — see §7c)
- **Stop schedule** (details panel, canvas and Timeline): planned arrival and departure as a **date plus an optional time**. A date without a time is saved as *date only* and shown as "Time TBD" (never as midnight). "These timings are tentative" checkbox. Derived duration ("4h stay", "1h 30m stay"; hotels in **nights by calendar date**, "2 nights"). Accommodation fields read "Check-in / arrival" and "Check-out / departure"; no expense is created.
- **Status** for every stop: Planned / In progress / Completed / Skipped, picked with one tap in the panel (saved immediately, version-guarded); badge on the card and in the Timeline. Never changed automatically.
- **Journey (leg) schedule**: departs/arrives (date + optional time), derived duration, **overnight indicator** (moon chip "Overnight" / "+1d" on the canvas, in the panel and in the Timeline), "Times incomplete" when only one end is known, **booking notes**. An overnight or multi-day journey stays **one leg**; no stop is created at midnight.
- **Explicit sync** (never automatic): a leg panel offers "Use <stop>’s departure / arrival" (fills the form, then Save) and "Set <stop>’s departure / arrival to …" (writes that stop on click, version-guarded); a stop panel offers "Use the arriving / leaving journey’s time". Offers disappear once the two agree.
- **Validation**: departure before arrival at a stop and arrival before departure of a journey are **rejected** — inline error + disabled Save in the UI, and a database trigger as the real guard (`invalid_stop_times`, `invalid_leg_times`; date-only values compare by calendar day). **Warnings, never blocks**: stop scheduled before an earlier stop in the route, overlapping the previous stop, journey leaving before its stop ends, journey arriving after the next stop starts, stop outside the trip dates. Shown live while editing, on cards (⚠ + tooltip), on journey chips, in the Timeline, and as a toolbar "N schedule warnings" button that opens the first one.
- **Dynamic day partitions on the canvas**: a subtle dashed vertical separator with a flag "DAY 02 · 16 DEC" before the first stop of each new calendar day, numbered from the trip start date, computed from the **dates in itinerary order** (never from coordinates). They sit independently of the Departure/Exploration/Return chapters, also **between stops inside an expanded group** (the separator moves with a dragged group), and the layout opens a 40 px gap for each. Dragging a card never changes a date; Auto Arrange lines everything up with the day gaps. The flag scales up when zoomed out so it stays legible.
- **Cards**: "16 Dec · 11 AM–3 PM", "16 Dec · Time TBD", "16 Dec · Arrival 11 AM", "16 Dec · Departs 10 PM", "16 Dec 8 AM – 18 Dec", "Unscheduled"; second line duration · Tentative; status badge.
- **Group date summaries** (derived): "17–19 Dec · Day 3–5 · 3 stops" on the container header, the collapsed card, the group panel and the Timeline; nothing when no stop is dated.
- **Timeline**: chapters → **day headings** ("Day 2 · Wed 16 Dec") → groups → stops with an aligned time column ("08:00 AM", "Time TBD", "—") → connections (mode, times "10 PM → 11 AM (+1) · 13h", overnight, incomplete, warnings). A group spanning days appears once per day ("Location group · continued"). Undated stops stay in place. **Tapping a stop, connection or group opens the same details panel** as the canvas (right drawer on desktop, bottom sheet on phones), including "add a stop to this group".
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
- **Members view**: _(rebuilt in Phase 6 — see above; the default participation start for a **planning** trip is now the trip start, for an ongoing trip the join time)._
- **Settings**: admins edit name, origin, destination, return, dates (only changed columns are sent, with a version check against lost updates). Members and completed trips see a read-only view. Currency is displayed but **not editable** (see decisions).
- **Live updates**: a per-trip Realtime channel (`trips` row + `trip_members` rows for that trip only) plus refetch on tab focus. Verified between two sessions (member count, trip rename and settings edits appeared in the other session with no reload).

### What is NOT verified / not done
- **Clipboard success path**: the in-app browser pane blocks clipboard writes, so only the "text is selected — press Ctrl+C" fallback was seen. Copy-to-clipboard in a normal Chrome/Edge tab is **untested**.
- Only one browser engine (the app's built-in Chromium) was used; no Firefox/Safari run.
- Realtime **reconnect** after a real network drop was not tested. Phase 6 added channel-status tracking + refetch on resubscribe/online; only the browser offline/online events were simulated (indicator: Connection interrupted → Synced).
- Hosted `supabase/tests/verify_security.sql` (checks 1–60, incl. Phase 4 checks 48–60) was **run by the owner after applying 0004 and passed** (owner's report, 2026-12-07 ~23:25 IST; I did not see the output myself).
- Screen-reader and full keyboard-only walkthrough (labels, `aria-*`, focus order, 44 px targets, Esc-to-close and focus-into-dialog were checked).
- Deployed to Vercel (see §1); clipboard copy and real-device touch on the live URL still untested.
- Invitation **expiry** does not exist (codes are static; replace/disable is the revocation). `join_trip` still has no attempt throttling.
- Phase 8: the **"ledger changed while reviewing"** path of the Close dialog was verified at the database/API level (hosted check 4a) but **not clicked through in the browser**. The race itself was exercised 6× against the hosted API (§7f), not from two browsers.
- Phase 8 charts were checked visually at 1280 / 390 / 320 px in the app's Chromium only; no screen-reader pass of the chart tables.

## 2. Phase checklist

| Phase | Status |
|---|---|
| 0 Context & architecture | ✅ done |
| 1 Scaffold, DB foundation, auth, first deploy | ✅ done (deployed on Vercel since Phase 3) |
| 7a Finance core (pure TS + tests) — *proposed early/parallel* | ✅ delivered inside Phase 7 (`src/domain/{money,split,ledger,expenseEligibility}.ts`) |
| 2 Trip creation, join, workspace shell | ✅ done (hosted-verified, pushed, deployed) |
| 3a Route data layer + Timeline + structural RPCs + realtime | ✅ done (delivered with 3b as "Phase 3"; hosted-verified; pushed + deployed) |
| 3b Canvas shell | ✅ done (see above) |
| 4 Groups, node types, transport connectors | ✅ done (hosted-verified; pushed + deployed) |
| 5 Details panel, timing, day partitions | ✅ done (hosted-verified; pushed and deployed 2026-12-08) |
| 6 Collaboration, roles, participation | ✅ done (hosted-verified incl. hotfix 0007; pushed `428f6c8` + deployed 2026-12-08) |
| 7 Expense engine & estimates | ✅ done (hosted-verified incl. fix 0009; pushed `eb4b50e` + deployed 2026-12-08) |
| 8 Balances, close, analysis, settlement, recap | ✅ done (hosted-verified incl. migration 0010; pushed `4aa6b56` + deployed 2026-12-08) |
| 9 Responsive & journal styling polish | ✅ done (audit fixes, 320–768 px sweep, landing page, demo entry points) |
| 10 Edge-case testing, demo, deploy, README, submission | ✅ done (migration 0011 demo, 27/27 hosted edge-case run, README rewritten); submission form is the owner's step |
| 11 Stable V1 backup (`v1.0.0`) | ✅ done: tags `v1.0.0` + `v1-stable`, branch `backup/v1-stable` at `8f42cfc` (§13) |
| 12 Optional V2 redesign | ✅ done locally on `visual-redesign` (§14); preview deploy pending owner approval; production untouched |

## 3. Setup requirements / remaining steps

| Need | Status | Owner action |
|---|---|---|
| Node 26.14 / npm 11 / Git 2.56 | ✅ installed | — |
| Repo-local git identity | ✅ `Harshil Jain <harshiljain2607@gmail.com>` | — |
| GitHub remote + login | ✅ Phase 1 pushed | OK the Phase 2 push; make repo **public** before submission |
| Supabase project | ✅ migrations **0001–0011 applied** (0011 on 2026-12-08 ~11:35 IST) + `supabase/seed/demo_companions.sql` run once; `verify_security.sql` (checks 1–118c) passed after 0011 (owner-run); "Confirm email" OFF; `.env.local` written (git-ignored) | Apply each new migration **before** pushing code that needs it. **Do not delete the three `demo-*@tripsplit.invalid` accounts** (the demo needs them). |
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

## 4c. Implemented in Phase 5

**New dependencies: none.**

**Migration** `supabase/migrations/0005_timing.sql` (forward-only; reference in `docs/DATABASE.md` → "Migration 0005"):
- `stops.arrival_time_tbd`, `stops.departure_time_tbd`, `stops.schedule_tentative`, `legs.departure_time_tbd`, `legs.arrival_time_tbd` (boolean, default false); check constraints "a TBD flag needs a value".
- `stop_status` gains `in_progress` (`done` is labelled *Completed*).
- Triggers `stops_check_timing` / `legs_check_timing` (insert + update of timing columns only) reject reversed intervals via `timing_in_order()` (exact vs exact = instants; otherwise calendar days in `trips.timezone`). Rows saved before Phase 5 with a reversed interval can still be renamed (the trigger fires only when timing columns change).
- Column grants for the new fields (same pattern as 0003: any active member of a non-completed trip, version-guarded by the client). Helper/trigger functions are revoked from clients. RLS and RPCs unchanged.

**Code**
- Pure/tested: `src/domain/timing.ts` (new: `TimePoint`, `compareTimes`, date/time ↔ input conversion, `formatClock`/`formatClockPadded`, `stayDuration`, `nightsBetween`, `journeyTiming`, card/leg labels, `dayNumber`, `dayMarkerLabel`, `dayHeading`, `dayBreaks`, `groupDateSummary`, `timingWarnings`, `legSyncActions`), `src/domain/layout.ts` (`NODE_H` 108, `DAY_GAP` 40, `dayMarkers`), `src/domain/route.ts` (new fields, `in_progress`). Tests: `src/domain/timing.test.ts` (24).
- Data: `src/services/route.ts` (`StopChanges`/`LegChanges` + flags), `src/types/database.ts`, `src/features/trips/messages.ts` (3 messages).
- UI: `src/features/route/ScheduleFields.tsx` (new: date + optional time input, warning list, overnight chip), `DayMarkerNode.tsx` (new), `DetailsPanel.tsx` (schedule section, status buttons, sync offers, leg journey section, group day summary), `TravelCanvas.tsx` (day breaks → layout, separators, warnings button), `StopNode.tsx` (timing footer, status labels), `LegEdge.tsx` (journey chip), `GroupNode.tsx` (day-range summary), `src/features/workspace/views/TimelineView.tsx` (rewritten).
- DB tests: `tests/db/timing.test.ts` (8), `supabase/tests/verify_security.sql` checks 61–67.
- Screenshots: `docs/screenshots/phase5-*.jpg`.

**Day partition architecture.** `dayBreaks(stops in itinerary order)` walks the route once: each stop's day is its arrival day, else its departure day (trip timezone); a break is placed before the first stop of each *later* day. Undated stops never start a day and stay where they are; a stop dated *earlier* than the running day starts nothing (it gets a "scheduled before" warning instead). The same break list feeds (a) `computeLayout`, which adds `DAY_GAP` before each break — before a standalone stop/collapsed card, or between two stops inside an expanded group — and returns marker x-positions derived from **auto slots** (never from saved drags), and (b) the Timeline, which emits a day heading before the break and splits groups at breaks. Collapsed groups hide their inner separators; their card shows the day range. Day numbers come from `trips.start_date` (Day 1); a day outside the trip shows the date only and the stop gets an "outside the trip dates" warning.

**Date / timezone strategy.** Every stored time is a `timestamptz` instant; every date shown, compared or bucketed is computed in the **trip's IANA timezone** (`trips.timezone`, default `Asia/Kolkata`) with `Intl` — the viewer's browser timezone never changes a day. "Date only" = the flag `*_time_tbd` + an instant at local midnight of that date in the trip zone; the UI never displays that midnight, and any comparison involving a date-only value compares calendar days only (client `compareTimes` and SQL `timing_in_order` implement the same rule).

**Overnight / multi-day handling.** A journey is always one leg row regardless of how many midnights it crosses. `journeyTiming` derives the duration (only when both ends are exact), `overnight` and `daysLater` (calendar-day difference in the trip zone); the canvas chip shows "🌙 13h" / "+1d", the Timeline "10 PM → 11 AM (+1) · 13h · Overnight". No artificial midnight stop, no split leg; the next day's separator appears before the arrival stop. Hotel stays count **nights by calendar date**; outings after a check-in are not flagged as overlapping the stay.

## 4d. Implemented in Phase 6

**New dependency (dev only, declared in README):** `fast-check` 4.x — property tests (AGENTS.md §5 names it). Used for the eligibility boundary rule and order independence.

**Migrations** (forward-only; reference in `docs/DATABASE.md` → "Migration 0006" / "0007"):
- `0006_participation.sql`: `trips.started_at`; `trip_members.join_stop_id`, `leave_stop_id` (composite FKs to stops of the same trip), `participation_set_by`, `participation_set_at`; BEFORE INSERT trigger `trip_members_default_participation` (planning trip → `participates_from` = `start_date` 00:00 in the trip timezone; ongoing → the join moment) + a backfill of untouched defaults on planning trips; `stops/legs.participant_mode` (`all`|`selected`) + `participant_ids uuid[]` (only when `selected`; trigger `check_participant_ids` → `invalid_participants` for non-members/duplicates). RPCs: `set_participation` (admin only; expected old window → `participation_conflict`; `invalid_participation`; never touches role/status), `set_participants(kind, id, mode, add[], remove[])` (any route editor; add/remove merged under a row lock; adding someone whose window doesn't overlap the item is admin-only → `participant_outside_dates`; no revision bump), `start_trip` (admin, planning → ongoing, `started_at` once), `set_trip_status` (now also sets `started_at` once), `update_stop_fields` / `update_leg_fields(id, changes, expected)` (field-level compare; returns `{status:'saved'}` or `{status:'conflict', fields}`; `invalid_fields` for anything not allowed). No new tables, no publication change.
- `0007_member_embed_fix.sql`: drops `trip_members_participation_set_by_fkey` (see the incident in §1).

**Code**
- Pure/tested: `src/domain/eligibility.ts` (new) — `inWindow`, `timeStatus`, `stopReference`/`legReference`, spans, `itemParticipation`/`stopParticipation`/`legParticipation`, `groupParticipationSummary`, **`suggestParticipants`** (the Phase 7 interface), `presenceStatus`, `presenceSummary`. Tests `eligibility.test.ts` (23, incl. 2 fast-check properties and the full Manali scenario).
- Data: `src/services/trips.ts` (`setParticipation`, `setMemberRole`, `startTrip`; members select names `profiles!user_id`), `src/services/route.ts` (`updateStop`/`updateLeg` via the field RPCs, `currentValues`, `setParticipants`), types, messages.
- UI: `src/features/route/{ParticipantSelector,PeopleBadge}.tsx`, `participants.ts` (`useParticipationWindows`, `useRoutePeople`, `peopleSummary`), `useFieldDraft.ts` (per-field drafts + conflicts), `DetailsPanel.tsx` (field drafts, conflict notice, selectors, deleted-item message), `TravelCanvas`/`StopNode`/`LegEdge` (indicators), `src/features/workspace/{TripLifecycle,SyncIndicator}.tsx`, `members/ParticipationDialog.tsx`, `views/MembersView.tsx` (rewritten), `SettingsView`/`TimelineView`/`WorkspaceHeader`; `src/lib/syncStatus.ts` (new store); `src/lib/format.ts` (`initialsOf` skips "(demo)"-style words).
- DB tests: `tests/db/participation.test.ts` (17), rls.test.ts default assertions updated, `verify_security.sql` checks 68–84.
- Screenshots: `docs/screenshots/phase6-*.jpg`.

**Participation model.** *Workspace membership* = `trip_members.status` (`active` edits, `left` read-only) and role. *Physical participation* = `[participates_from, participates_until)` in absolute time (open end allowed), set only by admins; leaving early never changes status or role, so an admin who leaves early stays admin. **Boundary rule:** a member takes part in something happening at instant `t` iff `participates_from <= t < participates_until`. Reference instant: stop = arrival (else departure), journey = departure (else arrival). A **date-only** reference counts only if the whole local day is inside the window (else "joins or leaves during this day", never auto-included). An **undated** item is tentative: in "everyone" mode everyone is listed. Explicit lists (`selected`) are stored member ids and never change when people join; a stored person later outside their dates is flagged, not removed. Group summaries are derived from their stops ("Mixed" when they differ).

**Defaults.** Planning trip: start of the planned first day (trip timezone); ongoing trip: the join moment (never backdated). Marked "default, not yet confirmed" until an admin saves dates.

**Conflict strategy.** Ordinary stop/leg field edits = field-level compare-and-set in one RPC (independent fields merge, same field → explicit conflict). Participant ticks = server-side add/remove sets (concurrent ticks merge). Structural edits = revision-guarded RPCs (unchanged). Travel dates = expected-old-window guard. Groups (name/notes) and Settings remain **row-version** guarded (a concurrent change to another field of the same row is still a conflict there).

**For Phase 7 (expenses).** `suggestParticipants({members, at, tz, context})` returns `{eligible, excluded:[{memberId, reason}], suggested}`; when a stop/leg context with an explicit list is given, it suggests that list. It only *suggests*: the expense's stored allocations are the truth and later window edits must never rewrite them. An **advance expense** (booked before the trip, e.g. tickets) must pass the moment the thing is *used* (the stop/journey time), not the payment time — or the user picks beneficiaries explicitly.

## 4e. Implemented in Phase 7

**No new dependencies.**

**Migrations** (forward-only; reference in `docs/DATABASE.md` → "Migration 0008" / "0009"):
- `0008_expenses.sql`: enums `expense_category`, `split_method`, `expense_classification` (`regular` | `fixed_advance`); `stops/legs.est_cost_minor` (0…10¹² minor units, planning only); tables `expenses` (trip, title, `amount_minor`, category, `occurred_at`, `service_at`, classification, `paid_by`, `recorded_by`, `split_method`, optional `stop_id` / `leg_id` + `context_label` snapshot, notes, `override_by` / `override_reason`, `version`, `deleted_at`) and `expense_allocations` (PK `(expense_id, member_id)`, amount ≥ 1); **deferred constraint triggers** enforce Σ allocations = amount with ≥ 1 row at COMMIT; RLS read for members only, **no client write grants**. RPCs `create_expense` (idempotent client id `p_id`), `update_expense(expected_version)`, `delete_expense(expected_version)` — membership, completed-trip, payer, context, split, eligibility/override checks; equal split computed server-side. `update_stop_fields` / `update_leg_fields` accept `est_cost_minor`. `expenses` added to the realtime publication.
- `0009_expense_balance_check_definer.sql`: the balance-check trigger functions + helper run as their owner (incident in §1).

**Code**
- Pure/tested `src/domain/`: `money.ts` (parse/format per currency exponent, no floats), `split.ts` (equal with remainder order, exact validation with signed difference), `ledger.ts` (totals, balances, reconciliation, per-context totals, group totals, estimate comparison, budget summary — never reads `est_cost_*`), `expenseEligibility.ts` (mirrors the SQL rule incl. advances and grandfathering).
- Data: `src/services/expenses.ts` (list with embedded allocations in one query; create/update/delete with error mapping), `route.ts` / `trips.ts` (estimate, budget), types.
- UI: `src/features/expenses/` (`ExpensesProvider` + realtime, `ExpenseFormDialog`, `ExpenseList`, `ContextExpenses` panel section, `BudgetCard`, `SpendBadge`, `routeSpend`), `views/ExpensesView.tsx` (rewritten), header quick-add, canvas/Timeline badges, Delete/Insert-stop dialogs mention kept expenses. `RouteProvider` moved up to `TripWorkspaceLayout` so the Expenses view and the header share the route model.
- Tests: `src/domain/{money,split,ledger,expenseEligibility}.test.ts` (incl. fast-check properties), `tests/db/expenses.test.ts` (18), `verify_security.sql` checks 85–104.
- Screenshots: `docs/screenshots/phase7-expenses-mobile.jpg`, `phase7-canvas-stop-expenses.jpg`.

**Eligibility rule (server = client).** Regular expense: a member may share it iff `participates_from <= occurred_at < participates_until`. Advance with a "used on" moment: same test at `service_at`. Advance without it: the member's window must overlap the trip's planned dates. Anyone else needs an **active admin + explicit override** (`override_required` for admins without the flag, `beneficiary_not_eligible` for members). Editing an expense without changing its reference moment keeps beneficiaries already on it.

**The 20 mandatory cases** are covered by domain + DB tests (cases 1–14, 20 in `src/domain/*.test.ts`; 8, 9, 11–13, 15–19 in `tests/db/expenses.test.ts`) and the hosted run (§7e).

## 4f. Implemented in Phase 8

**No new dependencies.** Charts are hand-made SVG/CSS (see decisions log: deviation from the planned Recharts).

**Migration** `0010_trip_closure.sql` (forward-only; reference in `docs/DATABASE.md` → "Migration 0010"):
- `trips.closed_by` (trip_members id, **no FK** — the 0007 rule) and `trips.reopened_at`; neither is client-writable.
- `trip_ledger_fingerprint(trip)` (any active member): md5 over every expense's `id:version:deleted_at`.
- `close_trip(trip, expected_fingerprint)` (admin): locks the trip row `FOR UPDATE`, refuses `trip_already_completed` / `ledger_changed`, sets completed + `closed_at` + `closed_by` (+ `started_at` if it never started).
- `reopen_trip(trip)` (admin): completed → ongoing, clears `closed_*`, sets `reopened_at`; `trip_not_completed` otherwise.
- `set_trip_status` now only moves between planning and ongoing (`use_close_trip` / `use_reopen_trip`).
- **Race guard:** BEFORE triggers on `expenses` (insert/update) and `expense_allocations` (insert/update/delete) take `FOR SHARE` on the trip row and reject a completed trip. This serialises every expense write with `close_trip`'s `FOR UPDATE`: if the close commits first, the write fails with `trip_completed`; if the write commits first, the close's fingerprint differs → `ledger_changed`. A closed ledger is always exactly the one the admin confirmed.

**Code**
- Pure/tested `src/domain/settlement.ts` (`settle`, `applyTransfers`, `transfersFor`, `EXACT_LIMIT = 16`, `SettlementError`) and `src/domain/report.ts` (`categoryBreakdown`, `dailySpend`, `estimateScopes`, `tripRecap`, `journeyOutline`, basis-point shares via BigInt).
- `src/features/report/`: `useTripReport` (derives everything from the stored ledger + itinerary), `charts.tsx` (doughnut, day bars, paid-vs-share bars — each with a table or exact figures), `SettlementPlanCard`, `TripClosureDialogs` (Close: fingerprint first, then reload the figures, so the summary shown is never older than what is confirmed).
- `views/AnalysisView.tsx` rewritten (now under `RouteLayout`); `TripLifecycle` offers Close / Reopen; services `ledgerFingerprint`, `closeTrip`, `reopenTrip`; error messages; types.
- Tests: `src/domain/settlement.test.ts` (19: the brief's cases 1–15 + exact-limit timing + **brute-force equivalence for n ≤ 8** + properties), `src/domain/report.test.ts` (15), `tests/db/closure.test.ts` (11); existing DB tests now close/reopen through the new RPCs; `verify_security.sql` checks 105–114b.
- Screenshots: `docs/screenshots/phase8-trip-report.jpg`, `phase8-trip-report-mobile.jpg`.

## 4g. Implemented in Phases 9–10

**No new dependencies.**

**Migration** `0011_demo_trip.sql` + **seed** `supabase/seed/demo_companions.sql` (reference: `docs/DATABASE.md` → "Migration 0011"):
- `create_demo_trip()` (signed-in users only; SECURITY DEFINER, empty `search_path`): builds the demo **as the caller** through `create_trip`, `ensure_route`, `insert_stop` and `create_expense`, so every invariant and eligibility rule of the real app applies; plain field edits are direct UPDATEs on its own new rows (timing triggers still validate). Companions are inserted as members with explicit travel windows. `demo_unavailable` if the companions are missing; `demo_limit` after 3 copies per user. Internal helper `demo_stop` is revoked from clients.
- The companions are dormant auth users with an empty password and `.invalid` e-mails: nobody can sign in as them, so the demo trips they belong to stay private to their owners. No RLS policy or grant changed.
- The proposed fix for "completed trips can't be hard-deleted" (dropping DELETE from the allocation guard) was **not** included: no product feature deletes trips, and the cleanup SQL reopens first.

**Code**
- `createDemoTrip()` service, RPC type, `demo_unavailable` / `demo_limit` messages; `TripsPage` demo button + `?demo=1` callout + empty-state button; `LandingPage` CTAs and feature cards.
- `WorkspaceHeader`: no Invite button on completed trips. `charts.tsx`: `relative` on the day-bar scroller. `AnalysisView`: `grid-cols-1` on the chart row. `SettlementPlanCard` toggle and `TravelCanvas` "Places…" select: 44 px.
- Tests: `tests/db/demo.test.ts` (6: unavailable until companions exist + anon refused; full structure/money/estimates; per-user privacy; limit 3; helper not callable; `verify_security.sql` with companions present); `verify_security.sql` checks 115–118c.
- Docs: README rewritten for submission; screenshots `docs/screenshots/v1-{landing,canvas,timeline,expenses,members,analysis}.jpg` (real app, demo trip, headless Edge 1440 px).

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
| 2026-12-08 | **Phase 5:** "date only" = existing `timestamptz` column + a `*_time_tbd` flag, value = local midnight in the trip timezone (no new date columns, so every existing time stays valid and `get_route` needs no change). | Decided |
| 2026-12-08 | **Phase 5:** reversed intervals inside one stop / one leg are **rejected** (client + DB trigger, as briefed); every cross-stop conflict is a **warning** computed in `domain/`. The trigger fires only when timing columns change, so older rows stay editable. Supersedes the Phase 3 "you can still save" warning. | Decided |
| 2026-12-08 | **Phase 5:** status `in_progress` added; `done` is shown as "Completed" (enum value not renamed). Status is a one-tap action for every stop (not only activities), saved immediately. | Decided |
| 2026-12-08 | **Phase 5:** a stop's calendar day = arrival day, else departure day; day separators are derived from dates in itinerary order and positioned from auto slots, never from drags. PROJECT_PLAN §8's proposed "undated stop inherits the previous day" is implemented as "undated stops stay in place and start no day". | Decided |
| 2026-12-08 | **Phase 5:** leg ↔ stop times are never synced automatically; explicit buttons in both panels (fill-the-form or write-the-other-row). | Decided |
| 2026-12-08 | **Phase 5:** activities after an accommodation stop may start before its check-out (a stay contains outings), so they are not "overlap" warnings. | Decided |
| 2026-12-08 | **Phase 5:** the Timeline opens the same `DetailsPanel`/`InsertStopDialog` as the canvas (drawer / bottom sheet); reordering stays a canvas/panel action. | Decided |
| 2026-12-08 | **Phase 6:** `trip_members.status` stays the *workspace access* flag; physically leaving = `participates_until` only. Leavers keep full access, role and (later) balances. No "revoke access" UI in V1. | Decided |
| 2026-12-08 | **Phase 6 deviation from PROJECT_PLAN §12:** members can **not** set their own leave time (no self-leave); only admins change official travel dates, as the Phase 6 brief requires. | Decided (owner brief) |
| 2026-12-08 | **Phase 6:** planning-trip default start = planned trip start (00:00 trip timezone), ongoing = join moment; defaults are labelled until an admin confirms. Supersedes the Phase 2 "default = join time" for planning trips (existing untouched planning defaults were backfilled by 0006). | Decided (owner brief) |
| 2026-12-08 | **Phase 6:** boundary rule `from <= t < until`; date-only references need the whole local day covered; undated items are tentative. Mirrored exactly in SQL (`participation_item_span`) and `domain/eligibility.ts`. | Decided |
| 2026-12-08 | **Phase 6:** participants stored as `participant_mode` + `participant_ids uuid[]` on stops/legs (not a join table): one row = one realtime event, and the add/remove RPC merges concurrent ticks. Any active member can choose participants (collaborative); including someone outside their dates is admin-only. | Decided |
| 2026-12-08 | **Phase 6:** stop/leg field edits moved from row-version checks to field-level RPCs so independent edits both survive (brief §19). Groups/Settings keep row versions (documented limitation). | Decided |
| 2026-12-08 | **Phase 6:** Start Trip only; Close/Reopen stay DB-only until the report/settlement exist (Phase 8). Presence/cursors not built (optional in the brief). | Decided |
| 2026-12-08 | **Phase 6 hotfix 0007:** no FK on `participation_set_by` (audit column only), so `trip_members` has exactly one relationship to `profiles` for PostgREST; the client also names it. Rule for future migrations: never add a second FK between two tables the client embeds. | Decided |
| 2026-12-08 | **Phase 7:** expense edit/delete = the **recorder** (`recorded_by`) **or an active admin**, per the Phase 7 brief. Supersedes PROJECT_PLAN §12's `[PROPOSED]` "creator or payer". Any active member of a non-completed trip may record (also on behalf of another payer). | Decided (owner brief) |
| 2026-12-08 | **Phase 7:** eligibility reference = `occurred_at` for regular expenses (resolves G2); advances use the "used on" moment (`service_at`) or, without it, overlap with the trip's planned dates. Outside that, only an admin with an explicit override (reason optional, recorded). Members are refused, never silently included. | Decided |
| 2026-12-08 | **Phase 7:** every allocation must be > 0 (no zero shares); an equal split of fewer minor units than people is refused (`amount_too_small`). | Decided |
| 2026-12-08 | **Phase 7:** a deleted stop/journey keeps its expenses linked (`stop_id`/`leg_id` stay) plus a `context_label` snapshot; an unchanged link to a deleted item is allowed on edit, a new link must be live. | Decided |
| 2026-12-08 | **Phase 7:** `expense_allocations` has a composite PK `(expense_id, member_id)` and `override_by` has no FK, so PostgREST sees no junction/extra relationship (the `trips → trip_members` embed stays unambiguous — the 0007 rule). | Decided |
| 2026-12-08 | **Phase 7:** idempotent create via a client-generated id (`p_id`): a double-submit by the same recorder returns the existing row (`duplicate: true`). | Decided |
| 2026-12-08 | **Phase 7:** a collapsed group's total counts its stops + journeys between its stops only (connectors in/out excluded) — no double counting. | Decided |
| 2026-12-08 | **Phase 7:** `RouteProvider` lives in `TripWorkspaceLayout` (one per trip) so the header quick-add and Expenses view can link stops/journeys; `RouteLayout` is only the loading/error gate. | Decided |
| 2026-12-08 | **Phase 7 fix 0009:** deferred constraint-trigger functions must be SECURITY DEFINER (they run at COMMIT as the caller). Rule for future migrations: any deferred trigger that calls a revoked helper or reads RLS tables runs as its owner. | Decided |
| 2026-12-08 | **Phase 7:** receipts (P2) not built; documented as pending. No settlement optimisation, closure, charts, UPI, OCR or FX (Phase 8+). | Decided (owner brief) |
| 2026-12-08 | **Phase 8 deviation:** charts are hand-made SVG/CSS instead of Recharts (AGENTS §1 stack). Reason: three simple charts, no new dependency or bundle weight, integer basis-point geometry, and each chart ships with an equivalent table / exact figures for accessibility. | Decided (agent; owner may override) |
| 2026-12-08 | **Phase 8:** settlement exact up to **16 non-zero balances** (bitmask DP, 2¹⁶ states, < 2 s worst case in tests); above that a deterministic largest-first plan labelled "Simplified" in the UI. Ties by `(joined_at, id)`. | Decided |
| 2026-12-08 | **Phase 8:** the final report is **derived live from the frozen ledger**, not stored as a snapshot table; reopening + editing changes it (it becomes "Preliminary" again). | Decided |
| 2026-12-08 | **Phase 8:** closing requires the **ledger fingerprint** the admin saw; `set_trip_status` can no longer close/reopen. A trip may be closed from Planning too (e.g. a trip recorded afterwards). | Decided |
| 2026-12-08 | **Phase 8:** mark-as-paid (recorded settlement payments) and a node/arrow settlement diagram **not built** (optional P2 in the brief); the plan says payments happen outside TripSplit. | Decided (owner brief: skip if no time) |
| 2026-12-08 | **Phase 11:** V1 preserved as tags `v1.0.0` and `v1-stable` plus branch `backup/v1-stable` (all `8f42cfc`). The V2 work branch is **`visual-redesign`** (owner's choice; replaces the plan's `v2-redesign`). Production stays on `main`; the redesign uses Vercel preview deployments only and must not make incompatible database changes. | Decided (owner) |
| 2026-12-08 | **Phase 9 (demo):** a **per-user demo trip created by an RPC** with dormant companion accounts, instead of the planned anonymous sign-in + `clone_demo_trip` (G17) or a shared editable trip. Reasons: no auth setting to change, nobody can edit anyone else's demo, the demo is built through the same validated RPCs as real data, and dates stay current. Evaluators need a (free, instant) account. | Decided (agent, within the brief's "per-user demo" preference) |
| 2026-12-08 | **Phase 9:** "Invite friends" removed from the header of completed trips (the dialog already explained joins are refused). | Decided |
| 2026-12-08 | **Phase 9:** the allocation DELETE-guard change was left out of 0011 (test-data cleanup only; documented). | Decided |
| 2026-12-08 | **Phase 8:** the day-by-day chart buckets by **payment date** (`occurred_at`), so advance bookings appear under "Before the trip" rather than on the day of use. | Decided |
| 2026-12-08 14:20 | **Phase 13:** the owner lifted the 14:00 IST feature freeze (a project rule from PROJECT_PLAN R1, not a competition rule) to add the guided tour on `visual-redesign`. | Owner |
| 2026-12-08 14:25 | **Phase 13:** custom tour engine (SVG mask + positioned card, ~340 lines) instead of a tour library — no new dependency, matches the journal styling, and can follow React Flow nodes as the canvas moves. | Decided |
| 2026-12-08 16:10 | **Pre-submission audit (owner: an AI judges each use case):** (1) `.github/workflows/keep-alive.yml` pings Supabase every 3 days so the free-tier project never pauses (needs repo secrets SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY; skips with a notice without them; the REST read is refused by RLS with 401/42501, which still reaches Postgres — tested locally); (2) the phone/computer question is asked only on phone-sized screens (< 768 px), computers go straight to the left-to-right layout, so an evaluator meets one optional dialog (the tour invite), not two; (3) README gains a problem-statement edge-case table (situation → behaviour → where to see it). Phone layout and colour changes are live on main (ce15876 / 6a15e1e). | Owner |
| 2026-12-08 15:55 | **Phone layout (owner request):** the canvas gets a top-to-bottom layout for phones, chosen once per device ("Where are you planning from?", asked before the tour invitation, suggestion from screen width < 768 px) and switchable in the canvas toolbar. Same canvas engine (React Flow), new pure function `computeVerticalLayout` in `src/domain/layout.ts`; saved drag offsets are NOT applied in it and dragging / Auto Arrange are off there (positions are automatic), so the two layouts never disturb each other. Preference in `localStorage` (`tripsplit:canvas-layout:v1`), no database change. | Owner |
| 2026-12-08 15:25 | **Colours brightened (owner: "a little dull")**, same journal theme: parchment #F5E2B8 / photo paper #FDF7E8, richer accents (route ink #245A80, stamp red #C4532B, brass #E5AA32, blue #3F87BD, green #62922F), lighter grain (.28 → .2), a lighter amber canvas edge instead of the brown vignette, stronger chapter tints, richer card colours with a colour band per type (activities now get a green band), warmer group pages and slightly richer route colours. Text contrast recomputed: ink ≥ 10.1:1, muted ≥ 5.9:1, all accent text ≥ 5.0:1 on every card colour. Presentation only; 370 tests pass. | Owner |
| 2026-12-08 15:15 | **Repo layout (owner request):** `PROJECT_PLAN.md`, `AGENTS.md` and `PROGRESS.md` moved from the repo root into `docs/` so only the README sits at the root for evaluators; README links updated. | Owner |
| 2026-12-08 14:25 | **Phase 13:** "seen the tour" stored per user **in `localStorage`** (`tripsplit:tour:v1:<userId>`), not in the database — the spec allowed it and it avoids a migration on the day of submission. | Decided |

## 6. Verification walkthrough and test-data cleanup

**Done 2026-12-07 on the hosted project** — see §7. To re-run the live API script: it lives outside the repo (session scratchpad), so it is not reproducible from the repo; the equivalent DB behaviour is covered by `tests/db/rls.test.ts`.

### Cleaning up test data on the hosted project
Verification runs leave throwaway accounts (`tripsplit-livetest-…@example.com`) and trips (some named `__live_test__…`, some created through the UI as "Manali Diaries"). Direct user deletion fails because of `ON DELETE RESTRICT`, and since Phase 8 a **completed** trip's expenses can't be deleted until it is reopened, so run in the SQL Editor, in this order (route tables since Phase 3, group tables since Phase 4 — `location_groups` must go **after** `stops`, which reference it):
```sql
-- Phase 8: reopen completed test trips first (the 0010 guard refuses changes to a completed trip's ledger).
update public.trips set status = 'ongoing', closed_at = null, closed_by = null
 where status = 'completed'
   and created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com');
-- Phase 7: expenses first (they reference stops, legs and members; allocations cascade).
delete from public.expenses
 where trip_id in (select id from public.trips
                    where created_by in (select id from auth.users where email like 'tripsplit-livetest-%@example.com'));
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
(`profiles` rows cascade from `auth.users`.) Phase 3 test trips are named `__live_test__ Phase3 route`, `__live_test__ UI Manali`, `__live_test__ UI 36 stops` (accounts `tripsplit-livetest-p3*`, `…-ui-*`). Phase 4 added `__live_test__ Phase4 groups` (×2), `__live_test__ P4 pos`, `__live_test__ Manali Diaries` (×2, one partial from a failed seed run) and `__live_test__ 40 stops 5 groups` (accounts `…-p4*`, `…-ui4-*`). Phase 5 added `__live_test__ timing checks` (its timezone was set to UTC by check 12) and `__live_test__ Manali Diaries` (the Phase 5 demo) with accounts `…-p5-a/b/e-*`. Phase 5 adds no tables, so the SQL below is unchanged. Phase 6 added `__live_test__ participation checks`, `__live_test__ Manali Diaries` (Phase 6 demo, ongoing, 4 members) and `__live_test__ start-trip UI check` with accounts `…-p6-aman/riya/karan/neha/eve-*`; Phase 6 adds no tables either (participant lists are columns on stops/legs), so the SQL is still complete. Phase 7 added several `__live_test__ expense checks` trips (one per script run; the full one is completed) and `__live_test__ Rajasthan Trip` (×3; only the last, id `dabaa50d-…`, is the full demo) with accounts `…-p7-aman/riya/karan/neha/eve-*`; the `expenses` delete above is new for it. Phase 8 added `__live_test__ P8 closure` (×3, one per script run) with accounts `…-p8-admin/member/eve-*`, and closed the Rajasthan demo (`dabaa50d-…`). Phase 9 added `__live_test__ P9 E2E <stamp>` (×2, one stopped on a script bug), `__live_test__ P9 36 stops 5 groups` and one "Manali Diaries (demo)" (all created by `…-p7-aman-*`); the SQL above already covers them (including the demo companions' memberships in those trips). **Never delete the `demo-*@tripsplit.invalid` accounts.** Do this before the demo/submission so the public project is clean. **This SQL has not been executed** (the route-table deletes are untested; if one errors, it tells you which table to clear first).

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

## 7c. Phase 5 test results (2026-12-08 ~00:20–01:00 IST, this machine)

| Check | Result |
|---|---|
| `npm run typecheck` / `npm run lint` | ✅ 0 errors, 0 warnings |
| `npm test` | ✅ 11 files, **209 tests** (177 before + **24** `src/domain/timing.test.ts` + **8** `tests/db/timing.test.ts`; `verify_security.sql` now runs checks 1–67 in PGlite) |
| `npm run build` | ✅ |
| Domain tests | ✅ date-only stored as local midnight and shown as "Time TBD"; trip-zone day (02:00 IST is 16 Dec, not 15 Dec UTC); 12 h clock; precision-aware comparison; stay hours, nights by calendar date, unknown durations null; overnight journey "10 PM → 11 AM (+1) · 13h"; date-only multi-day journey; every card-label combination; day numbering incl. outside trip; breaks (undated in place, earlier date starts nothing, Day 05 after a gap); group "16–17 Dec · Day 2–3"; warnings (before previous, overlap, outside trip, leg early/late, hotel-stay exemption, same-day date-only no conflict, clean schedule none); sync offers (prefill, both directions, none when equal); layout day gaps/markers incl. inner group, collapsed group, drag offsets ignored |
| DB tests (PGlite, roles emulated) | ✅ Member sets times/date-only/tentative/In progress; reversed stop interval rejected, same-day date-only accepted, earlier date-only rejected; TBD flag needs a value; legacy reversed row still renameable; outsider 0 rows / reads nothing; stale version 0 rows; timing edits leave order and revision; overnight leg stays one leg, reversed leg rejected; insert_stop keeps a timed leg's times + precision |
| Hosted `verify_security.sql` (owner, after applying 0005) | ✅ "ALL SECURITY CHECKS PASSED" (owner's report; I did not see the output) |
| **Hosted live API run, 3 accounts** | ✅ **11/11 Phase 5 checks passed**: new columns in `get_route`; Member date-only + tentative + In progress; `invalid_stop_times`; `invalid_leg_times`; overnight journey stays one leg; timing edits keep order + revision; outsider 0 rows; stale version 0 rows; TBD without date rejected; `timing_in_order` not callable; insert on a timed leg keeps it. Two script assertions were **my mistakes, not app bugs**: "trip timezone not client-editable" (it *is* admin-editable by Phase 1 design — `grant update (… timezone …)`; the UI does not expose it) and "14 stops" (the demo has 13). |
| **Browser, two sessions** (A Asha `localhost`, B Bilal `[::1]`), demo "Manali Diaries" seeded with the brief's schedule | ✅ canvas shows DAY 01…DAY 07 separators (inside "Around Manali" too), card timings, "2 nights", "Time TBD · Tentative", "In progress"/"Completed" badges, overnight chips 23h/13h/12h/+1d, group summaries "16 Dec · Day 2 · 6 stops" / "17–19 Dec · Day 3–5 · 3 stops"; panel: departure date without time → "Time TBD" hint; 2 PM departure before 3:30 PM arrival → inline error + Save disabled; 5 PM + tentative saved → card "3:30 PM–5 PM / 1h 30m stay · Tentative"; status "Completed" one tap, then a notes save (no false conflict); leg "Use Hotel Checkout’s departure" filled 16 Dec 18:00 and saved, offer disappeared; leg → stop "Set Sissu’s departure to 19 Dec · 6 PM" wrote the stop ("9h stay"); **B's API edit made a conflict → A's canvas showed "1 schedule warning" live**, the 18 Dec separator disappeared; warning button opened Solang Valley with the warning; correcting it to "18 Dec, time TBD" cleared the warning live and restored 7 separators; **drag** moved a card (`stop_layout` dx 64/dy 20 only — times, version and revision unchanged); Auto Arrange reset it; A edited Hotel Check-in → **B's Timeline updated live** (08:30 AM); **concurrent edit**: B (phone-size Timeline, bottom sheet) typed 09:00 while A saved 08:45 → B saw "Someone else updated this stop", kept the draft, the save was refused with the reload message |
| Mobile 375×812 | ✅ no horizontal overflow on the Timeline; time column + cards fit; bottom-sheet panel 75 % height with date/time inputs side by side |
| Not verified | ⚠️ signed-in use of the live Vercel URL (Phase 5 deployed; only the signed-out page and the deployed bundle contents were checked); real touch devices; screen reader; non-Chromium browsers (`<button>` inside the Timeline group `<summary>` checked in Chromium only); DST timezones in the UI (unit-tested only for Asia/Kolkata + the existing DST test in `zonedTime.test.ts`) |

## 7d. Phase 6 test results (2026-12-08 ~01:30–02:15 IST, this machine)

| Check | Result |
|---|---|
| `npm run typecheck` / `npx eslint .` | ✅ 0 errors |
| `npm test` | ✅ 13 files, **249 tests** (133 DB incl. **17** `participation.test.ts` + `verify_security.sql` checks 1–84 in PGlite; 116 unit incl. **23** `eligibility.test.ts` with fast-check properties) |
| `npm run build` | ✅ |
| Hosted `verify_security.sql` (owner, after 0006) | ✅ passed (owner's report). CHECK 84 (0007) added later — verified in PGlite only. |
| **Hosted live API run, 5 accounts, 25 checks** | ✅ **25/25**: planning default = trip start; member can't set travel dates / write the columns; reversed window rejected; admin late-join + early-leave with joining stop, `participation_set_by` set; leaver keeps access + role; stale window → `participation_conflict`; **different fields from the same base both saved**; same field → `conflict`, nothing written; `order_key` → `invalid_fields`; **two parallel ticks from two members both kept**; explicit list unchanged when a new member joins; member adding someone outside their dates → `participant_outside_dates`, admin override OK; outsider can't change participants / reads no members; member can't start; admin starts (`started_at`); ongoing joiner defaults to join time; start twice refused; completed trip refuses participant + travel-date changes; reopen keeps `started_at`; demo seeded (13 stops, chain valid). _First run: 9 FAILs caused by my script (PowerShell variables are case-insensitive, so `$r` = route overwrote `$R` = Riya's account; and P13 used an undated leg, where the overlap rule correctly allows it). Fixed the script; the rerun was clean._ |
| **Demo "Manali Diaries"** (Day 1 = 7 Dec, ongoing; Aman admin, Riya, Karan 8 Dec 10:00 → 11 Dec 08:00, Neha from 9 Dec 12:00; paragliding without Riya, set by Karan) | ✅ canvas/Timeline counts: Day 1 + Delhi station 07:00 = 2/4; Hotel Check-in at exactly 10:00 = 3/4 (boundary inclusive); Manali 11:00 = 3/4 (Neha at 12:00); Hotel Snow Valley / Hadimba = 4/4; Paragliding 3/4 *selected*; Day 5–6 = 3/4 (Karan gone); journeys likewise |
| **Browser, two sessions** (Aman admin `localhost`, Karan member `[::1]`) | ✅ Members summary 4 / 2 travelling / 2 joining later / 0 left, statuses, stop names, default label; Karan sees no admin controls; admin changed Karan's join to 10:30 via the dialog (saved) and back with "Use the stop's arrival" → **Karan's open page updated live**; field merge: Aman typing a name (unsaved) while Karan saved notes → Aman's form kept the name and showed Karan's notes live; Aman saved → both visible in both tabs; same field → conflict notice, Save disabled, "Use their version" resolved it; Karan (member) sees Neha disabled at Sarojini Market with the admin-only reason; Karan unticked Riya → **Aman's card showed "2 of 4 (selected people)" live**, then back to everyone; stop deleted by Karan while Aman had it open → "This stop was deleted by another member"; Start the trip (new planning trip) → Ongoing + start time; offline/online events → "Connection interrupted" → "Synced" |
| Mobile 390×844 | ✅ Members page: no horizontal overflow, no target < 44 px (excluding the tab bar), tiles 2×2, sync icon in the header |
| Live site after 0007 | ✅ Phase 5 member query 200 again; signed in on `trip-split-olive.vercel.app` as the demo admin, the demo trip's canvas loads |
| Not verified | ⚠️ real network drop/reconnect (only simulated events); the "Couldn't save" state (code path only); two admins editing the same window in the UI (DB-tested); role change + last-admin message in the UI (DB-tested in Phase 1); ParticipationDialog on a phone; search box with > 8 members; screen reader; other browsers |

## 7e. Phase 7 test results (2026-12-08 ~02:50–03:30 IST, this machine)

| Check | Result |
|---|---|
| `npm run typecheck` / `npm run lint` | ✅ 0 errors, 0 warnings |
| `npx vitest run` | ✅ 18 files, **308 tests** (249 before + money 8, split 11, ledger 15, expenseEligibility 7 — incl. fast-check properties: allocations sum to total, balances sum to 0, order independence — + **18** `tests/db/expenses.test.ts`; `verify_security.sql` checks 1–104 in PGlite) |
| `npm run build` | ✅ |
| Hosted `verify_security.sql` (owner) | ✅ passed after 0008, and again after 0009 incl. CHECK 104 (owner's report; I did not see the output) |
| **Hosted live API run, 5 accounts, 20 checks** | ✅ **20/20**: H01–H03 REST shape (trips→members embed, member names, ledger query with embedded allocations); H04 ₹100 / 3 = 33.34 / 33.33 / 33.33 (remainder to the earliest joiner); H05 exact ₹1,199.99 of ₹1,200 → `allocation_sum_mismatch`; H06 outsider reads nothing / can't record, members can't write the tables; H07 late joiner: member refused, admin `override_required`, admin override recorded, window untouched; H08 advance at moment of use OK, still no bypass for a late joiner; **H09 two simultaneous edits from one version → exactly one saves, the other `expense_conflict`**; H10 non-recorder refused, admin may edit; H11 soft delete; H12 deleting a stop keeps its expense + label; H13 insert on a journey with an expense → neither lost nor duplicated; **H14 3 parallel adds from 3 members + a double-submitted add (same client id, parallel) → 4 rows**; H15 reconciliation; H16 member sets a ₹15,000 estimate, actual total unchanged; H17 completed trip refuses expenses; **D01–D03 Rajasthan demo: total ₹12,600, Aman +4,900 (paid 9,000 / share 4,100), Riya −1,700, Karan −2,900, Neha −300 (read as Neha), ₹15,000 estimate leaves ₹12,600.** _First run: every create failed with the 0009 bug (real, fixed). Two further runs had script bugs (PowerShell case-insensitive `$a` overwrote `$A`; origin/return both named "Delhi"; array counting) — fixed; final run clean._ |
| **Browser, two sessions** (Aman admin `localhost`, Riya member `[::1]`), demo "__live_test__ Rajasthan Trip" | ✅ Expenses page totals/balances exactly as above; budget card "Estimated ₹15,000 across 1 item · recorded there ₹9,000 · ₹6,000 below estimate"; filters list "Fri 20 Nov · outside the trip dates" for the advance; canvas badges ₹9,000 / ₹2,400 / ₹1,200 (journey chip), tooltip "₹9,000 spent (1 expense), estimated ₹15,000"; Riya: stop panel → "Add expense to this stop" → context, moment (6 Dec 19:30) and suggestion (Aman, Riya, Karan ₹200 each; Neha "Not joined yet") pre-filled → saved → **Aman's open Expenses page updated live** (₹13,200, share ₹4,300, owed ₹4,700); Riya edited → delete with confirmation → **Aman back to ₹12,600 / +₹4,900 live** |
| Mobile 390×844 (+ 348 px pane) | ✅ after fixes found in this run: summary tiles no longer run together, balance amounts consistent (₹4,900), balances become a stacked list on phones (the table hid the Balance column), header actions are 44 px icon squares so the title keeps room. Form picker fixes from the same run: journeys in route order, "Delhi (start)" / "Delhi (return)", food/tea stops default to Food. |
| Not verified | ⚠️ expense form + panel on a real phone (emulated only); collapsed group card total in the browser (unit-tested `groupTotal`, not clicked); exact-split UI and the admin-override checkbox in the browser (DB/API-tested); realtime after a real network drop; currencies with exponent 0 in the UI (unit-tested); screen reader; other browsers; adding an expense on the live URL (only the signed-in Expenses page was checked there) |

## 7f. Phase 8 test results (2026-12-08 ~10:30–11:00 IST, this machine)

| Check | Result |
|---|---|
| `npm run typecheck` / `npm run lint` | ✅ 0 errors, 0 warnings |
| `npx vitest run` | ✅ 21 files, **351 tests** (308 before + settlement 19, report 15, closure DB 11; `verify_security.sql` checks 1–114b in PGlite) |
| `npm run build` | ✅ |
| Hosted `verify_security.sql` (owner) | ✅ passed after 0010 (owner's report; I did not see the output) |
| **Hosted live API run, 3 fresh accounts, 20 checks** | ✅ **20/20**: member records an expense; member reads the fingerprint, outsider can't; member / outsider close refused; `set_trip_status` can't bypass; **stale confirmation → `ledger_changed`, trip stays ongoing**; admin closes (member sees completed + `closed_at` + `closed_by`); post-close create / delete / budget / route edit refused; closed data still readable; member reopen refused; admin reopens (closed_* cleared, `reopened_at` set); expense after reopen accepted and balances move (Ravi +330 / Ada −330); **race, 6 rounds of close ∥ create_expense: exactly one side won every round (close won 3×, expense won 3×), a closed trip never contained an unconfirmed expense.** _Two earlier runs stopped on script bugs (missing helper; PowerShell nested-array count) — fixed; final run clean._ |
| **Rajasthan demo (hosted)** | ✅ budget set to ₹15,000 → report: total ₹12,600 (Stay 9,000 / Food 2,400 / Transport 1,200 = 71.4 / 19.0 / 9.5 %), remaining ₹2,400, 84 % used; Aman +4,900, Riya −1,700, Karan −2,900, Neha −300; plan Riya → Aman 1,700, Karan → Aman 2,900, Neha → Aman 300 ("computed exactly"); estimate Stays ₹15,000 vs ₹9,000 linked. **Closed through the UI** by Aman (the dialog showed the same summary) → "Final report — closed on 8 Dec · 10:50 AM by Aman (demo)". |
| **Browser, two sessions** (Aman admin `localhost`, Riya member `[::1]`) | ✅ Riya's open report switched to **Final live** (realtime on `trips`), "You pay ₹1,700.00 in total"; after a full reload Aman's trip is still COMPLETED, no Add-expense button anywhere. |
| 320 / 390 px | ✅ after one fix found here (grid items in the 2-column chart row lacked `min-w-0`; the category card overflowed by 40 px at 320): no element wider than the viewport; the doughnut stacks above its table; day bars scroll horizontally inside their card. |
| Not verified | ⚠️ the "ledger changed" message in the browser (API-verified only); real phone; screen reader on the chart tables; other browsers; Close / Reopen clicked on the live URL (only the closed demo report was checked there) |

## 7g. Phases 9–10 test results (2026-12-08 ~11:20–12:30 IST, this machine)

| Check | Result |
|---|---|
| `npm run typecheck` / `npm run lint` | ✅ 0 errors, 0 warnings |
| `npm test` | ✅ 22 files, **357 tests** (351 + 6 demo DB tests). _One full run under heavy machine load (headless Edge + dev server busy) took 161 s and reported 7 files "failed" with 0 failed and 113 skipped tests (hook timeouts); an immediate re-run and the final run were clean in ~10 s._ |
| `npm run build` | ✅ (same > 300 kB chunk warning as before) |
| Hosted `verify_security.sql` (owner) | ✅ passed after 0011 + companions seed (owner's report; I did not see the output) |
| **Hosted consolidated edge-case run** (accounts `…-p7-aman/riya/karan/neha-*`, fresh trip) | ✅ **27/27** — see the matrix below. _First run stopped after 16 passes on a script bug (PowerShell's case-insensitive `$k` loop variable overwrote Karan's session `$K`); fixed and re-run clean on a new trip._ |
| Hosted demo | ✅ `create_demo_trip` 200 in 796 ms; trip ongoing, 4 members with the expected windows, 13 expenses / ₹88,100; an outsider reads 0 trips and 0 expenses. Browser (local build → hosted): My trips card + callout; canvas (groups, skipped stop with estimate, "Choose mode", overnight legs, day bands); Expenses (you +₹34,999.99, Riya −7,700, Karan −17,296.66, Neha −10,003.33 — sums to 0); Analysis (97 % of ₹90,000, 3 payments). |
| Canvas 33 stops / 5 groups (current build, dev) | ✅ 41 nodes / 32 connections; Collapse all → 16 / 12 in 63 ms; Expand all in 137 ms |
| Widths 320 / 375 / 390 / 768 px × 8 screens (landing, My trips, canvas, timeline, expenses, members, analysis, settings) | ✅ **no horizontal page overflow** in all 32 combinations (measured `scrollWidth`), after the Analysis fix found here. Touch targets: Analysis toggle and Places select fixed to 44 px; remaining < 44 px items are inline text links and the canvas's own on-edge labels. |
| Network failure (browser) | ✅ error + Try again; recovery after the network returns |
| Secrets | ✅ only `.env.example` tracked; `.env*` ignored; no key patterns in tracked files or in `git log -p --all`; bundle contains only the publishable-key prefix check and setup-page text |
| Live URL after push | ✅ bundle hashes match; demo created and opened through the live UI; figures as above |
| Not verified | ⚠️ real phones (emulated widths only); Firefox / Safari; screen reader; a brand-new sign-up on the live URL followed by the demo (the live check used an existing disposable account) |

### Edge-case matrix (PROJECT_PLAN §24; ◆ = listed in PS §5) — hosted, 2026-12-08 ~11:43 IST

| # | Scenario | Check(s) | Result |
|---|---|---|---|
| 1 ◆ | Member joins midway | E01 member refused (`beneficiary_not_eligible`), E01b admin needs override | ✅ |
| 2 ◆ | Member leaves early | E02 later expense refused | ✅ |
| 3 ◆ | Selected members only | E03 non-participant not charged | ✅ |
| 4 ◆ | Payer is a participant | E04 Aman +66.66 on ₹100/3 | ✅ |
| 5 ◆ | Equal split with remainder | E05 33.34 / 33.33 / 33.33, extra paisa to earliest joiner | ✅ |
| 6 | Exact ≠ total | E06 `allocation_sum_mismatch` | ✅ |
| 7 ◆ | Circular debts | E07 nets unchanged, sum 0 (+ settlement unit tests) | ✅ |
| 8 ◆ | Simultaneous edits | E08a parallel route edits (one `route_conflict`), E08b parallel expense edits (one `expense_conflict`, version 2) | ✅ |
| 9 ◆ | Stop inserted between stops | E09 same order for another member, chain valid | ✅ |
| 10 ◆ | Mode changed on a leg | E10 member's change seen by another | ✅ |
| 11 | Prepaid package | E11 one expense | ✅ |
| 12 | Estimates | E12 ₹15,000 estimate, balances unchanged | ✅ |
| 13 | Delete stop with expenses | E13 expense + label kept | ✅ |
| 14 | Join after expenses | E14 old allocations byte-identical | ✅ |
| 15 | Overnight / multi-day | E15 one overnight leg; day bands seen on the demo canvas and timeline | ✅ |
| 16 | Unauthorised access | E16a outsider reads nothing, E16b member can't rotate code, E16c member can't close | ✅ |
| 17 | Admin override | E17 exact ₹300.00 + reason stored | ✅ |
| 18 | Close then edit | E18 refused when closed, E18b reopen keeps records, E18c re-close with updated balances | ✅ |
| 19 | Rotated join code | E19 old code `invalid_join_code` | ✅ |
| 20 | Network failure | browser check above | ✅ |

### PS compliance checklist (requirement → where → how verified → result)

| PS requirement | Where | Verified by | Result / remaining |
|---|---|---|---|
| §4.1 Sign-up / login, persistent data | `features/auth`, Supabase Auth + Postgres | Phases 1–2 hosted; every hosted run signs in | ✅ |
| §4.1 Create trip; join by link or code; join time recorded | `CreateTripPage`, `JoinTripPage`, `create_trip` / `preview_trip` / `join_trip` | Phase 2 hosted + E19 | ✅ |
| §4.1 Members leave / inactive; late join | Members → Travel dates (`set_participation`), `member_status` | Phase 6 hosted, E01/E02 | ✅ (no self-leave button; admins set leave dates) |
| §4.1 Admin vs Member, enforced in backend | RLS + RPC checks; `verify_security.sql` | 118c DB checks, E16b/E16c | ✅ |
| §4.1 Shared data visible to all members | Realtime per trip + refetch | Two-session browser runs, Phases 3–8 | ✅ |
| §4.2 Multi-stop route; insert / edit / remove / reorder | Canvas + Timeline, route RPCs | Phase 3–4 hosted, E09, E13 | ✅ |
| §4.2 Transport mode per leg (car, bus, train, flight, bike, walk + metro) | `LegEdge`, `update_leg_fields` | E10, demo | ✅ |
| §4.2 Times, duration of stay, notes per stop | `ScheduleFields`, `stayDuration` | Phase 5 hosted, demo timeline ("30m stay") | ✅ |
| §4.3 Expense fields (title, amount, category, date, payer, participants) | `ExpenseFormDialog`, `create_expense` | Phase 7 hosted, E03 | ✅ |
| §4.3 Equal and exact split, exact rounding | `domain/split`, DB allocation builder | unit + property tests, E05, E06 | ✅ |
| §4.3 Late-joiner / early-leaver rule + admin override | `expenseEligibility`, `expense_ineligible` | E01, E02, E17 | ✅ |
| §4.3 Fixed / advance expenses | `classification = fixed_advance`, `service_at` | Phase 7 H08, E11, demo | ✅ |
| §4.3 Quick expense entry | Header "Add expense" on every view; stop / journey panels | browser, Phase 7 | ✅ |
| §4.4 Live balances | `domain/ledger`, Expenses page | two-session runs, E04 | ✅ |
| §4.5 Close trip → totals per person, category chart, day trend, paid vs consumed, minimised settlement | Analysis, `close_trip`, `domain/settlement`, `domain/report` | Phase 8 hosted, E18*, demo | ✅ (exact ≤ 16 non-zero balances, "Simplified" above) |
| §4.6 Responsive UI, loading / empty / error states | all views | 32-combination width sweep, network-failure check | ✅ (emulated widths only) |
| §4.7 Public deployment | Vercel | deploy check after each push | ✅ (re-check after this push, §9) |
| §5 Edge cases | — | matrix above | ✅ 20/20 rows |
| §7 `.env.example`, no secrets, deterministic money (no LLM) | repo | secrets audit; `domain/` is pure TS | ✅ |
| §8 Deliverables: URL + pre-filled demo, README (overview, features, stack, setup, env vars, late-joiner + settlement logic, extras, screenshots) | README, `create_demo_trip` | README review | ✅ (repo must be **public** — owner to confirm) |
| §10 Declare libraries; extras only if working live and in README | README "Open-source libraries", "Extras" | README review | ✅ |

## 8. Known bugs / limitations / mocks

- **Mocks: none.** Phases 9–10 known issues / limitations:
  - The demo's organiser and Riya show "default, not yet confirmed" travel dates on Members (their windows were not set through the admin flow). Cosmetic; correct for the data.
  - The demo needs an account (sign-up is instant, no e-mail confirmation). Up to 3 demo copies per user.
  - At 320 px the header's "Synced" indicator is clipped at the right edge (the meta line is single-line by design on phones); the page itself does not overflow.
  - Below 320 px (e.g. a 278 px browser pane) the canvas page overflows by ~40 px; 320 px is the supported minimum.
- Phase 8 known issues / limitations:
  - A completed trip's expenses can't be hard-deleted (even by the DB owner) until it is reopened — the cleanup SQL does that first. Proposed fix: a migration dropping DELETE from `expense_allocations_guard_trip_open` (no race depends on it: allocation deletes only happen inside `update_expense`, which also updates the guarded expense row).
  - ~~"Invite friends" shown on a completed trip~~ — fixed in Phase 9.
  - No recorded settlement payments: balances stay as computed until people settle outside the app.
  - Headless-Edge screenshots at 390 px crop the right edge (Edge's minimum window width); the in-app browser at 390 / 320 px shows no overflow. The README mobile screenshot was taken in the in-app browser.
- Phase 7 known issues / limitations:

  - Receipts / photo uploads (P2) are not built.
  - Currency stays fixed per trip; no FX.
  - Realtime refetches the whole ledger on any expense event (fine for hackathon-sized trips).
  - Advance without a "used on" date uses overlap with the trip's planned dates, so someone joining on the last day counts as eligible for a whole-trip booking — the user can untick them.
  - Equal split needs at least 1 minor unit per person (₹0.03 can't be split among 4).
- Phase 6 known issues / limitations:
  - A person leaving **at** a stop's time is not counted at that stop (`until` is exclusive): "Use the stop's departure" for the leaving stop leaves them out of that stop. Admins can set the leave time a minute later or tick them (admin override).
  - Inserting a stop on a journey with a participant list gives both new journeys the default "everyone" mode (the list is not copied); moving stops keeps lists with the leg rows. Deleting a stop that was inserted on a timed journey can drop that journey's details (Phase 3 delete semantics: the kept leg is a fresh unspecified one) — seen once while testing; demo data restored by hand.
  - Location-group name/notes and trip Settings are still row-version guarded (a concurrent edit to a different field of the same row is reported as a conflict there).
  - No "revoke access" and no self-leave in the UI (decisions log). Presence/cursors not built.
  - The Members "Travelling now" status is computed once when the page opens (refreshes on any realtime change or revisit).
  - Initials bubbles show one letter (two did not fit at 16 px); full names are in the accessible label.
  - `participation_set_by` has no FK (0007) — audit only.
- Phase 5 known issues / limitations:
  - **Changing `trips.timezone` would move date-only values** to another day (they are anchored at local midnight of the old zone). The UI does not expose timezone editing, but an admin could change it via the API (Phase 1 grant). Exact times stay correct instants.
  - A day with no stop starting on it (e.g. spent entirely on an overnight journey, or a gap) has no separator/heading; day numbers jump (Day 03 → Day 05). The journey shows "+1".
  - Separators are placed from auto-layout slots: a card dragged far away keeps its date but not its visual day column until Auto Arrange.
  - Timing warnings are computed in the browser only (the DB enforces only the within-stop / within-leg rule), so API clients can save conflicting cross-stop schedules (by design: warnings, not blocks).
  - The arrival/departure date inputs set `min` to the arrival/departure date; typing an earlier date is still possible and is caught by validation.
  - At low zoom the card's timing line truncates long ranges ("16 Dec 8 AM – 18 Dec …"); full text is in the tooltip, panel and Timeline.
- Phase 4 known issues:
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
- Invites never expire; there is no per-invite revocation; no `join_trip` attempt throttling.
- `useWorkspaceData` swallows background-refresh errors by design (keeps showing the last good data); a persistent outage is only surfaced on the next explicit load.
- Two `<dialog>`s can exist on the Members route (layout + view each mount an `InviteDialog`); harmless but slightly redundant.
- `src/types/database.ts` is hand-written; regenerate with the Supabase CLI later.
- Build emits one lazy chunk > 300 kB; revisit in Phase 9.
- Vite 8 / react-router 8 / TypeScript 6 are very new; pin to the previous major if a dependency problem appears.

## 9. Readiness for submission (V1)

> **Update 2026-12-08 ~15:00 IST:** production now runs **V2 + guided tour** (`main` = `56a06bc`, §16). The V1 notes below stay for history; V1 is tagged `v1-stable`.

**Ready.** All P0 requirements and the 20-row edge-case matrix are verified (§7g), and the live deployment was checked after the push. **Stable V1 code commit: `8bef6d8`** (pushed, deployed, verified). The commit that records this note changes only PROGRESS.md; tag that one or `8bef6d8` as `v1.0.0`. `v1.0.0` tag and `v2-redesign` branch intentionally **not** created.

- Live URL: https://trip-split-olive.vercel.app/ · Repo: https://github.com/HarshilJain12/TripSplit
- Demo access: sign up on the live site → "Try the demo trip".

## 10. Recommended next steps

1. Owner: smoke-test the live site with a fresh account: landing → "Try the demo trip" → sign up → open the demo.
2. Owner: make sure the GitHub repository is **public** and the README renders (screenshots).
3. Owner: run the cleanup SQL (§6) before submitting — it keeps the demo companions.
4. Owner: decide when to tag `v1.0.0` (on the stable commit in §9) and whether to start V2 on `v2-redesign`.
5. Optional: 2-minute demo video (script in §12).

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
| 2026-12-07 ~23:55 | Phase 4 pushed and live on Vercel |
| 2026-12-08 ~01:05 | Phase 5 implemented, hosted-verified (migration 0005 + verify_security by owner, 11 live checks, two-session browser run); committed locally |
| 2026-12-08 ~01:20 | Phase 5 pushed (68b614c); Vercel redeployed — live bundle contains the Phase 5 code, landing page and deep links load |
| 2026-12-08 ~01:40 | Owner applied 0006 + verify_security (passed) → live site could not open trips (PGRST201) |
| 2026-12-08 ~02:00 | Owner applied hotfix 0007 → live site verified working again |
| 2026-12-08 ~02:15 | Phase 6 implemented, hosted-verified (25 live checks, two-session browser run, 390 px); committed locally |
| 2026-12-08 ~02:25 | Phase 6 pushed (428f6c8); Vercel redeployed — bundle hashes match the verified build, live Members page checked signed in |
| 2026-12-08 ~02:50 | Phase 7 code + tests done; owner applied 0008 + verify_security (passed) |
| 2026-12-08 ~03:00 | Hosted check found every expense save failing (deferred trigger privileges) → 0009 written; owner applied it + verify_security (passed) |
| 2026-12-08 ~03:30 | Phase 7 hosted-verified (20 live checks, two-session browser run, 390 px); committed locally |
| 2026-12-08 ~03:40 | Phase 7 pushed (eb4b50e); Vercel redeployed — bundle hashes match the verified build, live Expenses page checked signed in |
| 2026-12-08 ~10:40 | Phase 8 domain (settlement, report), migration 0010 and UI done; 351 tests |
| 2026-12-08 ~10:45 | Owner applied 0010 + verify_security (passed) |
| 2026-12-08 ~11:00 | Phase 8 hosted-verified (20 live checks incl. 6 race rounds, Rajasthan demo closed via the UI, two sessions, 320 / 390 px); committed locally |
| 2026-12-08 ~11:15 | Phase 8 pushed (4aa6b56); Vercel redeployed — bundle hashes match the verified build, live Analysis page checked signed in |
| 2026-12-08 ~11:10 | Phases 9–10 started (compliance audit) |
| 2026-12-08 ~11:30 | Migration 0011 (demo trip) + 6 DB tests; owner applied 0011 + companions seed + verify_security (passed) |
| 2026-12-08 ~11:45 | Hosted demo verified; 27/27 consolidated edge-case run; width sweep + fixes |
| 2026-12-08 ~12:05 | README, PROGRESS, PROJECT_PLAN, DATABASE updated; all gates green; committed `8bef6d8` |
| 2026-12-08 ~12:14 | `8bef6d8` pushed (owner-approved); Vercel live, bundle hashes match; demo created and checked on the live URL |

## 12. Two-minute demo script (optional video)

1. (0:00) Landing page → "Try the demo trip" → sign up → My trips → "Open the demo trip".
2. (0:15) Canvas: three chapters, the Delhi group (collapse / expand), overnight train and cab, the skipped Rohtang Pass, "Choose mode" on an undecided leg; "+" to insert a stop.
3. (0:40) Timeline: the same route day by day, "3/4" people per stop.
4. (0:55) Members: Neha joins at Manali, Karan leaves after Solang Valley.
5. (1:05) Add expense from the header at Kasol: the split suggestion leaves Karan out (he has already left); exact split; save. Balances update.
6. (1:30) Analysis: budget used, Settle up (3 payments), category doughnut, day bars. Close trip → confirmation → Final report.
7. (1:50) Mention: exact paise, database-enforced roles and rules, real-time sync, 357 automated tests.

## 13. V1 stable backup and recovery (Phase 11, 2026-12-08 ~12:25 IST)

| Item | Value |
|---|---|
| Stable commit | **`8f42cfc`** (`docs: record Phase 9-10 push and live verification`); last code commit `8bef6d8` |
| Tags (annotated) | `v1.0.0`, `v1-stable` → `8f42cfc` |
| Backup branch | `backup/v1-stable` → `8f42cfc` (never commit to it) |
| Production deployment | https://trip-split-olive.vercel.app/ — Vercel production branch `main`; serving `index-Zn0-tabo.js` = the verified build of `8bef6d8` (later commits are docs-only) |
| Repository | https://github.com/HarshilJain12/TripSplit |
| Redesign branch | `visual-redesign` (created from `main` after this note; local until its first push) |
| Database | Hosted Supabase project: migrations **0001–0011 applied**, `supabase/seed/demo_companions.sql` run once, `verify_security.sql` (checks 1–118c) passed after 0011 (owner-run). No migration is pending. |
| Checks at backup time | typecheck ✅, lint ✅, `npm test` ✅ 22 files / 357 tests, build ✅; secrets audit ✅ (only `.env.example` tracked, `.env.local` ignored, no key patterns in history) |

**Rules for the redesign (V2)**
- Work only on `visual-redesign` (or branches from it). Do not commit redesign work to `main` or `backup/v1-stable`, and never move or delete the V1 tags.
- Pushing `visual-redesign` gives a **Vercel preview** URL; production (`main`) is untouched. The preview uses the **same Supabase project** (same env vars), so the redesign must stay UI-only: no migrations that change or remove existing tables, columns, RPC signatures or RLS. If a database change is ever unavoidable, it must be additive and backward-compatible with V1, applied with the owner's approval, and V1 must keep passing `verify_security.sql`.
- Never force-push; merge into `main` only with the owner's explicit approval after the redesign is verified.

**Returning to V1**
1. Look at V1 locally: `git switch --detach v1.0.0` (or `git switch backup/v1-stable`).
2. Restore V1 code on `main` without rewriting history (if a redesign was merged and must be undone): `git switch main`, then `git revert -m 1 <merge-commit>` (or `git revert <commit>…` for individual commits), run the checks, and push normally. Do **not** use `reset --hard` or force-push without the owner's approval.
3. Production rollback without code changes: Vercel dashboard → Deployments → pick the deployment of `8bef6d8`/`8f42cfc` → **Promote to Production** (instant).
4. Database: V1 needs exactly migrations 0001–0011 + the demo companions. As long as V2 adds nothing incompatible, no database step is needed to return to V1.

## 14. Phase 12 — V2 "authentic travel journal" redesign (branch `visual-redesign`, 2026-12-08 ~12:40–13:15 IST)

**Scope: presentation only.** No migration, no RPC/RLS/auth change, no change to money, split, ledger, eligibility, settlement or report code. `src/domain` changes are display constants only: `CARD_W` 184 → 196 and `CARD_H` 128 → 228 (the collapsed group card is now a Polaroid; saved offsets are relative to the slot, so saved layouts stay valid) and `SECTION_LABEL.chapter` "Chapter 01" → "Chapter I".

### Design system
- Tokens (`src/styles/tokens.css`; V1 names kept so every screen restyled at once) — **vivid print palette** (owner feedback 13:07: first pass looked dim): warm parchment `#F0DDB5`, photo paper `#FCF4E3`, sand lines `#B8955C`, vintage ink `#3D2A1B` (body text, 10.2:1), muted ink `#654C35` (6.0:1 on parchment, ≥6.3:1 on tickets/slips), route ink (primary, token `forest`) `#2C5878` (5.7:1; paper text on it 6.9:1), stamp red `#B9522C` / deep `#93391B` (5.5:1), brass `#DCA63C` / `#73530F`, clear blue `#4F84AB`, green `#6B8A35`, leather `#8A5A34`. Ratios computed, all text ≥ 4.5:1. Radii 2–5 px, paper-on-paper shadows. Cards: sky-blue tickets, golden slips, red-margined memos, red-topped postcards; routes and scene prints re-saturated; logo, favicon and theme colour updated.
- Type: Fraunces (editorial headings), Inter (UI, forms, **all money**), Caveat (handwriting: captions, dates, notes — never money or inputs), Special Elite (typewriter eyebrows, stamps, ticket labels).
- `src/styles/journal.css`: paper grain, canvas vignette, map sheet, Polaroid, iron nail (pure CSS), ticket + perforation, reservation slip + tag hole, memo, ink stamp, journal page with stitched binding, vehicle label. No per-node filters.

### Assets (all original, in the repo, nothing fetched)
- `src/assets/journal/map-tile.svg` (seamless decorative map: graticule, contours, river, dotted road — no real geography), `grain.svg` (paper grain; 8 Dec: after trying a handmade-paper texture, a fictional island map, a hand-inked SVG world map on parchment, and the owner's own vintage world-map image, the owner chose to keep this original simple, minimalist canvas background, restored exactly as at 7645195), `hero-canvas.jpg` (a real screenshot of the redesigned demo-trip canvas, used on the landing page).
- `src/features/route/journalArt.tsx`: 7 generic scenes (mountains, urban, coastal, rural, forest, heritage, journey road — no landmarks), 8 vehicle sketches (train, car, bus, scooter, plane, metro, footprints, undecided), compass rose.
- `src/features/route/journalScene.ts` (+ 4 tests): scene from generic words in the group / stop names, then stop subtypes, else the road; stable tilt from an id; "DAY 02 · 16 DEC" → "Day 02 / 16 December"; Roman numerals.

### Canvas
- Map paper drawn in React Flow's `ViewportPortal` (pans and zooms with the journey, `pointer-events: none`, extends 2400 px around the route); compass rose below the first chapter.
- Chapters: "CHAPTER I / Departure / The journey begins." (II Exploration / Collecting moments., III Return / The road back home.), written just above each chapter page; fit-view and "Jump to" leave room for them.
- Day dividers: handwritten "Day 02 / 16 December" over a dashed ink line, at the top of the chapter.
- Collapsed group = Polaroid nailed to the map, modelled on the owner's reference photo (13:20): whiter stock with lifted corners, a 15 px iron nail through the top border, a large scene print (spend tag top-left, "N stops" stamp), and a centred two-line handwritten caption ("2. Lahaul day trip / 6 Dec · Day 5"), then "Open page" and details. Card 196×228 (`CARD_W`/`CARD_H`; display constants only). Only the inner print tilts (±2.4°, from the id); the node box and handles stay square.
- Nails (revised 8 Dec after owner feedback that the domed brass pins "look like balls"): `.nail` / `.nail-lg` (11 / 15 px) is now a flat, brushed-iron nail head (conic-gradient metal, dark rim, centre dent, faint rust, tight contact shadow), flush with the card. They are used sparingly: Polaroids, journal pages (top-left corner), activity memos, trip postcards and the landing hero. Tickets, reservation slips and place postcards no longer carry one.
- Expanded group = opened journal page (stitched binding, iron nail, handwritten title, the same add / details / collapse buttons; the header is still the drag handle).
- Stops: transit = ticket / boarding pass with perforated stub; accommodation = ochre reservation slip with tag hole; activity = pinned memo (tilts ±1.4°) with a framed sketch; place = postcard. Every card keeps name, category, schedule, status (now an ink stamp), participants, spend / estimate and the details button.
- Routes: the same stroke-stack technique, re-inked (rails + sleepers, road + centre line, bus road, scooter lane, dashed flight arc, metro, footprint dots, neutral dashes). Vehicle badge = sketched vehicle on a paper label; the selected route animates the sketch (still off with reduced motion / the existing toggle). Unspecified = dashed line + "Select transport" (two lines; only the "?" label where the gap is under 140 px, so it never covers a neighbouring card's ⋯ button). The + insert button, chips and collapsed-group mapping are unchanged.

### Other screens
- View headings: typewriter eyebrow, serif title, handwritten aside ("Timeline — the journey so far", "Expenses — the expenditure journal", "Members — the travelling party"; Analysis is titled **"The Journey, in Numbers."**).
- Timeline: handwritten day headings, Roman chapters, groups as journal pages. Members: passport-inspired cards (framed initials, typewriter labels; deliberately not official-looking). My Trips: pinned postcards with a generic scene from the destination name, plus an "A new journey" card. Landing: "Every journey has a story. / Plan it together." + the brief's subtitle, Get started / Sign in / demo, the real canvas screenshot as hero, three chapter notes (feature grid removed; no reviews or testimonials).
- Status labels (`TicketLabel`) are rubber stamps.

### Verification (2026-12-08 ~13:10 IST, this machine)
- `npm run typecheck` ✅ · `npm run lint` ✅ · `npm test` ✅ **23 files / 361 tests** (all 357 V1 tests unchanged and passing, incl. money, split, ledger, settlement brute-force / property tests and the PGlite DB/RLS tests) · `npm run build` ✅.
- Financial output identical: Expenses / Analysis of the demo trip show ₹88,100 total, 97 % of ₹90,000, 3 payments / ₹34,999.99 — the same figures recorded for V1 in §1.
- Screenshots (headless Edge via CDP, signed in as the disposable test user) at 1440×900 and 390×844: canvas (fit, zoomed, collapsed, expanded, 36-stop trip), landing, My Trips, Timeline, Expenses, Members, Analysis → `docs/screenshots/v2-*.jpg` (the V1 "before" shots are `v1-*.jpg`).
- Performance: 36-stop / 5-group test trip, 41 nodes + 32 edges: continuous wheel-panning held ~61 fps in headless Edge without GPU — indicative only.
- **Not verified:** real touch devices, Firefox / Safari, a screen-reader pass of the new canvas, the Vercel preview (not pushed yet), two-browser concurrency (no write path changed).

### Decisions (Phase 12)
- 2026-12-08 13:00 — Kept the V1 token *names* (forest / terracotta / mustard…) with new vintage values so every screen restyles without code changes; "forest" now means route-ink blue.
- 2026-12-08 13:00 — New dependencies `@fontsource/caveat` (OFL-1.1) and `@fontsource/special-elite` (Apache-2.0): self-hosted handwriting and typewriter faces the brief asks for; declared in the README.
- 2026-12-08 13:05 — Generic SVG scenes instead of photos: no licensing risk, no invented landmarks, tiny and fast. Photo uploads (brief P4) not built.
- 2026-12-08 13:10 — Vehicle animation stays "selected connection only" (not hover) so dozens of routes stay cheap.

### Limitations
- Scenes are generic and inferred from words; a place without hints gets the neutral road.
- Polaroid captions are one line (truncated with a tooltip; full name in the details panel).
- The handwriting font is decorative only; never used for amounts or inputs.

### Next steps
1. Owner: approve pushing `visual-redesign` → Vercel builds a **preview** URL (production stays on `main` / V1).
2. Smoke-test the preview on a phone and in a second browser.
3. Only with explicit approval: merge into `main` (recovery steps in §13).

## 15. Phase 13 — interactive guided tour (branch `visual-redesign`, 2026-12-08 ~14:20–14:45 IST)

**Scope:** onboarding only. No migration, no RPC/RLS change, no change to `src/domain`, no new dependency. The tour never saves anything: it only moves between views and pans / zooms the canvas.

### What it does
- **Invitation** on the first trip a user opens: "Every journey starts somewhere." — *Take me on a tour* / *I'll explore on my own* (journal dialog with the compass rose). Either answer (or closing it) is remembered per user and the invitation never comes back.
- **Spotlight tour, 10 steps (~60–90 s):** (1) chapters, (2) zoom / fit / Auto Arrange, (3) add and insert stops, (4) location groups, (5) transport connections, (6) stop details, (7) Timeline, (8) Members + Invite, (9) Expenses + Add expense, (10) Analysis and settling up. A dimmed overlay with a mustard outline around the real element(s); the card shows "Step N of 10", title, text, **Back / Next (Finish) / Skip tour** and a close ×.
- **Moves between views** (canvas → timeline → members → expenses → analysis) with `replace` navigation and **returns to the view it started from** at the end, on Skip, × or Esc.
- **Canvas steps:** step 1 fits the whole journey; steps 3–6 centre the highlighted element at a readable zoom (only the view changes; nothing is written).
- **Context-aware fallbacks:** each step has variants. E.g. no location group → points to *Add location group*; viewer / completed trip → a short note explaining who can add stops; no matching element at all → a centred card. Elements are found by stable `data-tour` attributes.
- **Help (?)** in the header (also on phones): *Restart guided tour* and a "Basic controls" reference (pan, zoom, tidy, insert, details, jump, record an expense).
- **Accessibility:** `role="dialog"` with labelled title / body; focus moves to the card and returns afterwards; Tab stays inside the card; ← / → for Back / Next; Esc closes; the overlay blocks the app so nothing can be changed by accident; transitions and canvas animation off with `prefers-reduced-motion`; card size and placement adapt to 390 px (never covers the highlighted tab).

### Files
- New: `src/features/tour/` — `tourSteps.ts` (steps, variants, view ↔ path), `tourPrefs.ts` (per-user preference), `tourContext.ts`, `TourProvider.tsx` (state, navigation, invite), `GuidedTour.tsx` (overlay, measuring, card placement, keyboard), `TourInvite.tsx`, `HelpDialog.tsx`, `tour.test.ts` (9 tests).
- Touched (attributes / wiring only): `TripWorkspaceLayout.tsx` (wraps the workspace in the provider), `WorkspaceHeader.tsx` (Help button, `data-tour` on tabs / Add expense / Invite), `TravelCanvas.tsx` (`data-tour` on toolbar + listens for the tour's fit / focus events), `RegionNode.tsx`, `GroupNode.tsx`, `StopNode.tsx`, `LegEdge.tsx` (`data-tour` only).

### Verification (2026-12-08 ~14:30–14:40 IST, this machine)
- `npm run typecheck` ✅ · `npm run lint` ✅ · `npm test` ✅ **24 files / 370 tests** · `npm run build` ✅.
- Headless Edge via CDP against the local dev server, signed in as disposable test users (no real user data):
  - **Desktop 1440×900, demo trip (admin):** invitation → all 10 steps highlight real elements, cross-view navigation, Back, Finish returns to the canvas; preference `started` → `completed`; no invitation after reload; no page errors.
  - **Mobile 390×844, same trip:** all 10 steps — card fully on screen, focus inside the card, the highlighted bottom tab / header button stays visible (steps 8–9 re-checked after a placement fix).
  - **Edge cases (viewer on a completed trip with no groups):** *I'll explore on my own* saves `dismissed`, no invitation on another view; Help → Restart starts at step 1 on the canvas; steps 3–4 fall back to text-only cards; ← / → work; Esc closes and returns to Timeline (where it was started).
- Screenshots: `docs/screenshots/v2-tour-invite.jpg`, `v2-tour-step.jpg`, `v2-tour-mobile.jpg`.
- **Vercel preview (2026-12-08 ~14:50 IST):** pushed with the owner's approval; Vercel built the preview from `b26b36a` (Ready). The preview is behind Vercel Deployment Protection, so the agent could not open it; **the owner walked through the tour on it and reported "It works".**
- **Not verified by the agent:** real touch devices, Firefox / Safari, a screen-reader pass, reduced-motion in a real browser setting (code path only).

### Limitations
- The "already seen" flag is per browser (`localStorage`), so a user on a new device is invited once more.
- Step count is always 10; a missing element shows a fallback note rather than skipping the step.
- The tour changes the canvas view (fit / zoom) and does not restore the previous zoom afterwards.
- Elements are re-measured every animation frame while the tour is open (cheap: a handful of `getBoundingClientRect` calls).

### Next steps
1. ~~Push `visual-redesign` → Vercel preview; owner smoke-test~~ — done, owner confirmed the tour works.
2. Only with explicit approval: merge into `main` (recovery steps in §13), then smoke-test production and list the tour among the README's live extras.

## 16. V2 + guided tour promoted to production (2026-12-08 ~14:55–15:05 IST)

- **Owner approved** "merge and deploy" after checking the tour on the Vercel preview.
- `git merge --ff-only visual-redesign` on `main` (no merge commit; `main` had nothing that `visual-redesign` lacked) → `main` = `56a06bc`. Before pushing, on `main`: `npm run typecheck` ✅ · `npm run lint` ✅ · `npm test` ✅ 24 files / 370 tests · `npm run build` ✅ (`index-Bqq9RX-D.js`). Only `.env.example` (placeholders) is tracked.
- Pushed `main` and `visual-redesign` (normal push). Vercel production served the new build **21 s** later: live `index.html` → `index-Bqq9RX-D.js` (same hash as the local build); `App-D4GzHDWd.js` contains the tour strings and `create_demo_trip`.
- **Live smoke test** (built-in browser, narrow ~350 px pane, signed in as the disposable test admin "Aman (demo)", demo trip `30b0d444…`): `/`, `/trips`, `/login`, `/signup?next=…` and a deep trip link return 200; landing shows the V2 design; the trip opens with 28 canvas nodes; the invitation appears; all 10 steps run in order across canvas → timeline → members → expenses → analysis with the expected highlights (step 9: 2, step 10: 1) and the card on screen; Finish returns to the canvas, preference `completed`, no invitation on the next page load. Money unchanged: Expenses shows ₹88,100 total and "You're owed ₹34,999.99" (same as V1). No console errors from the app.
- README now lists the travel-journal design and the guided tour as live, with V2 screenshots; V1 screenshots are kept for comparison.
- **Rollback (owner approval needed):** see §13 — redeploy `v1-stable` (e.g. promote the earlier production deployment in Vercel, or revert `main` to `8f42cfc` with a new commit; no force push).
- **Not verified:** a full desktop-width pass on production (done on localhost and by the owner on the preview, same code), real phones, Firefox / Safari.
- **Owner to do before submitting:** make sure the GitHub repository is **public** (signed out it returned 404 on 2026-12-08 ~14:45 IST); run the §6 cleanup SQL if wanted.

## 17. Phone layout for the canvas (2026-12-08 ~15:35–16:00 IST, branch `visual-redesign`)

**Why:** the left-to-right chapter canvas suits laptops; on a phone it meant panning sideways through a short strip. **Owner asked** for a phone-specific layout and for the app to ask phone or computer at the start.

**What:**
- `src/domain/layout.ts` → `computeVerticalLayout(items, collapsed, breaks)` (pure, same `CanvasLayout` shape): chapters stacked down the page (same width), stops downwards on one column, activities stepped right by `V_ACT_SHIFT`, collapsed groups = Polaroid on the column, expanded groups grow downwards, day dividers as horizontal lines just above the card that starts the day. Saved offsets ignored. +7 tests in `groups.test.ts` (order goes downwards, chapters stacked without overlap, activity step, group sizes, offsets ignored, day dividers, phone width).
- `src/lib/canvasOrientation.ts`: per-device choice (localStorage, synced via an event), suggestion = width < 768 px → phone.
- `LayoutChoiceDialog` ("Where are you planning from?" — On a phone / On a computer, suggested one marked and focused); closing it keeps the suggestion. The tour invitation waits until it is answered.
- Canvas: top/bottom handles, straight vertical connections, flights bow to the right, vehicle badge left of the line and journey chip right of it, placed just below the card the connection leaves (clear of day labels and the next chapter's title); chapter titles stacked to the right of the route line; starts at the top of the journey at a width that fits the screen; Jump to / Places scroll to the chapter / group; the frame button returns to the start; mouse wheel scrolls down the page; dragging and Auto Arrange are off. Toolbar button **Phone layout / Computer layout**. Hint line, Help and tour step 2 mention it.

**Verified (headless Edge, local dev server, disposable test user A, demo trip):**
- 390×844: question shown first (phone suggested) → tour invitation → canvas fits the width (zoom ≈ 1.09, no horizontal page scroll), Departure title visible; wheel scroll moves down; Jump to Return lands on its title; choice survives reload; full 10-step guided tour runs in the phone layout with no errors.
- 1440×900: question suggests computer; left-to-right canvas unchanged (same region positions as before); toolbar switch to phone and back works (fit view restored, Auto Arrange back).
- `npm run typecheck` ✅ · `npm run lint` ✅ · `npm test` ✅ 24 files / 377 tests · `npm run build` ✅.

**Limitations:** in the phone layout a connection line can cross a group's header text where it enters the group, and a day label where it crosses the line; cards cannot be dragged there (by design). Not verified on real phones, Firefox or Safari.
