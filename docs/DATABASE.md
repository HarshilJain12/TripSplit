# Database design (Phases 1–7)

Source of truth: [`supabase/migrations/`](../supabase/migrations). Product context: `PROJECT_PLAN.md` §12–§14, §25.1.

## Entity relationships

```
auth.users (Supabase)
    │ 1 ── 1   (trigger on insert; ON DELETE CASCADE from auth.users)
    ▼
profiles ─────────────────────────────┐
    │ 1                               │ 1
    │ created_by (RESTRICT)           │ user_id (RESTRICT)
    ▼ N                               ▼ N
  trips ──────── 1 ── N ──────▶ trip_members     unique (trip_id, user_id)
    trip_id (RESTRICT)

Later tables attach like this (stops/legs/groups since 0003–0004, expenses since 0008):
  stops / legs / location_groups ─ trip_id ─▶ trips
  expenses ─ trip_id ─▶ trips ; paid_by, recorded_by ─▶ trip_members.id ; stop_id / leg_id ─▶ stops / legs
  expense_allocations ─ expense_id ─▶ expenses ; member_id ─▶ trip_members.id
```

* **Every future table carries `trip_id`** so RLS and realtime filters stay a single equality.
* Money columns are `bigint` minor units (`trips.budget_minor` and `stops/legs.est_cost_minor` are plans; `expenses.amount_minor` / `expense_allocations.amount_minor` are money).
* All primary keys are `uuid` (`gen_random_uuid()`), safe to generate client-side for optimistic concurrent edits.
* **No cascading deletes of history.** Every FK to `profiles`/`trips`/`trip_members` is `ON DELETE RESTRICT`.
  People are marked `status = 'left'`, never deleted, so historical expense allocations keep a valid owner.
  (Consequence: a Supabase user who belongs to any trip cannot be hard-deleted until handled deliberately.)

## Tables

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | One row per auth user (display name). Created by trigger `on_auth_user_created`. | `display_name` 1–60 chars |
| `trips` | A trip and its lifecycle state. | `end_date >= start_date`; `currency_code ~ '^[A-Z]{3}$'`; `status ∈ planning/ongoing/completed`; `(status='completed') = (closed_at is not null)`; unique 8-char `join_code` from an unambiguous 31-char alphabet; `version` bumped on every update |
| `trip_members` | Membership, role, online join time, physical participation window. | unique `(trip_id, user_id)`; `participates_until > participates_from`; `status='left'` requires an end time; `joined_at`, `trip_id`, `user_id` immutable (trigger) |

Membership timestamps (PROJECT_PLAN §13):

| Column | Meaning |
|---|---|
| `joined_at` | When the user joined the **online workspace**. System-recorded, immutable. |
| `participates_from` | Start of **physical** participation (defaults to `joined_at`). |
| `participates_until` | End of physical participation; `NULL` = still travelling. |
| `status` | `active` / `left` (operational flag; `left` members keep read access for settlement). |

All tables have `created_at` / `updated_at` (trigger-maintained).

## Authorisation model

Principle: **clients can read; only trusted functions write anything sensitive.**

