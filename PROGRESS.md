# PROGRESS.md — TripSplit handover

_Last updated: 2026-12-07 (evening IST) by Claude Code (end of Phase 1, hosted verification done)._
Deadline: **2026-12-08 18:00 IST** · Target submit: ~16:30 IST · Feature freeze: 14:00 IST.

## 1. Current state

- **Phase 1 (foundation, database, auth) is implemented, locally verified AND verified against the real hosted Supabase project** (migration applied, `verify_security.sql` passed, 35/35 live API checks, browser auth walkthrough on `localhost`). See §7.
- Local git repo on `main`, remote `origin` = `https://github.com/HarshilJain12/TripSplit.git` (private; must be made public before submission). Phase 0 docs are pushed (`917bf3c`). Phase 1 work is committed locally; push pending owner OK.
- Nothing is deployed yet (no Vercel project). Only `localhost` is configured as the Auth Site URL.

### What works (verified)
- App scaffolding: `npm run typecheck`, `lint`, `build`, `test` all pass (see §7).
- With no Supabase env the app shows an honest "Connect the database" page (verified in browser).
- Route guards verified in a real browser: `/trips` and `/trip/:id` redirect to `/login?next=…` when signed out; 404 page; `?next=` open-redirect guard (unit-tested).
- Login/signup forms: validation messages, focus on first invalid field, loading state, network-failure message — verified against an unreachable backend. No fake success path exists.
- Database migration, RLS, column privileges and the RPC surface — verified with 40+ tests on a real Postgres engine (PGlite) issuing requests as `anon`/`authenticated` roles.
- Responsive: landing, login, signup at 375 px — no horizontal overflow, inputs/buttons ≥ 44 px.

### Verified on the hosted project (2026-12-07)
- Migration `0001_foundation.sql` applied; `verify_security.sql` → `ALL SECURITY CHECKS PASSED`.
- Live API script (35 checks, real GoTrue + PostgREST, two accounts): sign-up returns a session, wrong password rejected, profile trigger, anon lockout, trip creation, tenant isolation, no privilege elevation via UPDATE/INSERT/RPC, join + minimal preview, promote/demote, last-admin protection, refresh token.
- Browser UI on `localhost:5173` against the real backend: sign-up → `/trips` with profile greeting; session survives full reload; log out clears session; signed-out `/trips` → `/login?next=%2Ftrips`; wrong password → "Incorrect email or password."; correct login returns to `/trips`.

### What is NOT verified
- Email-confirmation flow (the project has "Confirm email" OFF; the confirm-branch UI is unit-tested only).
- Two browser sessions side by side in the UI (covered at API level by the live script).
- Any deployed (Vercel) URL; Google OAuth; screen-reader / full keyboard walkthrough.

## 2. Phase checklist

| Phase | Status |
|---|---|
| 0 Context & architecture | ✅ done |
| 1 Scaffold, DB foundation, auth, first deploy | ✅ code + hosted Supabase verified; 🟡 **Vercel deploy still pending** |
| 7a Finance core (pure TS + tests) — *proposed early/parallel* | ⏳ not started |
| 2 Trip creation, join, workspace shell | ⏳ |
| 3a Route data layer + Timeline + structural RPCs + realtime | ⏳ |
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
| GitHub remote + login | ✅ pushed once; creds stored | Make repo **public** before submission |
| Supabase project | ✅ created (Mumbai); migration 0001 applied; `verify_security.sql` passed; "Confirm email" OFF; `.env.local` written (git-ignored) | — |
| Auth Site URL / redirect | 🟡 Site URL = `http://localhost:5173` | Add the Vercel URL (Site URL + redirect list) once deployed |
| Anonymous sign-ins (for future "Explore demo") | ❌ optional | Enable later (Auth → Sign In / Providers) |
| Vercel project | ❌ | Import repo, preset Vite, add the two `VITE_SUPABASE_*` env vars |
| Google OAuth | not attempted | Optional; skipped to avoid delaying email auth |

Never share or commit the Supabase **service-role / secret** key or the DB password.

## 4. Implemented in Phase 1

