# PROJECT_PLAN.md — TripSplit

> Authoritative product specification. Read this first, then `AGENTS.md`, then `PROGRESS.md`.
> Precedence if documents disagree: **Problem Statement (PS) > this file > AGENTS.md > PROGRESS.md.**

**Tag legend used throughout**

| Tag | Meaning |
|---|---|
| `[PS]` | Mandatory requirement from the official Problem Statement. Never trade away. |
| `[AGREED]` | Product decision agreed with the owner during ideation. Do not change silently. |
| `[PROPOSED]` | Added during Phase 0 to close a gap or contradiction. Becomes `[AGREED]` once the owner confirms (see §21 and §26). |

Owner = the person running this hackathon entry. Agent = any coding agent working in this repo.

---

## 1. Competition facts `[PS]`

- **Event:** Prompt Wars — GDG IIT Patna × Hack2Skill. Problem: *TripSplit — Build and Deploy a Collaborative Group Trip Planner with Multi-Stop Routes and Smart Expense Settlement.*
- **Format:** solo, 1-day hackathon. Kick-off **7 Dec 2026 09:00 IST**. Submission deadline **8 Dec 2026 18:00 IST**.
- **Code must be written inside the event window.** Open-source libraries and boilerplate are allowed *if declared* (list them in the README).
- **Penalties / disqualification:** plagiarism → disqualification; exposed API keys/secrets in the repo → penalties; dead deployment link → scored on code + demo only, with a significant penalty; no submissions after the deadline.
- **Evaluators may run hidden scenarios from PS §5 on the live site.** Extra features score only if they work on the deployed site and are listed in the README.
- **Deliverables:** (1) live public URL (main flow reachable by evaluators; pre-filled demo trip recommended); (2) public GitHub repo with full source, README (overview, features, stack, setup, env vars, late-joiner + settlement logic, extra features, screenshots) and `.env.example`; (3) optional 2-minute demo video.
- **Technical rules:** free stack choice; a database is required; maps/LLM optional; no committed keys; **money logic is deterministic code, never LLM output**; external APIs must fail gracefully; keep deployment live until the evaluation end date (date not stated in the PDF — confirm).

### 1.1 PS requirement checklist (traceability)

| PS § | Requirement | Where covered here |
|---|---|---|
| 4.1.1 | Create trip: name, origin, destination, dates, base currency | §10 |
| 4.1.2 | Invite via shareable link or join code | §12 |
| 4.1.3 | Join anytime; system records join date/time | §12, §13 |
| 4.1.4 | Mark people left/inactive from a point | §13 |
| 4.1.5 | ≥ 2 roles: Trip Admin, Member | §12 |
| 4.1.6 | Everyone sees same data (realtime = bonus, refresh = minimum) | §12, §19 |
| 4.2.1–5 | Origin, destination, any number of stops; add/remove/edit/reorder incl. mid-route insert; mode per consecutive pair (≥ car/cab, bus, train, flight, bike/two-wheeler, walking); arrival/departure, duration, notes; shared route | §4–§9 |
| 4.3.1–5 | Expense fields; equal + exact split; late-joiner/early-leaver rule + admin override; fixed up-front costs; exact rounding | §13, §14 |
| 4.4 | Live running balances | §17 |
| 4.5.1–5 | Total + per-person spend; category chart; day-wise trend; paid vs consumed; minimised settlement | §18 |
| 4.6 | Modern consistent UI, responsive, loading/empty/error states, fast expense entry, easy route editing | §9, §11, §14, §19 |
| 4.7 | Live public URL + GitHub linked | §27 |
| 5 | 9 edge-case scenarios | §24 (test matrix) |
| 7–8 | Stack/DB/keys/deterministic money/deliverables | §22, §25, §27 |

**Finding:** the agreed spec covers every PS requirement; no PS requirement is missing. The gaps are *ambiguities and risks*, listed in §21 and §22.

---

## 2. Product vision `[AGREED]`

A **visual, journal-style group-travel planning canvas** (think FigJam/Miro specialised for trips) with a **unified contextual expense and settlement system** underneath.

- The **canvas is the USP**: stops, journeys, activities and stays are nodes connected by mode-specific transport connectors. Expenses/notes/timings/attachments can optionally hang off nodes and connectors.
- It is **not** a Splitwise clone and **not** a generic itinerary dashboard.
- Useful *before* the trip (planning), *during* (tracking) and *after* (settlement + recap).
- **Principle:** a genuinely functional collaborative product with a distinctive canvas beats an impressive but incomplete prototype. Mandatory functionality is never sacrificed for visuals or optional features.

---

## 3. Journey structure `[AGREED]`

Every trip has three sections, rendered as regions of **one continuous horizontal canvas**, progressing left → right:

1. **Departure** — origin to primary destination (may span days, include intermediate cities, hotels, transport changes).
2. **Exploration** — the destination(s): multiple cities, stays, restaurants, activities.
3. **Return** — back journey. **Return destination is configurable** and need not equal the origin.

`[PROPOSED]` Return destination defaults to the origin and is editable in trip settings / on the canvas (creation form stays minimal, §10).

---

## 4. Canvas behaviour `[AGREED]`

Required interactions: pan, zoom, **fit whole journey**, jump to Departure/Exploration/Return, expand/collapse location groups, sections auto-expand as stops are added, insert intermediate stops, edit/remove/reorder stops, **Auto Arrange**, drag nodes freely.

**Hybrid positioning.**
- New nodes are placed automatically in a logical chronological layout.
- Users may drag nodes freely. **Visual position and chronological order are separate fields.** Dragging never changes route order, times or expense eligibility.
- Explicit controls change itinerary order (move earlier/later, "move after…", drag in Timeline).
- Custom positions persist and sync between collaborators. Auto Arrange resets them to a clean layout.
- The trip is always a **valid ordered itinerary** — no arbitrary/disconnected/invalid graphs, no free-form edge drawing.

`[PROPOSED]` Position storage: each node stores **`(pos_dx, pos_dy)` as an offset from its auto-layout slot**, not absolute coordinates. Rationale: day bands, group expand/collapse and re-ordering all re-run auto layout; offsets keep nodes where the user nudged them *relative to their place in the route* and keep day bands aligned. Auto Arrange = set all offsets to 0.

`[PROPOSED]` Collapse/expand state is **per-user (local)**, not shared, so one person browsing does not collapse everyone else's view.

---

## 5. Hierarchical location groups `[AGREED]`