| Operation | Mechanism |
|---|---|
| Read own profile / co-members' profiles | RLS `profiles_select` (`id = auth.uid()` or shares a trip) |
| Rename own profile | Column grant `UPDATE (display_name)` + RLS `profiles_update_own` |
| Read a trip / its members | RLS via `is_trip_member(trip_id)` (members incl. `left` ones) |
| Edit trip settings (name, dates, route labels, tz, budget) | RLS `trips_update_admins` (active admin, trip not completed) + column grant (no status, code, currency, version) |
| Create a trip | RPC `create_trip` (creates the trip **and** the creator's admin membership atomically) |
| Preview / join via code | RPC `preview_trip`, `join_trip` (role is always `member`; idempotent) |
| Rotate / disable join code | RPC `rotate_join_code`, `set_join_enabled` (admin only) |
| Change roles / participation / status | RPC `set_member_role`, `set_member_participation`, `set_trip_status` (admin only; last active admin protected) |

* `anon` has **no** table privileges and **no** `EXECUTE` on any function.
* `authenticated` has **no** `INSERT`/`DELETE` on any table and no `UPDATE` on `role`, `status`, `joined_at`, `participates_*`, `join_code`, `currency_code`, `created_by`.
* RLS helper functions (`is_trip_member`, `is_trip_admin`, `shares_trip_with`) are `SECURITY DEFINER` with `search_path = ''`, so policies never recurse into the tables they protect.
* A member cannot reach admin powers by direct `UPDATE`, direct `INSERT`, or RPC. All three paths are tested.
* Unknown member id and non-admin caller get the **same** error (`not_trip_admin`): no probing.
* Completed trips are frozen: admin RPCs and the settings policy reject writes until an admin reopens (`set_trip_status … 'ongoing'`).
* The join link/code reveals only name, route, dates, status and an active-member count (`preview_trip`) — and only to signed-in users who hold a valid, enabled code. It grants **no** read access until `join_trip` succeeds.
* The migration revokes privileges explicitly, so it stays safe whether or not the Supabase project has "Grant API access to new tables automatically" enabled (the test harness simulates the permissive setting).

### RPC error codes (exception messages)

`not_authenticated`, `not_trip_admin`, `trip_completed`, `invalid_join_code`, `last_admin`, `status_unchanged`, `invalid_status_transition`, `invalid_dates`, `unsupported_currency` (the last two from `create_trip`, added in 0002). Constraint violations surface as `trips_dates_ordered`, `trips_currency_supported`, or a generic check-constraint error; the client maps all of these in `src/features/trips/messages.ts`.

## Migration 0002 (Phase 2): trip creation and invitations

* `is_supported_currency(text)` (immutable) + `trips_currency_supported` check: INR, USD, EUR, GBP, AED, SGD, THB, JPY, AUD, CAD, CHF, NPR, LKR, MYR, IDR, BDT, CNY, KRW. Mirrored in `src/features/trips/currencies.ts`; the database is the authority.
* `create_trip(p_name, p_origin, p_destination, p_start_date, p_end_date, p_currency='INR', p_timezone='Asia/Kolkata', p_return_label=null)` — the new argument is last and defaulted, so Phase 1 call shapes still work. A blank/NULL return label means "return to the starting location" (stored as `NULL`). Dates and currency are validated with explicit codes before any insert; the trip row and the creator's admin membership are one transaction, so a failure leaves nothing behind.
* `preview_trip(code)` additionally returns `host_name` (the creator's display name). Still returns no row for an unknown, replaced or disabled code, and never returns the join code, other members, or any other private data.
* **Invitations** are the existing static join code (rotatable, disable-able by admins). They do not expire and there is no per-invite revocation: replacing or disabling the code is the revocation. The invite URL is `<app origin>/join/<CODE>`, built client-side from `window.location.origin`.
* **Trip settings** need no RPC: admins `UPDATE` only changed columns (`name`, `origin_label`, `destination_label`, `return_label`, `start_date`, `end_date`) guarded by `.eq('version', loadedVersion)` for lost-update detection; RLS rejects everyone else. **Currency is not client-editable.** A later phase adds a currency RPC that refuses once any expense exists.

## Migration 0003 (Phase 3): route itinerary, legs and canvas layout

**Tables** (all carry `trip_id`; RLS enabled; members of the trip can `SELECT`; clients cannot `INSERT`/`DELETE`):

| Table | Purpose | Key points |
|---|---|---|
| `trip_routes` | one row per trip | `revision bigint`. Every structural RPC locks this row (`FOR UPDATE`) and requires `p_expected_revision = revision`, then bumps it. Optimistic concurrency without a whole-document write. |
| `stops` | the itinerary | `name`, `node_type` (`location_group`, `transit`, `accommodation`, `activity`), `subtype`, `section` (`departure`/`exploration`/`return`), `anchor` (`origin`/`destination`/`return`, unique among live rows), `order_key text COLLATE "C"` (fractional index, base-62, via `route_key_between(a,b)`), `arrival_at`, `departure_at`, `notes`, `status`, `version`, `deleted_at`. Partial unique index on live `(trip_id, order_key)`. |
| `legs` | connection between two consecutive stops | `from_stop_id`, `to_stop_id` (composite FKs `(trip_id, id)` so a leg can never cross trips), `mode` (`unspecified`, `car`, `bus`, `train`, `flight`, `bike`, `walk`, `metro`), `departure_at`, `arrival_at`, `notes`, `version`, `deleted_at`. Partial unique indexes on live `from_stop_id` and live `to_stop_id` ⇒ the live legs always form one simple path. |
| `stop_layout` | visual position | `dx, dy` = offset from the auto-layout slot. Never read for order, time or eligibility. Changing it does **not** bump the revision. |

**Direct client writes** (column-level `UPDATE` grants, allowed for active members of a non-completed trip, via `can_edit_route`): `stops` → `name, node_type, subtype, notes, arrival_at, departure_at, status`; `legs` → `mode, notes, departure_at, arrival_at`. The UI always adds `.eq('version', n)`; no row matched = someone else changed it (conflict). Structural columns (`order_key`, `section`, `anchor`, FKs, `deleted_at`) are not grantable.

**RPCs** (`SECURITY DEFINER`, `search_path = ''`, check `auth.uid()` membership and trip status first; `get_route` is `SECURITY INVOKER` so RLS applies):

* `ensure_route(trip)` — idempotent, lock-based. Creates Origin → Destination → Return with two `unspecified` legs. Safe when several members open a new trip simultaneously (verified: 3 parallel calls → one itinerary).
* `get_route(trip)` → one `jsonb` snapshot `{revision, stops, legs, layout}` (consistent read).
* `insert_stop(trip, expected_revision, name, type, subtype, section, after_stop_id, keep_info_on)` — inserts X between A and B: soft-deletes the old A→B leg, creates fresh A→X and X→B legs; `keep_info_on` (`'first'`/`'second'`/null) says which new leg inherits the old leg's mode/times/notes (explicit, never silent).
* `delete_stop` — soft-deletes the stop and its two legs and creates a fresh `unspecified` A→B leg. Origin/Destination/Return are protected (`anchor_protected`). Expenses are never touched (Phase 7 rule).
* `move_stop(trip, expected_revision, stop, direction)` — swaps with the neighbour (legs are re-pointed, not recreated); the moved stop adopts the neighbour's section; anchors cannot be displaced (`move_blocked`).
* `set_stop_section` — only to a section compatible with its neighbours (order stays monotonic across departure → exploration → return).
* `set_stop_positions(trip, [{stop_id,dx,dy}])` — batch layout save; `reset_layout(trip)` — Auto Arrange (sets offsets to 0 rather than deleting, so realtime sees it). Neither changes the itinerary or revision.
* Every structural RPC calls `route_assert_valid` before returning (single path, anchors present, order keys strictly increasing, sections monotonic); a violation raises `route_corrupt` and rolls back.
* A trigger keeps the three anchor stops' names and `trips.origin_label / destination_label / return_label` in step both ways.

**Error codes added:** `route_conflict`, `route_not_initialized`, `stop_not_found`, `anchor_protected`, `move_blocked`, `invalid_section`, `invalid_position`, `invalid_name`, `invalid_leg_info_target`, `invalid_direction`, `invalid_positions`, `route_corrupt` (plus the existing `not_trip_member`, `trip_completed`). Mapped to human messages in `src/features/trips/messages.ts`; `route_conflict` / `stop_not_found` set `TripServiceError.conflict`.

**Realtime:** `stops`, `legs`, `stop_layout`, `trip_routes` are added to the publication; the client subscribes with a `trip_id=eq.<id>` filter and re-pulls one `get_route` snapshot (250 ms debounce, plus refetch on tab focus).

**Why `trip_routes` and not a column on `trips`:** bumping a revision on every insert would bump `trips.version` and spuriously conflict Settings edits.

**Tests:** `tests/db/route.test.ts` (33 tests) and checks 31–47 of `supabase/tests/verify_security.sql`.

## Migration 0004 (Phase 4): location groups

A **location group** (e.g. "Delhi") is an organisational container over a contiguous run of real stops. It is not a stop: it has no legs, no expenses and no order key of its own.

**Tables / columns** (RLS enabled; members `SELECT`; no client `INSERT`/`DELETE`):

| Object | Purpose | Key points |
|---|---|---|
| `location_groups` | the group | `trip_id`, `name` (trimmed, 1–80), `notes` (≤ 2000), `version` (bump trigger), `deleted_at`; unique `(trip_id, id)` as the composite-FK target. Clients may `UPDATE` only `name, notes` (column grant + `can_edit_route` policy); the UI adds `.eq('version', n)`. |
| `stops.group_id` | membership | nullable; composite FK `(trip_id, group_id) → location_groups(trip_id, id)` so a stop can only join a group of its own trip. Not client-writable. |
| `group_layout` | visual position of the container / card | `dx, dy` offset from the group's auto slot. Never read for order. Changing it does not bump the revision. |

**Invariants** — `route_assert_groups(trip)`, called at the end of `route_assert_valid` (so every structural RPC rolls back on a violation):
no live stop in a deleted/unknown group; no live group without live stops (`route_group_cleanup` soft-deletes emptied groups first); all stops of a group share one `section` (`group_mixed_sections`); a group's stops are consecutive in `order_key` order (`group_not_contiguous`).

**RPCs** (`SECURITY DEFINER`, `search_path = ''`, membership + trip status first; structural ones take `p_expected_revision` under the `trip_routes` lock):

* `insert_stop(…, p_group_id default null, p_new_group_name default null)` — the 8-argument version was dropped and recreated with two defaulted arguments (old calls still work). Between two stops of the same group the new stop joins that group automatically; `p_group_id` joins an adjacent group; `p_new_group_name` makes the stop the first stop of a new group. Groups never nest (`group_nesting`); bad ids `invalid_group`; bad names `invalid_group_name`. Returns `{stop_id, revision, group_id}`.
* `create_group(trip, rev, name, first_stop, last_stop default null, notes default null)` — groups a contiguous range of ungrouped stops of one chapter (`already_grouped`).
* `set_stop_group(trip, rev, stop, group | null)` — add an adjacent stop / remove a first-or-last stop; resets that stop's layout offset; removes the group if it becomes empty.
* `ungroup(trip, rev, group)` — soft-deletes the group only; stops, legs and notes stay; offsets of its stops reset.
* `move_group(trip, rev, group, direction)` and `move_stop` share `route_move_block`: an ungrouped stop or a whole group swaps with the whole neighbouring item (stop or group); a grouped stop reorders only inside its group (`move_leaves_group`). Only the moved block is re-keyed; the three boundary legs are re-pointed (never recreated). Anchors stay put.
* `set_group_section(trip, rev, group, section)` — whole group to a compatible chapter (blocked for groups holding an anchor).
* `set_group_position(trip, group, dx, dy)` — visual only, no revision bump. `reset_layout` also zeroes `group_layout`.
* `get_route` adds `groups` and `group_layout` to the snapshot.

**Error codes added:** `group_not_contiguous`, `group_mixed_sections`, `move_leaves_group`, `group_nesting`, `already_grouped`, `invalid_group_name`, `invalid_group`, `group_not_found` (mapped in `src/features/trips/messages.ts`; `group_not_found` counts as a conflict).

**Realtime:** `location_groups` and `group_layout` are added to the publication (same `trip_id` filter).

**Legacy:** the `stop_type` value `location_group` predates the groups table; it is kept as the "Place" category of the three anchors and hidden from new-stop pickers.

**Tests:** `tests/db/groups.test.ts` (20 tests) and checks 48–60 of `supabase/tests/verify_security.sql`.

## Migration 0005 (Phase 5): timing precision and validation

* **New columns** (all `boolean not null default false`): `stops.arrival_time_tbd`, `stops.departure_time_tbd`, `stops.schedule_tentative`, `legs.departure_time_tbd`, `legs.arrival_time_tbd`. A `*_time_tbd` flag means the value is a **calendar date with an unknown time**; the stored instant is local midnight of that date in `trips.timezone` and is never displayed. Check constraints `stops_arrival_tbd_needs_value`, `stops_departure_tbd_needs_value`, `legs_departure_tbd_needs_value`, `legs_arrival_tbd_needs_value`: a flag can only be true when its timestamp is set.
* **`stop_status`** gains `in_progress` (order: planned, in_progress, done, skipped). `done` is labelled "Completed" in the UI.
* **`timing_in_order(trip, earlier, earlier_tbd, later, later_tbd)`** (internal, revoked from clients): null on either side → true; both exact → `later >= earlier`; otherwise compares `(x at time zone trips.timezone)::date`.
* **Triggers** `stops_check_timing` / `stops_check_timing_insert` and `legs_check_timing` / `legs_check_timing_insert` (`security definer`, `search_path = ''`) raise `invalid_stop_times` / `invalid_leg_times` (SQLSTATE 22023) for a stop departing before it arrives or a leg arriving before it departs. The update triggers fire only when a timing column changes, so rows saved before 0005 with a reversed interval remain editable for other fields.
* **Grants**: `update (arrival_time_tbd, departure_time_tbd, schedule_tentative)` on `stops` and `update (departure_time_tbd, arrival_time_tbd)` on `legs` to `authenticated`; the existing UPDATE policies (active member of a non-completed trip) apply; the client always adds `.eq('version', n)`. `get_route` returns the new columns automatically (`to_jsonb` rows).
* Cross-stop conflicts (stop before an earlier stop, overlaps, leg vs neighbouring stops, outside the trip dates) are **warnings computed in `src/domain/timing.ts`**, never enforced here.
* Tests: `tests/db/timing.test.ts`; `supabase/tests/verify_security.sql` checks 61–67.

## Migration 0006 (Phase 6): participation, participants, lifecycle, field-level edits

* **Workspace vs physical participation.** `trip_members.status` (`active`/`left`) and `role` = workspace access. `participates_from` / `participates_until` = physical presence, half-open `[from, until)`, open end allowed. New columns: `join_stop_id`, `leave_stop_id` (composite FKs `(trip_id, …) → stops(trip_id, id)`, so only stops of the same trip; requires the new unique `(trip_id, id)` on `trip_members`), `participation_set_by` (who confirmed; null = still the default), `participation_set_at`. None are client-writable.
* **Default** (`trip_members_default_participation`, BEFORE INSERT): when a row arrives with `participates_from = joined_at` on a **planning** trip, it becomes `start_date` 00:00 in `trips.timezone`; ongoing trips keep the join moment. A one-off UPDATE backfilled untouched defaults of existing planning trips.
* **`trips.started_at`**: set once by `start_trip(trip)` (admin; planning → ongoing; `invalid_status_transition` otherwise) or by `set_trip_status` when a trip first becomes ongoing; reopening keeps it.
* **`set_participation(member, from, until, join_stop, leave_stop, expected_from, expected_until)`** — admin only (`assert_trip_admin`), non-completed trip; `participation_conflict` when the stored window differs from the expected one; `invalid_participation` when `until <= from`; `stop_not_found` for a foreign/deleted stop. Never changes role or status (an admin who leaves early stays admin).
* **Participants on stops and legs**: `participant_mode text` (`all` = everyone whose window covers the item; `selected` = exactly `participant_ids`) and `participant_ids uuid[]` (empty unless `selected`, check constraint). Trigger `check_participant_ids` rejects non-members of the trip and duplicates (`invalid_participants`). **`set_participants(kind, id, mode, add[], remove[])`** (any route editor; row lock; add/remove merged so concurrent ticks both apply; no route-revision bump). Adding someone whose window does not overlap the item's span (`participation_item_span`, same rule as `src/domain/eligibility.ts`) is **admin-only** (`participant_outside_dates`). Undated items have no span, so nothing is outside.
* **Field-level edits**: `update_stop_fields(stop, changes, expected)` / `update_leg_fields(leg, changes, expected)` — `changes` and `expected` are JSON objects; only allowed keys (stops: name, node_type, subtype, notes, arrival/departure_at, *_time_tbd, schedule_tentative, status; legs: mode, notes, departure/arrival_at, *_time_tbd); each key's current value is compared with `expected` (timestamps compared as instants). Any mismatch → `{"status":"conflict","fields":[…]}` and nothing is written; otherwise the keys are applied (timing triggers still run), `version` bumps and `{"status":"saved"}`. Unknown keys → `invalid_fields`. Authorisation = the same "active member of a non-completed trip" rule (`stop_not_found`/`leg_not_found` for outsiders).
* Helpers `participation_item_span`, `fields_conflicting` and the trigger functions are revoked from clients. No new tables; `stops`, `legs`, `trip_members`, `trips` were already in the realtime publication.
* Tests: `tests/db/participation.test.ts`; `verify_security.sql` checks 68–83 (+ CHECK 17 now expects the planning default).

## Migration 0007 (Phase 6 hotfix): one members → profiles relationship

* 0006's `participation_set_by` FK gave PostgREST two `trip_members → profiles` relationships, so the client's `profiles(display_name)` embed failed (`PGRST201`) and trips could not be opened. 0007 drops `trip_members_participation_set_by_fkey` (the column stays, audit only). The client now also uses `profiles!user_id(...)`. Guarded by a DB test and `verify_security.sql` CHECK 84. **Rule:** never add a second FK between two tables that the client embeds without updating every embed.

## Migration 0008 (Phase 7): expenses, allocations, estimates

* **Tables.** `expenses` — `trip_id`, `title` (1–120), `amount_minor bigint` (1…10¹²), `category` (`expense_category`: stay, food, transport, activities, shopping, other), `occurred_at` (when it was paid / happened), `classification` (`regular` | `fixed_advance`), `service_at` (advances only: when the thing is used; `service_date_only_for_advance` otherwise), `paid_by` and `recorded_by` (composite FKs `(trip_id, …) → trip_members(trip_id, id)`), `split_method` (`equal` | `exact`), optional `stop_id` **or** `leg_id` (composite FKs to the same trip's stops/legs; not both) + `context_label` (name snapshot taken at save), `notes`, `override_by` / `override_reason` (admin eligibility override; **no FK** on `override_by`, so PostgREST sees exactly two `expenses → trip_members` relationships), `version`, `deleted_at`. `expense_allocations` — `(expense_id, member_id)` **primary key** (so PostgREST does not treat it as a many-to-many junction), `trip_id`, `amount_minor` ≥ 1; composite FKs to the expense (ON DELETE CASCADE) and to `trip_members`.
* **Invariant at COMMIT:** deferrable-initially-deferred constraint triggers `expenses_balanced` / `expense_allocations_balanced` call `expense_assert_balanced`: at least one allocation and Σ allocations = amount (`allocation_sum_mismatch`). Deferred so an RPC can replace allocations inside one transaction.
* **Access.** RLS select for trip members (incl. `left` ones); **no INSERT/UPDATE/DELETE for clients** — writes only via:
  * `create_expense(p_trip_id, p_title, p_amount_minor, p_category, p_occurred_at, p_paid_by, p_split_method, p_allocations jsonb, p_classification = 'regular', p_service_at, p_stop_id, p_leg_id, p_notes, p_override = false, p_override_reason, p_id)` → `{id, version, duplicate}`. Any active member of a non-completed trip; payer must be a member of the trip. `p_allocations` = `[{member_id}]` (equal — the server computes the shares: `floor(total/n)`, remainder +1 to the first by `(joined_at, id)`) or `[{member_id, amount_minor}]` (exact — each > 0, sum must equal). `p_id` makes retries idempotent (same recorder → `duplicate: true`; anyone else → `expense_exists`).
  * `update_expense(p_expense_id, p_expected_version, …same fields…)` → `{id, version}`; `delete_expense(p_expense_id, p_expected_version)` (soft delete). Recorder or active admin (`not_expense_owner`), stale version → `expense_conflict`, missing → `expense_not_found`. A link to a deleted stop/leg may be kept unchanged; a new link must be live (`context_not_found`).
* **Eligibility** (`expense_member_allowed`, mirrored by `src/domain/expenseEligibility.ts`): regular → `participates_from <= occurred_at < participates_until`; advance with `service_at` → same at `service_at`; advance without → the window overlaps the trip's planned dates `[start_date 00:00, end_date + 1 day 00:00)` in the trip timezone. Others: members get `beneficiary_not_eligible`; admins get `override_required` unless `p_override = true` (then `override_by`/`override_reason` are stored). On edit, beneficiaries already on the expense stay allowed while its reference moment is unchanged. Windows are never modified.
* **Estimates** `stops.est_cost_minor`, `legs.est_cost_minor` (0…10¹², nullable): planning only, never read by any money function; editable through `update_stop_fields` / `update_leg_fields` (key `est_cost_minor`). The trip budget is the existing `trips.budget_minor` (admin settings).
* **Route edits:** deleting a stop/leg never touches expenses; `insert_stop` keeps the original leg row on the half chosen by `p_keep_info_on`, so a journey's expenses follow it.
* Other error codes: `invalid_title`, `invalid_amount`, `invalid_payer`, `no_beneficiaries`, `duplicate_beneficiary`, `invalid_beneficiary`, `invalid_allocation`, `amount_too_small`, `invalid_context`, `trip_completed`, `not_trip_member`. Helpers (`expense_member_allowed`, `expense_build_allocations`, `expense_ineligible`, `expense_context_label`, `expense_check_fields`) are revoked from clients.
* `expenses` is in the `supabase_realtime` publication (allocations are fetched with it; a changed expense always changes its own row's `version`/`updated_at`).
* Note: `expenses.trip_id` and the allocation → expense FK cascade (a trip is never deleted by the app; it removes the ledger only if a trip itself is purged). Member FKs do not cascade (members are never deleted).
* Tests: `tests/db/expenses.test.ts`; `verify_security.sql` checks 85–103.

## Migration 0009 (Phase 7 fix): balance check runs as its owner

* Deferred constraint triggers fire at **COMMIT**, after the RPC's `SECURITY DEFINER` scope has ended, i.e. as the API caller (`authenticated`), which has no `EXECUTE` on the internal helper — so with 0008 alone every expense save failed on the hosted project. 0009 makes `expense_assert_balanced`, `expenses_check_balanced` and `expense_allocations_check_balanced` `SECURITY DEFINER` (still `search_path = ''`, still revoked from clients). `verify_security.sql` rolls back (deferred triggers never fire there) and PGlite did not reproduce the failure, so CHECK 104 and a DB test pin the fix structurally. **Rule:** a deferred trigger that calls a revoked helper or reads RLS-protected tables must run as its owner.

## Migration 0010 (Phase 8): closing and reopening a trip

* **Columns.** `trips.closed_by` (trip_members id of the admin who closed it; **no FK**, the 0007 rule) and `trips.reopened_at`. Neither is client-writable (not in the column grant).
* **`trip_ledger_fingerprint(p_trip_id)` → text** (any active member; `not_trip_member` otherwise): md5 over every expense row's `id:version:deleted_at`, ordered by id. Any add / edit / delete changes it.
* **`close_trip(p_trip_id, p_expected_fingerprint)` → `{status, closed_at}`** (active admin; `not_trip_admin`): `SELECT … FOR UPDATE` on the trip row, then `trip_already_completed` if completed, `ledger_changed` if the fingerprint differs (or is null); else status completed, `closed_at = now()`, `closed_by`, `started_at` filled if it was never started. Allowed from planning or ongoing.
* **`reopen_trip(p_trip_id)` → `{status}`** (active admin): completed → ongoing, clears `closed_at` / `closed_by`, sets `reopened_at`; `trip_not_completed` otherwise.
* **`set_trip_status`** now only moves between planning and ongoing: `use_close_trip` / `use_reopen_trip`.
* **Race guard.** `expense_guard_trip_open()` (SECURITY DEFINER, `search_path = ''`, revoked from clients) runs BEFORE INSERT/UPDATE on `expenses` and BEFORE INSERT/UPDATE/DELETE on `expense_allocations`: `SELECT status … FOR SHARE` on the trip row, `trip_completed` if completed. FOR SHARE conflicts with close_trip's FOR UPDATE, so a close and an expense write are serialised: close first → the write re-reads the row and fails; write first → the close waits, recomputes the fingerprint in a fresh snapshot and fails with `ledger_changed`. (The expense RPCs' own status check is unlocked; the trigger is what makes it race-safe.)
* **Consequence:** a completed trip's expenses cannot be deleted, even by the owner/service role (the cascade to allocations hits the guard). Reopen first (the cleanup SQL in PROGRESS §6 does).
* The completed-trip freeze of route, groups, participation, settings and joins predates 0010 (each RPC/policy checks the status).
* The final report is **derived** from the frozen ledger (no snapshot table).
* Tests: `tests/db/closure.test.ts`; `verify_security.sql` checks 105–114b.

## Migration 0011 (Phase 9): per-user demo trip

* **`create_demo_trip()` → uuid** (any signed-in user; revoked from `anon`). SECURITY DEFINER, `search_path = ''`. Builds "Manali Diaries (demo)" **owned by the caller** through the normal RPCs as the caller (`create_trip`, `ensure_route`, `insert_stop`, `create_expense`), so the same membership, allocation-sum and eligibility rules apply. Plain field edits (times, modes, notes, estimates, stop participants, skipped status) are direct UPDATEs on the new trip's rows; the timing triggers still validate them. The trip is set to ongoing at the end.
* **Companions.** Three dormant accounts `demo-riya@ / demo-karan@ / demo-neha@tripsplit.invalid` are added as members (direct insert with explicit `joined_at` / `participates_from` / `participates_until`, `join_stop_id` / `leave_stop_id`). They are created once by `supabase/seed/demo_companions.sql` with an **empty password** and an unroutable `.invalid` address: nobody can sign in as them, so nobody can read the demo trips they belong to. Missing companions → `demo_unavailable`; the caller being a companion → `demo_unavailable`.
* **Limit:** three demo copies per user (`demo_limit`).
* Dates are relative to the call (start = today − 6 in Asia/Kolkata, end = today + 1).
* `demo_stop(...)` is an internal helper (revoked from `public`, `anon`, `authenticated`).
* No RLS policy or grant on existing tables changed.
* Tests: `tests/db/demo.test.ts` (6); `verify_security.sql` checks 115–118c (118–118c run only once the companions exist).

## Migration strategy

* Forward-only, numbered files: `supabase/migrations/NNNN_description.sql`. Never edit an applied migration; add a new one.
* Apply via **Supabase Dashboard → SQL Editor** (paste the file, Run) or `supabase db push` if the CLI is linked.
* After applying, run `supabase/tests/verify_security.sql` in the SQL editor; it must end with
  `ALL SECURITY CHECKS PASSED`. It rolls back everything it creates.
* The same migrations and the same verification script run locally in `npm test` against an in-process Postgres
  (PGlite) with the Supabase roles/`auth.uid()` emulated (`tests/db/`).
* Phase 2 (0002) did **not** add skeleton stops: the canvas sections are derived in the UI from the trip row. The route schema (`stops`/`legs`/`stop_layout`/`trip_routes`) arrived with migration 0003 (Phase 3); location groups with 0004 (Phase 4).

## Known limitations (documented, accepted for now)

* One participation interval per member (leave-and-rejoin is out of scope for V1).
* `join_trip` has no per-user attempt throttling; codes are 8 chars from 31 symbols (~8.5 × 10¹¹ combinations) and rotatable. Add rate limiting if abuse appears.
* `src/types/database.ts` is hand-written; regenerate with `supabase gen types` once the CLI is in use.
