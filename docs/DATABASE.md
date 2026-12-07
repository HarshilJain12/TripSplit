# Database design (Phases 1–2)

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

Future tables (later phases) attach like this — nothing in 0001 blocks them:
  stops / legs / location_groups ─ trip_id ─▶ trips
  expenses ─ trip_id ─▶ trips ; paid_by, created_by ─▶ trip_members.id
  expense_allocations ─ expense_id ─▶ expenses ; member_id ─▶ trip_members.id
```

* **Every future table carries `trip_id`** so RLS and realtime filters stay a single equality.
* Money columns are `bigint` minor units (only `trips.budget_minor` exists so far; an estimate, never a payment).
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

## Migration strategy

* Forward-only, numbered files: `supabase/migrations/NNNN_description.sql`. Never edit an applied migration; add a new one.
* Apply via **Supabase Dashboard → SQL Editor** (paste the file, Run) or `supabase db push` if the CLI is linked.
* After applying, run `supabase/tests/verify_security.sql` in the SQL editor; it must end with
  `ALL SECURITY CHECKS PASSED`. It rolls back everything it creates.
* The same migrations and the same verification script run locally in `npm test` against an in-process Postgres
  (PGlite) with the Supabase roles/`auth.uid()` emulated (`tests/db/`).
* Phase 2 (0002) did **not** add skeleton stops: the canvas sections are derived in the UI from the trip row. The route schema (`stops`/`legs`) arrives with Phase 3a.

## Known limitations (documented, accepted for now)

* One participation interval per member (leave-and-rejoin is out of scope for V1).
* `join_trip` has no per-user attempt throttling; codes are 8 chars from 31 symbols (~8.5 × 10¹¹ combinations) and rotatable. Add rate limiting if abuse appears.
* `src/types/database.ts` is hand-written; regenerate with `supabase gen types` once the CLI is in use.