- A **Location Group** is a city/town/village/region *container* holding ordered physical stops. It is **not** an extra physical stop and must not duplicate journeys or expenses.
- Collapsed route example: `IIT Patna → Delhi → Manali`. Expanded Delhi shows `New Delhi Railway Station → Hotel Check-in → Sarojini Market → Hotel Checkout → Cab Pickup Point`; each internal stop has its own connection, timing, notes, expenses.
- Collapsed group summary: name, date range, number of internal stops, recorded expenses, expand/collapse control.
- Internal itinerary + external connections form **one logically continuous chronological route**.
- V1 depth: **group → stop only** (no unlimited nesting).

`[PROPOSED]` Data rule: the route is a **flat ordered list of physical stops**; a group is a *label on a contiguous range* of that list (`stops.group_id`). Collapsed edges are **derived** (the connection leaving the group's last stop / entering its first). Contiguity is enforced inside the structural RPCs, never trusted from the client.

**Implemented in Phase 4 (2026-12-07)** as proposed, with these recorded refinements (details: `PROGRESS.md` decisions log, `docs/DATABASE.md` "Migration 0004"):
a group always has ≥ 1 stop (created together with its first stop; removed when emptied); all its stops share one chapter; only a first/last stop can leave it; deleting a group means *Ungroup* (stops stay); collapse/expand state is personal (per browser), not shared; the date range is derived from stop times; the "recorded expenses" summary item waits for Phase 7 (no fake figures). The legacy `location_group` stop category remains only as the anchors' "Place" category.

---

## 6. Node categories `[AGREED]`

| Category | Examples |
|---|---|
| **Location Group** (container) | City, town, village, region |
| **Transit** | Railway station, airport, metro station, bus stand, cab pickup, interchange |
| **Accommodation** | Hotel, hostel, homestay, resort, campsite, check-in, checkout |
| **Activity / Stop** | Tea break, restaurant, sightseeing, shopping, adventure, religious visit, rest/fuel stop, photography, entertainment, custom |

Subcategory (`subtype`) drives icon/appearance only — **no separate business logic per subtype**.

Each physical stop supports: name; type + optional subtype; planned arrival and departure date/time; duration (derived when possible); notes; optional estimated cost; optional actual expenses; participant selection; optional attachments; activity status where useful. **Timings and money are never mandatory.**

`[PROPOSED]` Activity status enum: `planned | done | skipped` (feeds the recap's "completed activities").
`[PROPOSED]` Hotel check-in and checkout are two independent stops with an optional `linked_stop_id` pairing them; a multi-day stay is shown on the arrival day with a span marker across later day bands. No automatic charge is ever created at either event.

---

## 7. Transportation connections `[AGREED]`

Connections are a visual differentiator, **not** identical arrows.

Mandatory modes `[PS]`: Car/Cab, Bus, Train, Flight, Bike/Two-wheeler, Walking. Additional `[AGREED]`: Metro.

| Mode | Visual |
|---|---|
| Train | Railway-track connector + small train |
| Car/Cab | Road with lane markings + car |
| Bus | Road + bus |
| Flight | Curved dashed flight path + aircraft |
| Metro | Metro-track style |
| Walking | Dotted pedestrian path |
| Bike | Road + two-wheeler |
| Unspecified | Neutral connector prompting mode selection |

Lightweight SVG/CSS only; optional light animation that must not hurt performance or usability.

Connections are interactive. Clicking opens: mode picker, departure/arrival details, notes + booking info, participating travellers, optional estimate, optional actual expenses.

**Insert-between:** a **plus button on a connection** inserts a stop (`Patna → Manali` becomes `Patna → Delhi → Manali`); the two new connections choose modes independently.

**Safety:** inserting/removing stops must never silently destroy a connection's financial records or booking details. `[PROPOSED]` rule in §21 (G5–G7).

---

## 8. Dynamic day partitions `[AGREED]`

- Not created manually. Derived from planned arrival/departure dates.
- Visually distinguish calendar days; boundaries update as timings change; the canvas stays continuous.
- Must support: tentative/incomplete timings, overnight transport, multi-day stays, transport that crosses midnight.
- Missing timings never block itinerary creation. **Conflicting timings produce warnings, not blocks.**

**Implemented in Phase 5 (2026-12-08)** — see `PROGRESS.md` §4c and decisions log: day = a stop's arrival (else departure) date in the trip timezone; separators/day headings are derived from dates in itinerary order (never positions); undated stops stay in place and start no day (refinement of the proposal below); date-only values ("Time TBD") via `*_time_tbd` flags; within-stop/within-leg reversed intervals are rejected (client + DB trigger), all other conflicts are warnings; an overnight journey stays one leg.

`[PROPOSED]` Rules: day bucketing uses the **trip's IANA timezone** (§21 G1). A stop/leg with no time inherits the day of the nearest preceding timed item and is shown as *unscheduled/tentative*. A leg or stay that crosses midnight spans multiple day bands. Warnings: departure before arrival on the same stop, leg arrival before its departure, a stop starting before the previous stop's departure, a stop outside the trip date range.

---

## 9. Stop and leg editing — integrity `[PROPOSED]`

All structural operations (insert, delete, reorder, regroup) run as **server-side RPCs** (Postgres functions, one transaction each) so concurrent users cannot corrupt order or leave dangling connections. Ordering uses **fractional indexing** (`order_key`), so insert/reorder touches one row, not the whole list.

---

## 10. Trip creation `[AGREED]`

Collect only: trip name, origin, main destination, start date, end date, base currency (default **INR**, configurable). Then auto-generate the skeleton: the three sections with origin, destination and return placeholders and unspecified connections between them. Do **not** force hotels, activities, transport, budgets or intermediate stops at creation.

`[PROPOSED]` `trips.timezone` is captured silently from the creator's browser (editable in settings).

---

## 11. Main views `[AGREED]`

The canvas is primary but not the only interface. All views read/write the **same persisted data** (no disconnected copies).

1. **Canvas** — primary visual planning workspace.
2. **Timeline** — chronological itinerary; the mobile-first alternative and full-featured route editor.
3. **Expenses** — ledger, quick-add, live balances.
4. **Members** — invitations, roles, participation, member management.
5. **Analysis** — estimated vs actual, financial reports, settlement, recap.

Interaction conventions: plus on a connection inserts a stop; clicking a node opens a right-side details panel (bottom sheet on mobile); clicking a connection opens transport details; expand/collapse reveals group contents; dragging repositions; context/action menus for edit, duplicate, reorder, delete; Auto Arrange restores layout. **Touch-friendly alternatives to right-click are mandatory.**

---

## 12. Collaboration, authentication, roles `[AGREED]`

- Real multi-user app with authentication. Create/access trips when signed in. Invite via **shareable link or join code**. Join existing/ongoing trips. See and edit shared data. **Aim for realtime sync**; refresh-based is the PS minimum.
- Concurrent edits must not corrupt data or silently lose data. **No whole-document overwrites** — granular updates only.
- **Role restrictions are enforced by backend/database authorisation (RLS + RPC checks), not just hidden UI.**

### Permission matrix

| Action | Member | Admin | Basis |
|---|---|---|---|
| View whole itinerary, expenses, balances | ✔ | ✔ | `[AGREED]` |
| Add/edit/delete/reorder stops, groups, connections; edit timings/notes; reposition nodes | ✔ | ✔ | `[AGREED]` (no approval needed) |
| Add expenses (incl. on behalf of another payer) | ✔ | ✔ | `[AGREED]` |
| Edit own expenses | ✔ | ✔ | `[AGREED]` — **confirmed Phase 7:** "own" = **I recorded it** (`recorded_by`); being the payer alone does not grant edit |
| Edit other members' expenses | ✘ | ✔ | `[AGREED]` |
| Delete an expense | own only (recorded by me) | any | **confirmed Phase 7** (soft delete, version-checked) |
| Invite others (see join code/link) | ✔ | ✔ | `[AGREED]` |
| Rotate/disable join code | ✘ | ✔ | `[PROPOSED]` |
| Trip settings (name, dates, currency lock, budget, return destination) | ✘ | ✔ | `[AGREED]` |
| Set/correct join & leave times; manage participation | ✘ | ✔ | `[AGREED]` |
| Override default expense eligibility | ✘ | ✔ | `[AGREED]` |
| Promote/demote members | ✘ | ✔ | `[PROPOSED]`; last admin cannot demote/leave |
| Mark *self* as left (sets leave time = now) | ✔ | ✔ | `[PROPOSED]` |
| Close / reopen trip | ✘ | ✔ | `[AGREED]` |

Sharing the link grants edit access to anyone holding it. `[PROPOSED]` Admins can rotate or disable the code at any time.

---

## 13. Member participation `[AGREED]`

- **One shared itinerary.** No per-traveller branching routes in V1.
- Members may join mid-trip, leave early, skip individual activities, take part in selected journeys and expenses.
- **Joining the workspace ≠ physically joining the trip.** Someone may plan from day 1 but travel only from Day 3.
- Late joiners are not auto-charged for earlier expenses; early leavers not for later ones. Admins may explicitly override.
- Historical allocations never silently change when membership/participation changes.

`[PROPOSED]` Model on `trip_members`: `joined_at` (system, immutable) · `participates_from` (defaults to `joined_at`, admin/self editable) · `participates_until` (null = still in) · `status`. One participation interval per member in V1 (leave-and-rejoin is out of scope; documented limitation). Members with expenses are never hard-deleted — they become `left` and still appear in balances and settlement.

**Default expense eligibility** = members whose `[participates_from, participates_until)` contains the expense's `occurred_at` ∩ participants selected on the linked stop/leg (if any). The result is only a *suggestion* in the form; what the user submits is stored as persistent allocations.

`[AGREED — confirmed in Phase 6, 2026-12-08]` (owner's Phase 6 brief; implementation in `PROGRESS.md` §4d):
- `status` = workspace access only; physically leaving = `participates_until` (leavers keep access, role, balances). Only **admins** set official travel dates (date + time, optional joining/leaving stop; a stop's time is a suggestion, never copied automatically). **No self-leave** (supersedes "admin/self editable" above).
- Default `participates_from`: planning trip → planned trip start (00:00, trip timezone); ongoing trip → the join moment. Shown as "default, not yet confirmed" until an admin saves.
- Boundary rule `participates_from <= t < participates_until`; a date-only reference counts only if the whole local day is covered; undated items are tentative. Reference instant: stop arrival (else departure), journey departure (else arrival).
- Stops/journeys have `participant_mode` "everyone travelling then" vs "only selected people" (fixed list, stable when members join); any active member edits it; including someone outside their dates is admin-only.
- Advance expenses (booked before use) take eligibility at the moment of use, or beneficiaries are chosen explicitly. Window edits never rewrite stored allocations.
- Lifecycle: admin "Start the trip" records `started_at`; admin "Close trip" (confirmed against the ledger fingerprint) and "Reopen trip" since Phase 8.

---

## 14. Expense management `[AGREED]`

- Planning and finance are connected but independent. **Every expense is optional.** A full itinerary needs zero expenses.
- No auto-generated charges when a hotel/activity/connection is created.
- Actual expenses can attach to (1) a stop, (2) a connection, (3) nothing — a general trip expense. **One unified ledger.** Multiple expenses per stop/connection allowed.
- Hotels: check-in/checkout are separate events; accommodation spend may be recorded at booking, check-in, checkout or whenever paid. No auto hotel charge; no duplicates.
- Prepaid package (e.g. whole Manali package): record **one** general advance expense; leave covered hotels/connections without expenses. No package-management system in V1.
- A node with no expense is **never** labelled free/paid/zero-cost.
- **Deletion safety:** deleting a stop or connection never silently deletes its expenses; they are retained as general trip expenses or reassigned.

### Expense fields `[PS]`+`[AGREED]`
Title · amount · category (**Stay, Food, Transport, Activities, Shopping, Other**) · date+time · **one payer** · participants · split method (**Equal** among selected, **Exact** per person) · optional notes · optional receipt · optional stop/connection reference. Participant selection is independent of split method. Single-person expenses allowed. Recording on behalf of another payer allowed. A **global quick-add** action must exist (mobile-first, few taps `[PS]`).

### Financial correctness `[AGREED]`
- Deterministic code only. Never an LLM for allocations/balances/settlement.
- **Integer minor units** (paise) everywhere; no floats in money paths.
- Equal split: `base = floor(total / n)`, `r = total mod n`; add 1 minor unit to the first `r` participants in a **stable, documented order** (`[PROPOSED]` order = participants sorted by `joined_at`, then `id`). Allocations always sum exactly to the total.
- Exact split: allocations must sum **exactly** to the total, else the form blocks submission and shows the remaining difference.
- Payer may be a participant; **own share is never owed to self** (net = paid − consumed).
- **Allocations are stored as rows** (`expense_allocations`), never recomputed from the current member list.
- Unit tests for all financial calculations (§24).

`[PROPOSED]` Single base currency per trip, no FX in V1. A small currency table carries each currency's minor-unit exponent (INR 2, JPY 0, …) so parsing/formatting is correct.

---

## 15. Estimated budget vs actual `[AGREED]`

- Optional. Estimates and actuals are **visibly and structurally different**. An estimate is not a payment and **never** affects balances, debts, actual totals or settlement.
- Optional inputs: overall trip budget; estimated cost per stop; estimated cost per connection.
- Recording an actual does not overwrite the estimate. An estimate may **prefill** the actual form but creating the actual requires an explicit action.
- Comparison must not double-count an overall budget and item estimates.

`[PROPOSED]` Comparison rule: two separate panels, never summed together — (a) **Budget vs total actual** (if a trip budget exists); (b) **Item estimates vs linked actuals**, computed only over items that have an estimate and the actuals linked to them. General (unlinked) expenses count only toward panel (a).

---

## 16. Trip lifecycle `[AGREED]`

| State | Meaning |
|---|---|
| **Planning** | Build itinerary, tentative times, estimates, optional real advance payments |
| **Ongoing** | In progress: update itinerary, track actuals, compare to estimates |
| **Completed** | Admin closes; final analysis, settlement plan and recap generated |

Actual payments may be recorded before the trip starts. Completed trips are read-only or have controlled reopening. Status changes never alter financial records. `[PROPOSED]` While `completed`, all writes are rejected at the database level except an admin reopening. `planning → ongoing` is a manual admin action (date-driven auto-switch is optional).

---

## 17. Live balances `[PS]`

Per member: **paid**, **consumed (allocated)**, **net** (`paid − consumed ± recorded settlement payments`). Positive net = is owed, negative = owes. Updates immediately as expenses change.

---

## 18. Final analysis and settlement `[PS]`+`[AGREED]`

On close, show: total actual cost; per-person consumption; **category breakdown (charts)**; **day-wise spend trend**; **paid vs consumed** per member; outstanding balances; **simplified settlement transactions** (who pays whom, how much) that reconcile every balance exactly.

**Settlement algorithm (deterministic, documented honestly)**
- Net balances of members with non-zero net form the problem. Minimum transfers = `(# non-zero members) − (max # of disjoint zero-sum subsets)`.
- **Exact minimum** via bitmask DP over non-zero members for groups up to a documented cap (target 16–18). Inside each zero-sum subset settle with a greedy creditor/debtor pairing (`size − 1` transfers).
- **Fallback** above the cap: deterministic greedy (largest creditor ↔ largest debtor). The UI and README label it *"simplified"*, **not** "minimum", whenever the fallback runs.
- Ties broken by member order (`joined_at`, `id`) so output is reproducible. Circular debts (A→B→C→A) cancel automatically because only net balances are used.

**Travel recap** (reuses itinerary data, no separate system): days travelled; stops visited vs planned (clearly distinguished); transport modes used; completed activities; estimated vs actual spend; highlights where available.
**Mark-as-paid** for settlement transfers: optional, only after mandatory work (P2).

---

## 19. Visual identity — V1 `[AGREED]`

**Journal-inspired collaborative workspace: ~70% usable modern app, ~30% travel-journal personality.** Not a generic SaaS dashboard; not a scrapbook.

- Warm off-white paper background, subtle dotted canvas grid.
- Travel-diary chapter-style section headings; postcard-inspired location groups; node cards like neatly pinned travel notes; ticket/stamp micro-elements; distinctive transport connectors; elegant journal-style heading accents; clean readable sans-serif body.
- Suggested tokens (adjust for accessibility): paper `#F7F3E9`, forest green `#3E6255`, terracotta `#B96F50`, mustard `#D4AD68`, charcoal `#303C3A`.
- Paper feel via subtle CSS detail, not heavy image textures.
- **Avoid:** purple gradients, glassmorphism, rounded-card-everywhere, random doodles, heavy vintage collage, stickers/torn edges, gratuitous animation, visual noise, generic AI-looking layouts.
- V1 must already look polished and submission-worthy: consistent colours/typography/spacing `[PS]`, mobile-first responsive `[PS]`, meaningful loading/empty/error states `[PS]`.
- Contrast check required: text on paper ≥ 4.5:1; mustard is decorative/large-text only unless darkened.

---

## 20. V1 / V2 `[AGREED]`

V1 = complete, stable, deployed, all mandatory functionality, journal styling. **V2 only after V1 is implemented, tested, committed, tagged and backed up** — richer artwork, hand-drawn illustration, detailed transport graphics, paper textures, sophisticated animation, refined postcards. No V2 artistic complexity while V1 is unfinished. V1 is preserved by Git commit + stable tag + separate redesign branch.

---

## 21. Gaps, contradictions and proposed resolutions

Nothing below overrides an agreed decision; each closes an ambiguity. Items marked **(confirm)** need the owner's OK; the rest are low-risk defaults the agent will adopt unless told otherwise.

| # | Gap / tension | Proposed resolution |
|---|---|---|
| G1 | Day boundaries depend on timezone; viewers may be in different zones. | `trips.timezone` (IANA, default creator's browser, editable). All day bucketing/charts use it. Multi-timezone trips out of scope; document. |
| G2 **(resolved Phase 7)** | PS says charge by expense *date*; real advance bookings are paid long before consumption (hotel for Day 3 booked a week earlier). | Default eligibility reference time = expense `occurred_at` (matches PS wording and likely hidden tests). Advance bookings use explicit participant selection, which the PS allows. UI shows "included / excluded (joined later)" and an admin one-tap override. **Implemented:** regular = `occurred_at`; an *advance / fixed* expense is judged at its "used on" moment (`service_at`), or — without one — by overlap with the trip's planned dates; anything else needs an admin override (recorded). |
| G3 | Where does an inserted stop belong when it lands on a group or section boundary? | New stop inherits `section` from the preceding stop; goes **inside** a group if inserted between two stops of that group; otherwise ungrouped (user can group it). Explicit "move to section/group" controls. Section order must stay monotonic (departure ≤ exploration ≤ return). |
| G4 | Free dragging vs day bands tied to x-position. | Offset-from-auto-slot storage (§4). Day bands derive from the auto layout; nodes also carry a day chip so a dragged node is still self-describing. |
| G5 | Inserting between A→B when that connection holds mode, booking info or expenses. | Dialog lists what it holds. Booking info/mode go to the half the user picks (default: first half `A→X`); the other half starts *unspecified*. **Expenses are never deleted** — they stay attached to the chosen half or become general trip expenses. |
| G6 | Deleting a stop merges `A→X` and `X→B`. | Auto-create a fresh unspecified `A→B`. Expenses/booking on `X` or its connections: choose *keep as general (with a snapshot label of the old stop)* or *reassign*. Stops are soft-deleted. **Implemented (Phase 7):** expenses stay linked to the deleted stop/leg and show its snapshot label "(removed stop)"; reassigning = editing the expense's "Belongs to". No forced choice at delete time (the dialog says the expenses are kept). |
| G7 | Reordering a stop changes which pairs are adjacent. | Connections are repaired inside the `move_stop` RPC; connections holding data trigger the same disposition choice; empty ones are auto-removed/created. |
| G8 | "No data loss on simultaneous edits." | Fractional-index ordering; structural ops via RPC; field-level patches (never whole objects); expenses and trip settings use an optimistic `version` check with a clear conflict message; node positions are last-write-wins (harmless). |
| G9 | Supabase Realtime DELETE events can't be filtered/RLS-checked. | **Soft delete** (`deleted_at`) everywhere users can delete; realtime then sees UPDATEs. |
| G10 | Collapse state shared or personal? | Personal/local (§4). |
| G11 | `joined_at` vs physical participation. | §13 model. |
| G12 | Who owns "my" expense? | Creator **or** payer; admin all (§12). |
| G13 | What is blocked when completed? | Everything except admin reopen, enforced in DB (§16). |
| G14 | Budget vs estimates double-counting. | Two separate panels (§15). |
| G15 | Currency minor units differ. | Exponent table; single currency per trip (§14). |
| G16 | "Exact minimum" is NP-hard in general. | Exact DP up to cap, labelled fallback beyond (§18). Both property-tested. |
| G17 **(confirm)** | Evaluators must reach the main flow quickly; email confirmation on Supabase free tier is rate-limited. | Email+password with confirmation **off**. Optional: Google OAuth later. **P1:** "Explore demo" button → Supabase anonymous sign-in + `clone_demo_trip()` RPC giving each evaluator a private pre-filled copy (and a second tab can join by code to see collaboration). Needs owner to enable anonymous sign-ins. **As built (Phase 10):** no anonymous sign-in; a signed-in user calls `create_demo_trip()` for a private copy (PROGRESS decisions log). |
| G18 | Join-link UX when logged out. | `/join/<CODE>` → login/signup → resume join. Code: 8 unambiguous chars. |
| G19 | Receipts. | Private Storage bucket, path `trip_id/expense_id/…`, storage RLS via membership, signed URLs, images/PDF ≤ 5 MB. **P2.** |
| G20 | Estimates stored where? | `est_cost_minor` columns on stops/legs; actuals only in `expenses`. Estimates never join the money tables. |
| G21 | Mobile canvas is awkward. | Timeline is the primary mobile planner; canvas on mobile = pan/zoom/read + tap-to-open sheet; global quick-add FAB. |
| G22 | Tentative times. | Nullable timestamps + `time_tentative` flag; tentative shown with "~". |
| G23 | Return destination at creation. | Defaults to origin, editable later (§3). |

---

## 22. Technology evaluation

**Verdict: the proposed stack is sound. Keep it, with the mitigations below.**

| Piece | Verdict | Notes / risk |
|---|---|---|
| React + TypeScript + Vite | ✔ | Fast, well-known. SPA needs `vercel.json` rewrites so `/join/CODE` deep links work. |
| React Flow (`@xyflow/react`) | ✔ | Pan/zoom/fit, custom nodes, custom edges, touch pinch built in. **Do not use its parent/child sub-flow for collapse** — derive visible nodes ourselves. Keep node count modest; write drag-end once (not per mousemove). Mobile is usable for viewing only (G21). |
| Tailwind + custom CSS | ✔ | Tokens as CSS variables; journal details in plain CSS. |
| Supabase Postgres + Auth + Realtime + Storage | ✔ (best fit) | Relational money + transactional RPCs + RLS enforcement is exactly what the PS rule "enforced by backend" needs; Firebase/Firestore would make allocation integrity and settlement queries harder. See risks R4–R6. |
| Recharts | ✘ (Phase 8 deviation) | Not used: the three report charts are hand-made SVG/CSS with equivalent tables — no dependency, integer geometry. |
| Lucide + custom SVG | ✔ | |
| Vercel | ✔ | Free; env vars in dashboard. |
| Maps / LLM | ✘ in V1 | Optional; skip. If ever added, must degrade gracefully. |

**Additional small libraries (declare in README):** `react-router`, `@tanstack/react-query` (cache + realtime patching), `zod` (input validation), `date-fns` (+ `date-fns-tz` or `Intl` for timezone day bucketing), `fractional-indexing`, `vitest` (+ `fast-check` for property tests). `zustand` only if UI/canvas state outgrows React state. No other dependencies without need.

### Risk register

| ID | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | **Time.** Phase 0 finished at ~19:30 IST on 7 Dec; deadline 18:00 IST on 8 Dec ≈ **22 h wall-clock**. The 12-phase vision is large for one person. | High / critical | Deploy on day one; always-deployable `main`; P0→P1→P2 tiers (§23); pure-logic finance core built early and in parallel; Timeline-first route editing guarantees PS 4.2 even if the canvas slips; hard feature freeze at 14:00 IST on 8 Dec; submit by ~16:30 IST (1.5 h buffer). |
| R2 | **Toolchain missing on this machine**: no Node, npm, git, Python. `winget` exists. | Certain / blocks Phase 1 | Install Node LTS + Git via winget (needs owner OK); set git identity from the **existing local git credentials**. |
| R3 | Canvas complexity eats the time needed for the PS-scored core (expenses, settlement). | High / high | Roadmap deviation proposals (§23.1); canvas built as a *view* over data already editable in the Timeline. |
| R4 | **RLS correctness / recursion** and cross-tenant leaks. | Medium / critical | `SECURITY DEFINER` helper functions (`is_trip_member`, `is_trip_admin`); direct table writes limited to simple fields; every structural/financial write via RPC; SQL test script that proves user B cannot read/write user A's trip. |
| R5 | **Supabase free-tier behaviours:** projects pause after ~1 week of inactivity; built-in email has a very low send limit; signup rate limits; realtime connection caps. | Medium / high | Disable email confirmation; keep-alive ping (scheduled GitHub Action or uptime pinger) until evaluation ends; choose Mumbai region; verify limits in the dashboard. |
| R6 | Realtime semantics (DELETE not filterable/RLS-checked; reconnect gaps). | Medium / medium | Soft delete (G9); refetch-on-reconnect; one channel per trip with `trip_id=eq.X` filter on every table (denormalise `trip_id`). |
| R7 | **Money bugs** are invisible to the UI and hit hidden tests. | Medium / critical | Pure `domain/` TS with property tests; DB constraint that allocations sum to the total; no float math anywhere. |
| R8 | Evaluator can't reach the main flow (auth friction, empty app). | Medium / high | Demo trip seed + "Explore demo" (G17); README shows exact click path. |
| R9 | Structural race conditions (two people insert/reorder at once). | Medium / high | G8 design; two-browser test in Phase 6/10. |
| R10 | Scope creep into V2 art while V1 incomplete. | Medium / medium | Hard V1/V2 gate (§20). |
| R11 | Secrets exposure. | Low / high | `.env` git-ignored from the first commit; only the Supabase **anon** key is ever used client-side (public by design, protected by RLS); **service-role key never enters the repo or the client**; `.env.example` lists names only. |

---

## 23. Priorities — mandatory vs optional

| Tier | Meaning | Contents |
|---|---|---|
| **P0** | `[PS]` mandatory — score-critical | Auth + persistence; create trip; join by link/code; join timestamp; leave/inactive; Admin/Member with backend enforcement; shared data (refresh-level at minimum); multi-stop route with insert/edit/remove/reorder and per-leg mode (all 6 PS modes); stop times/duration/notes; expenses with all fields; equal + exact split; late-joiner/early-leaver rule + admin override; fixed/advance expenses; exact rounding; live balances; close trip → total/per-person, category chart, day trend, paid-vs-consumed, minimised settlement; responsive UI with loading/empty/error states; quick expense entry; public deployment; GitHub + README + `.env.example`; passing finance unit tests; the 9 PS edge cases |
| **P1** | `[AGREED]` vision — the USP, expected in V1 | Horizontal section canvas; pan/zoom/fit/section nav; location groups expand/collapse; node categories; mode-specific connectors; plus-button insert; right-side details panel; hybrid positioning + Auto Arrange; dynamic day partitions + overnight/multi-day + warnings; Timeline view; realtime sync; estimates/budget vs actual; contextual (node/leg) expenses; deletion dispositions; trip lifecycle; travel recap; journal styling; demo seed + "Explore demo" |
| **P2** | Optional, only after P0+P1 are stable | Receipts/attachments; mark-as-paid; activity status UI; presence cursors; duplicate stop; metro polish; animated connectors; Google OAuth; keep-alive automation polish |
| **P3** | V2 | Illustration, textures, rich animation, postcard refinements; maps; LLM suggestions (suggestions only, never money) |

### 23.1 Roadmap deviations proposed for approval `[PROPOSED]`

The owner asked to be told *before* significant roadmap changes. Reasons are given; none changes the product, only the order.

1. **Finance core (new "7a") starts right after toolchain setup, in parallel with Phase 1–3.** It is pure TypeScript with tests and zero UI/DB dependency; doing it first de-risks the highest-scoring, most hidden-test-prone part.
2. **Phase 3 splits into 3a (data layer + Timeline route editor + structural RPCs) then 3b (canvas shell).** The Timeline guarantees PS 4.2 coverage on its own and is the test bed for the structural RPCs the canvas will reuse.
3. **The realtime subscription layer moves from Phase 6 into Phase 3a**, so every later feature is live-synced by default instead of retrofitted.
4. **Deploy to Vercel in Phase 1** (blank app + auth), then redeploy at the end of every phase.
5. **Demo seed grows incrementally from Phase 7** instead of being a Phase-10 scramble.

---

## 24. Development roadmap, dependencies, acceptance criteria

Global **Definition of Done for every phase:** builds with no TS errors; domain unit tests pass; manually verified in the browser (desktop + 390 px mobile) with evidence recorded in `PROGRESS.md`; no secrets committed; deployed `main` still works; `PROGRESS.md` updated; known bugs listed honestly.

**Phase 0 — Context & architecture** *(this deliverable)* · Done when: three docs exist, risks and open questions listed, owner confirms G2/G17 and toolchain installs.

**Phase 1 — Scaffold, database foundation, auth, first deploy** · Depends: Node + Git installed; Supabase project; GitHub repo; Vercel project.
*(Status 2026-12-07: code complete and verified locally; hosted-Supabase verification and Vercel deploy pending — see PROGRESS.md. Confirmed architecture decision: the trusted RPC surface for trips/join/roles/participation/status was implemented in SQL in Phase 1 (no UI), and trips/memberships are write-protected from clients; Phase 2 builds UI on top. **Update (Phase 2, 2026-12-07):** hosted verification of Phase 1 is done; Phase 2 did NOT add skeleton stops to `create_trip` — see the Phase 2 note below.)*
- Vite+React+TS, Tailwind, tokens, router, Supabase client, `.env.example`, `vercel.json`.
- Migration `0001`: `profiles`, `trips`, `trip_members`, RLS helper functions, base policies.
- Sign up / sign in / sign out, protected routes, session restore, error/loading states.
- **Accept:** works on the **deployed** URL; user B cannot read user A's trip (SQL test + browser); no secrets in git.

**Phase 7a — Finance core (parallel)** · Depends: Vitest only.
- `domain/money`, `split` (equal/exact), `eligibility`, `balances`, `settlement` (exact DP + greedy fallback), `days`.
- **Accept:** unit + property tests green: allocations always sum to total; settlement reconciles all balances to 0; DP result equals brute-force minimum for n ≤ 8; circular debt A→B→C→A → zero transfers; ₹100/3 → 33.34 + 33.33 + 33.33; payer-in-split owes nothing to self.

**Phase 2 — Trip creation, join, workspace shell** · Depends: 1.
- `create_trip` RPC (skeleton stops + admin membership + join code), `preview_trip`/`join_trip` RPCs, `/join/:code`, Members list, workspace shell with five view stubs, standard loading/empty/error components.
- *Confirmed deviation (owner's Phase 2 brief, 2026-12-07):* `create_trip` creates **no stops**. The three canvas sections (Departure / Exploration / Return) are derived in the UI from `origin_label`, `destination_label` and `return_label` (NULL = return to origin) so no temporary route model can conflict with the Phase 3a schema (`stops` + `legs`, single ordered itinerary). Phase 3a's migration decides whether/how the first stops are seeded. `create_trip` gained an optional `p_return_label`.
- **Accept:** A creates a trip; B joins by link and by code; both see the same trip after refresh; B is Member; join time recorded; skeleton shows 3 sections.

**Phase 3a — Route data layer + Timeline + structural RPCs + realtime** · Depends: 2.
- `stops`, `legs` (+ soft delete, fractional `order_key`); RPCs `insert_stop`, `delete_stop`, `move_stop`, `set_stop_group`; Timeline add/insert/edit/reorder/delete; per-leg mode picker (7 modes); trip-wide realtime channel with reconnect refetch.
- **Accept:** insert Delhi between Patna and Manali → two independent legs; reorder works; change a leg's mode in browser A and see it in browser B within seconds; simultaneous inserts in two browsers yield a valid order with no duplicates/loss.

**Phase 3b — Canvas shell** · Depends: 3a.
- React Flow canvas: three horizontal sections, pan/zoom/fit, jump-to-section, auto layout, node drag with offset persistence + sync, Auto Arrange.
- **Accept:** drag changes position only (order/time/expense eligibility unchanged — verified); positions sync; Auto Arrange resets; works on touch pan/zoom.
- *Confirmed deviation (owner's Phase 3 brief, 2026-12-07):* **3a and 3b were delivered together as "Phase 3 — Core Interactive Travel Canvas".** Architecture as built (migration `0003_route_itinerary.sql`, details in `docs/DATABASE.md`): `trip_routes` (revision counter, row-locked by every structural RPC; stale `expected_revision` → `route_conflict`), `stops` (fractional `order_key`, section, anchors origin/destination/return, soft delete, per-row `version`), `legs` (one live outgoing and one live incoming leg per stop → a simple path; mode enum incl. `unspecified`), `stop_layout` (offset from the auto-layout slot; visual only, no revision bump). Structural writes are RPCs (`ensure_route`, `insert_stop`, `delete_stop`, `move_stop`, `set_stop_section`, `set_stop_positions`, `reset_layout`); field edits are version-guarded column `UPDATE`s. Nothing is optimistic: the client calls, then reloads one `get_route` snapshot; realtime (4 tables, debounced) re-pulls the same snapshot. *Differences from the earlier sketch:* no `group_id`/group table yet (Phase 4 adds both together, `location_group` is only a category for now); anchor stop names are two-way synced with the trip's origin/destination/return labels; `create_trip` still creates no stops — the itinerary is created idempotently by `ensure_route` on first open.

**Phase 4 — Groups, node types, transport connectors** · Depends: 3b.
- Group CRUD with contiguity enforcement, expand/collapse (local), collapsed summary card; node category visuals; SVG connectors per mode; plus-button insert with the G5 disposition dialog; delete with G6 dialog.
- **Accept:** Delhi group collapses/expands with correct summary; every mode renders distinctly; unspecified shows neutral prompt; inserting/deleting on a leg that holds an expense never loses it.

**Phase 5 — Details panel, timing, day partitions** · Depends: 4.
- Right-side panel/bottom sheet with all stop and leg fields; derived duration; dynamic day bands in trip timezone; overnight and multi-day handling; tentative flag; conflict warnings (non-blocking).
- **Accept:** a night train crossing midnight spans two bands; a 3-night hotel spans three; missing times never block; conflicting times warn.

**Phase 6 — Collaboration, roles, participation** · Depends: 3a, 2.
- Full RLS/RPC role enforcement, participation editor (admin), self-leave, per-stop/leg participant selection, member status in UI, presence optional (P2).
- **Accept:** Member cannot change settings/roles/others' participation even by calling the API directly (tested); last admin protected; leaving sets `participates_until`.
- **Delivered 2026-12-08** (see PROGRESS §4d/§7d): as above except **self-leave was dropped** (owner brief: admin-only travel dates); added Start Trip, field-level conflict merging, sync-status indicator. Presence not built.

**Phase 7 — Expense engine & estimates** · Depends: 6, 7a.
- `expenses` + `expense_allocations` + RPCs `create_expense`/`update_expense` (version check) / `delete_expense`; quick-add (FAB), ledger with filters; contextual add from node/leg; fixed/advance costs; on-behalf-of payer; eligibility suggestions with explicit/admin override; estimates + trip budget; "record actual from estimate"; DB check that allocations sum to total.
- **Accept:** all PS §4.3 behaviours; estimates change no balance; expense on a deleted stop survives; historical allocations unchanged after join/leave.
- **Delivered 2026-12-08** (see PROGRESS §4e/§7e; migrations 0008 + fix 0009): as above, with 7a's pure finance core built in the same phase. Quick-add is a header button on every view (not a floating button, so it never covers the canvas). Edit/delete = recorder or admin. Receipts (P2) not built.

**Phase 8 — Balances, close, analysis, settlement, recap** · Depends: 7.
- Live balances; close/reopen (DB-enforced read-only); Analysis page with total, per-person, category chart, day trend, paid-vs-consumed, estimated-vs-actual, settlement, recap.
- **Accept:** the PS sample scenario (Aman/Riya/Karan/Neha) produces correct balances and a reconciling minimal settlement; balances = 0 after applying transfers; labelled "simplified" only when the fallback ran.
- **Delivered 2026-12-08** (see PROGRESS §4f/§7f; migration 0010): as above. Exact settlement cap = 16 non-zero balances. Closing is confirmed against a ledger fingerprint and race-safe (FOR SHARE guard on expense writes vs FOR UPDATE in `close_trip`). Charts are hand-made SVG/CSS with tables instead of Recharts (recorded deviation). Mark-as-paid (P2) and a settlement diagram not built.

**Phase 9 — Responsive & journal styling polish** · Depends: 5, 8.
- Design-system pass, mobile layouts, accessibility (contrast, focus, 44 px targets), empty/error/loading audit.
- **Accept:** 390 px and 1280 px walkthroughs of every view without layout breakage; contrast checked.
- **Delivered 2026-12-08** (see PROGRESS §4g/§7g): audit fixes (Analysis phone overflow, 44 px toggle/select, no Invite on completed trips), landing page CTAs and feature cards, 8 screens × 320/375/390/768 px with no page overflow. Not done: real-device and screen-reader passes.

**Phase 10 — Edge-case testing, demo, deployment, README, submission** · Depends: 8, 9.
- Run the full test matrix below on the **deployed** site; seed demo trip + "Explore demo"; keep-alive; README with screenshots and logic explanations; optional demo video.
- **Accept:** every row below passes live; README satisfies PS §8; submission made **before 18:00 IST 8 Dec**.
- **Delivered 2026-12-08** (see PROGRESS §7g; migration 0011): all 20 matrix rows pass against the hosted project (27/27 API checks + browser network-failure check). *Deviation:* instead of anonymous sign-in + `clone_demo_trip`, a signed-in user gets a private **"Manali Diaries (demo)"** from `create_demo_trip()` (dormant companion accounts nobody can sign in as). Keep-alive not built. Submission itself is the owner's step.

**Phase 11 — Stable V1 backup** · Tag `v1.0.0`, branch `v2-redesign`, confirm clean push. *(Stable commit recorded in PROGRESS §9; tag and branch wait for the owner.)*
**Phase 12 — Optional V2 visual redesign** · Only after Phase 11; never at the expense of correctness.

### Edge-case test matrix (all must be exercised; PS-listed ones marked ◆)

| # | Scenario | Expected |
|---|---|---|
| 1 ◆ | Member joins midway | Excluded from earlier expenses by default |
| 2 ◆ | Member leaves early | Excluded from later expenses |
| 3 ◆ | Expense among selected members only | Only they are affected |
| 4 ◆ | Payer is also a participant | Own share not owed to self |
| 5 ◆ | Equal split with remainder | Sums exactly, deterministic order |
| 6 | Exact allocations ≠ total | Rejected with clear difference |
| 7 ◆ | Circular debts | Simplified; reconciles |
| 8 ◆ | Simultaneous edits | No corruption or silent loss |
| 9 ◆ | Stop inserted between two stops | Order correct for everyone |
| 10 ◆ | Mode changed on a leg | Saved and shown to everyone |
| 11 | Prepaid package | One expense, no duplicate hotel/transport charges |
| 12 | Estimates | Never affect actual balances |
| 13 | Delete stop/leg with expenses | Expenses retained/reassigned |
| 14 | Join/leave after expenses exist | Old allocations unchanged |
| 15 | Overnight travel; multi-day stay | Correct day bands |
| 16 | Unauthorised access / restricted action | Denied by backend |
| 17 | Admin override of eligibility | Included member charged exactly as specified |
| 18 | Close then edit | Rejected until admin reopens |
| 19 | Expired/rotated join code | Join refused, friendly message |
| 20 | Supabase/network failure | Clear error + retry; core UI doesn't crash |

---

## 25. Architecture `[PROPOSED]`

```
Browser (React SPA, Vercel)
  ├─ features/*  UI + hooks (auth, trips, members, route, canvas, timeline, expenses, analysis)
  ├─ domain/*    PURE TypeScript: money, split, eligibility, balances, settlement, days, ordering (+ tests)
  ├─ lib/*       supabase client, realtime, formatting
  └─ TanStack Query cache  ← patched by Realtime events, refetch on reconnect
        │ supabase-js (anon key only)
Supabase
  ├─ Auth (email+password; anonymous for demo)
  ├─ Postgres: tables + RLS + SECURITY DEFINER helpers + RPCs (structural & financial writes)
  ├─ Realtime (Postgres Changes, per-trip filtered channel)
  └─ Storage (private receipts bucket, P2)
```

Principles: UI never contains money logic; `domain/` imports neither React nor Supabase. Simple field edits = direct table `UPDATE` of changed columns under RLS. Anything structural or financial = RPC (single transaction, validates role, trip status, invariants). The server **re-validates** allocation sums, role, trip status and membership; eligibility *suggestions* are computed client-side, stored allocations are the truth.

**Repo layout (target)**
```
PROJECT_PLAN.md  AGENTS.md  PROGRESS.md  README.md  .env.example  vercel.json
supabase/migrations/0001_*.sql …   supabase/tests/*.sql   supabase/seed/demo_trip.sql
src/app  src/features/<feature>  src/domain  src/lib  src/ui  src/styles
```

### 25.1 Preliminary entity model (all money = `bigint` minor units; every table carries `trip_id`)

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `id` (= `auth.users.id`), `display_name`, `color` | Created on signup |
| `trips` | `id`, `name`, `origin_label`, `destination_label`, `return_label`, `start_date`, `end_date`, `timezone`, `currency_code`, `status` (`planning/ongoing/completed`), `budget_minor?`, `join_code`, `join_enabled`, `created_by`, `closed_at`, `version` | |
| `trip_members` | `id`, `trip_id`, `user_id`, `role` (`admin/member`), `status` (`active/left`), `joined_at`, `participates_from`, `participates_until?` | unique(`trip_id`,`user_id`); never hard-deleted once referenced |
| `location_groups` | `id`, `trip_id`, `name`, `notes`, `deleted_at` | Label only; membership via `stops.group_id` |
| `stops` | `id`, `trip_id`, `group_id?`, `section`, `node_type`, `subtype`, `name`, `order_key`, `arrival_at?`, `departure_at?`, `time_tentative`, `notes`, `est_cost_minor?`, `status`, `participant_ids uuid[]?` (null = everyone), `linked_stop_id?`, `pos_dx`, `pos_dy`, `deleted_at`, `version` | `order_key` = fractional index |
| `legs` | `id`, `trip_id`, `from_stop_id`, `to_stop_id`, `mode`, `departure_at?`, `arrival_at?`, `time_tentative`, `booking_info`, `notes`, `est_cost_minor?`, `participant_ids uuid[]?`, `deleted_at` | unique live (`from`,`to`); maintained by RPCs |
| `expenses` | `id`, `trip_id`, `title`, `amount_minor` (> 0), `category`, `occurred_at`, `paid_by` (member), `created_by` (member), `split_method`, `notes`, `stop_id?`, `leg_id?`, `link_label_snapshot?`, `receipt_path?`, `deleted_at`, `version` | At most one of `stop_id`/`leg_id`; **actuals only** |
| `expense_allocations` | `expense_id`, `member_id`, `amount_minor` (≥ 0) | PK(`expense_id`,`member_id`); sum must equal parent amount (validated in RPC + constraint trigger) |
| `settlement_payments` (P2) | `id`, `trip_id`, `from_member`, `to_member`, `amount_minor`, `paid_at` | Mark-as-paid |
| `join_codes` (optional split-out) | `code`, `trip_id`, `active` | Only if rotation history is wanted |

**Derived, never stored:** balances, per-person totals, category/day aggregates, settlement plan, day bands, recap.

**RPCs (security-definer, membership/role/status checked):** `create_trip`, `preview_trip(code)`, `join_trip(code)`, `rotate_join_code`, `insert_stop`, `move_stop`, `delete_stop`, `set_stop_group`, `set_participation`, `create_expense`, `update_expense`, `delete_expense`, `close_trip`, `reopen_trip`, `create_demo_trip` (G17, as built).

**Authorisation:** non-members can read nothing (no `SELECT` policy path except via RPC previews); join happens only through `join_trip`.

---

## 26. Open questions

**Blocking (need an answer before or during Phase 1)**
1. **Install Node.js LTS and Git via `winget`?** Neither exists on this machine; nothing can be built or committed without them.
2. **Accounts:** will the owner create the Supabase project (Mumbai region), a GitHub repository, and a Vercel project, and share the *anon* key + project URL via `.env` (never the service-role key)? Account creation is the owner's step.
3. **Git identity:** after Git is installed, confirm it should use the credentials already stored on this machine (e.g. Git Credential Manager) and which GitHub repo/URL to push to.

**Non-blocking (defaults will be used if unanswered)**
4. G2: confirm expense `occurred_at` as the eligibility reference time.
5. G17: OK to enable Supabase anonymous sign-ins for the "Explore demo" button?
6. The evaluation end date (hosting must stay live) isn't printed in the PDF — is it known?
7. Time plan: accept the hard feature freeze (14:00 IST 8 Dec) and the §23.1 roadmap order?

---

## 27. Final deliverables checklist

- [x] Public URL, demo trip reachable without friction (one sign-up, then "Try the demo trip")
- [x] Public GitHub repo, no secrets in history, `.env.example` (visibility: owner to confirm)
- [x] README: overview, feature list, stack + declared libraries, local setup, env vars, late-joiner/early-leaver logic, expense calculation + settlement algorithms (incl. honest "exact up to N / simplified above"), screenshots, extra-feature list (only features that work live)
- [x] All P0 and the edge-case matrix verified live (hosted API + browser; PROGRESS §7g)
- [ ] Optional 2-min demo video
- [ ] Stable `v1.0.0` tag; V2 only on a separate branch