**Stack versions installed** (runtime): react 19.3, react-dom 19.3, react-router 8.5, @supabase/supabase-js 2.120, zod 4.6, lucide-react 1.88, @fontsource-variable/inter + fraunces 5.3.
**Dev:** vite 8.4, @vitejs/plugin-react 6.3, typescript 6 (note: `baseUrl` is deprecated → paths use `./src/*` without it), tailwindcss v4 + @tailwindcss/vite, vitest 5.1, eslint 9 + typescript-eslint, @electric-sql/pglite (tests only), @types/*. Not yet installed on purpose: @xyflow/react, recharts, @tanstack/react-query, date-fns, fractional-indexing, fast-check.

**Files created** (all new): `package.json`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `index.html`, `public/favicon.svg`, `vercel.json`, `.env.example`; `src/` (`main.tsx`, `App.tsx`, `index.css`, `styles/tokens.css`, `vite-env.d.ts`, `lib/{env,supabase,format}.ts`, `types/database.ts`, `hooks/useAsyncData.ts`, `services/{profiles,trips}.ts`, `features/auth/*`, `layouts/{AppLayout,AuthLayout}.tsx`, `pages/*`, `ui/*`); `supabase/migrations/0001_foundation.sql`; `supabase/tests/verify_security.sql`; `tests/db/{rls.test.ts,supabase-shim.sql}`; `docs/DATABASE.md`. **Modified:** `README.md` (replaced stub), `PROGRESS.md`, `AGENTS.md`, `PROJECT_PLAN.md`, `.gitignore` unchanged.

**Database (migration 0001):** enums `trip_role/trip_status/member_status`; tables `profiles`, `trips`, `trip_members`; triggers (updated_at, trips.version bump, membership identity guard, profile auto-creation + backfill); helper fns `is_trip_member/is_trip_admin/shares_trip_with`; RPCs `create_trip`, `preview_trip`, `join_trip`, `rotate_join_code`, `set_join_enabled`, `set_member_role`, `set_member_participation`, `set_trip_status`; RLS + column-level grants + explicit REVOKEs; realtime publication for `trips`/`trip_members`. Details: `docs/DATABASE.md`.

**Auth:** email+password sign-up/login, logout, persisted session (supabase-js storage + `AuthProvider`), `ProtectedRoute`/`GuestOnlyRoute`, `?next=` redirect with open-redirect guard, loading states, mapped error messages, email-confirmation branch ("Check your inbox", never pretends to be signed in), already-registered detection.

**Routes:** `/` landing · `/login` · `/signup` · `/trips` (real query + honest empty state) · `/trip/:id` (real RLS-gated fetch; "not found or not a member" state; workspace placeholder) · `*` 404.

## 5. Decisions log

| When | Decision | Status |
|---|---|---|
| 2026-12-07 | Stack kept as proposed; extra libs added only when needed. | Confirmed in practice |
| 2026-12-07 | Visual position stored as offset from auto-layout slot; order separate (fractional `order_key`). | Proposed (Phase 3) |
| 2026-12-07 | Structural + financial writes via RPC; soft delete; per-trip realtime channel. | Proposed (Phase 3+) |
| 2026-12-07 | Eligibility reference time = expense `occurred_at` (G2). | **Needs owner confirmation** |
| 2026-12-07 | "Explore demo" via anonymous auth + `clone_demo_trip()` (G17). | **Needs owner confirmation** |
| 2026-12-07 | Roadmap deviations (finance core early; 3a/3b split; realtime in 3a; deploy in Phase 1; incremental demo seed). | **Needs owner confirmation** |
| 2026-12-07 | **Phase 1:** foundation RPCs (`create_trip`, join/preview, role/participation/status admin RPCs) were implemented in SQL now (no UI) so the security model is testable; Phase 2 only builds UI on top and extends `create_trip` with skeleton stops. | Decided |
| 2026-12-07 | **Phase 1:** trips/members are write-protected from clients (no INSERT/DELETE grants, no UPDATE on role/status/code/currency). Completed trips are frozen at the DB level. | Decided |
| 2026-12-07 | **Phase 1:** the app has no fake backend. Missing env → "Connect the database" page. | Decided |
| 2026-12-07 | **Phase 1:** env var names `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. | Decided |
| 2026-12-07 | **Phase 1:** `src/services/` = Supabase data access; `src/domain/` (pure money logic) is created in Phase 7a rather than as an empty placeholder. | Decided |

## 6. Walkthrough to finish Phase 1 verification (needs the Supabase credentials)

**Done 2026-12-07** (steps 1, 2, 5 in the browser; steps 3–4 at API level by the live script, which checked the profile rows via the API rather than the dashboard). Re-run after any auth change.

### Cleaning up test data on the hosted project
Verification runs leave throwaway accounts and `__live_test__` trips. Deleting users directly fails because of `ON DELETE RESTRICT`, so run in the SQL Editor, in this order:
```sql
delete from public.trip_members where trip_id in (select id from public.trips where name like '\_\_live\_test\_\_%');
delete from public.trips where name like '\_\_live\_test\_\_%';
delete from auth.users where email like 'tripsplit-livetest-%@example.com';
```
(`profiles` rows cascade from `auth.users`.) Do this before the demo/submission so the public project is clean.

## 7. Test results (actual, 2026-12-07 ~20:09 IST, this machine)

| Check | Result |
|---|---|
| `npm install` | ✅ succeeded (0 vulnerabilities reported) |
| `npx tsc -b` (strict, `noUncheckedIndexedAccess`) | ✅ exit 0 |
| `npx eslint .` | ✅ exit 0 |
| `npx vitest run` | ✅ 3 files, **54 tests passed** (40 DB/RLS + hosted-script run + 13 unit) |
| `npm run build` | ✅ succeeded (JS 224 kB + lazy `App` chunk 363 kB; CSS 22 kB) |
| Dev server renders | ✅ both modes (no env → setup page; fake env → login, landing, signup) |
| Route guard redirect (signed out) | ✅ browser |
| Form validation / error / loading states | ✅ browser (network error path); server-side error mapping unit-tested |
| 375 px layout: landing, signup, login, 404 | ✅ no horizontal overflow, targets ≥ 44 px |
| DB: profile auto-creation, tenant isolation, no privilege elevation (3 paths), join-code flow, last-admin protection, frozen completed trips, history protection | ✅ PGlite, requests issued as `authenticated`/`anon` roles |
| Hosted: `verify_security.sql` on the real project | ✅ `ALL SECURITY CHECKS PASSED` |
| Hosted: live API script (35 checks, two accounts) | ✅ 35/35 |
| Hosted: browser register → /trips greeting, reload persistence, logout, protected redirect, wrong password, re-login | ✅ all passed (localhost:5173, desktop viewport) |
| Google OAuth | not implemented (optional) |
| Accessibility (keyboard/labels/contrast) | partially checked: labels, `aria-invalid`/`aria-describedby`, focus-on-error, 44 px targets, token contrast computed; **no screen-reader or full keyboard walkthrough done** |

Caveat: the PGlite tests emulate Supabase's roles and `auth.uid()`; the hosted `verify_security.sql` + live API script cover the real platform behaviour. The live script is not in the repo (it lived in a scratchpad); the hosted checks were run once, by hand.

## 8. Known bugs / limitations / mocks

- No known functional bugs in implemented code.
- Mocks: **none** in the product code. (Test fixtures only in `tests/`.)
- Landing page copy describes the product vision; the features it mentions (canvas, expenses, settlement) are **not built yet**. The signed-in dashboard says so honestly.
- `src/types/database.ts` is hand-written (regenerate with the Supabase CLI later).
- `join_trip` has no attempt throttling (documented in `docs/DATABASE.md`).
- Build emits one lazy chunk > 300 kB (supabase + router); fine for now, revisit in Phase 9.
- Vite 8 / react-router 8 / TypeScript 6 are very new; if a dependency problem appears, pin to the previous major.

## 9. Recommended next steps

1. Owner: OK to push the Phase 1 commit; run the cleanup SQL in §6 when convenient.
2. Create the Vercel project, set env vars, deploy; add the Vercel URL to Supabase Auth Site URL/redirects; redeploy `main` after each phase.
3. Then **Phase 7a (finance core)** in parallel with **Phase 2 (trip creation + join UI)**.

## 10. Time log

| Time (IST) | Event |
|---|---|
| 2026-12-07 09:00 | Official kick-off (per PS) |
| 2026-12-07 ~19:12 | Phase 0 started (repo empty; no Node/git) |
| 2026-12-07 ~19:30 | Phase 0 docs written; Node, Git installed; repo + remote set; docs pushed |
| 2026-12-07 ~20:20 | Phase 1 implemented and locally verified; awaiting Supabase credentials for hosted verification |
| 2026-12-07 (later) | Owner applied migration + verify script, set Confirm email OFF and Site URL; hosted verification completed (35/35 API, browser auth walkthrough) |
