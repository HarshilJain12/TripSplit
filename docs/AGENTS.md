# AGENTS.md — Standing instructions for any coding agent on TripSplit

You may be Claude Code, Codex or another agent. You will not have the original conversation. **Everything you need is in the three project documents in `docs/` (`PROJECT_PLAN.md`, `AGENTS.md`, `PROGRESS.md`; moved from the repo root on 8 Dec so only the README sits there).**

## 0. Read order and precedence
1. `PROJECT_PLAN.md` — what we are building and why (authoritative spec, tags `[PS]` `[AGREED]` `[PROPOSED]`).
2. `AGENTS.md` — how to work (this file).
3. `PROGRESS.md` — where we are right now, known bugs, next step.

If they conflict: **Problem Statement > PROJECT_PLAN.md > AGENTS.md > PROGRESS.md.**
Before you write code: read `PROGRESS.md` "Current state" and "Next steps", then confirm the phase you are on.

## 1. The project in five lines
- TripSplit: collaborative group-trip planner (journal-style horizontal canvas + timeline) with a unified expense ledger and deterministic, minimised settlement. Hackathon: GDG IIT Patna × Hack2Skill "Prompt Wars".
- **Deadline: 8 Dec 2026, 18:00 IST.** Solo entry. Deployed public URL + public GitHub repo + README are mandatory.
- Priority order: **P0 PS-mandatory → P1 agreed canvas vision → P2 optional → P3 V2.** Never sacrifice a higher tier for a lower one.
- Stack: React + TypeScript + Vite, `@xyflow/react`, Tailwind + custom CSS, Supabase (Postgres/Auth/Realtime/Storage), Vercel. Charts are hand-written SVG/CSS (Phase 8 decision; Recharts not used).
- Money logic is **deterministic code**, never LLM output.

## 2. Working agreement (how to behave)
- **Work in small, verified chunks**, one roadmap phase at a time (`PROJECT_PLAN.md` §24). Do not start the next phase unprompted.
- **Do not silently change agreed product decisions.** If something looks wrong or impossible, stop and say so with the reason and a recommendation; wait for the owner. If a `[PROPOSED]` item needs adjusting, say so explicitly and record it in `PROGRESS.md` → Decisions log.
- **Do not add unrequested features.** No scope creep, no V2 artwork before V1 is tagged.
- **Do not remove or break previously working functionality.** Run the tests before and after.
- **Never claim something works without verifying it** (tests run, or exercised in the browser). Say what you verified and how; say plainly what you did *not* verify.
- **Report honestly:** failing tests, skipped steps, known bugs, mocks. Temporary mocks must be labelled `// MOCK:` in code and listed in `PROGRESS.md` → Known mocks, and must never stand in for a P0 feature at submission.
- Prefer simple, robust solutions. No speculative abstractions, no unnecessary dependencies. Any new dependency must be justified in `PROGRESS.md` and declared in the README (open-source declaration is a competition rule).
- Ask the owner only for decisions that are genuinely theirs (accounts, credentials, scope trade-offs). Otherwise pick the documented default and note it.
- At the end of **every** chunk: update `PROGRESS.md` (see §10), commit, and deploy if the phase calls for it.

## 3. Architecture conventions
- **Layers.** `src/domain/` is **pure TypeScript** (money, split, eligibility, balances, settlement, days, ordering) — it imports **no React, no Supabase, no DOM**. `src/features/<feature>/` holds UI + hooks. `src/lib/` holds the Supabase client, realtime wiring, formatting. `src/ui/` holds design-system components.
- **UI never computes money.** It calls `domain/` functions and renders results.
- **Data writes:** simple field edits = `UPDATE` of **only the changed columns** (never upsert whole trip/stop objects). Structural or financial changes = **RPC** (single transaction, validates caller membership/role, trip status, invariants). No whole-document overwrites anywhere.
- **Ordering** uses fractional indexing (`order_key`); never renumber the whole list.
- **Visual position is not itinerary order.** `pos_dx/pos_dy` (offset from auto-layout slot) must never be read to derive order, time or eligibility. Dragging writes only position fields.
- **Soft-delete** user-deletable rows (`deleted_at`); realtime relies on this. Deleting a stop/leg **never** deletes its expenses (retain as general or reassign).
- **Every table has `trip_id`** (denormalised) so RLS and realtime filters stay simple.
- Server state via TanStack Query; realtime events patch the cache; refetch on reconnect. Local UI state in React state (collapse state of groups is local, per user).
- Types: strict TypeScript, no `any` in `domain/`. Validate user input with `zod` at form boundaries. Generated/hand-written DB types live in one place.
- Component style: small, focused, typed props; feature code does not import another feature's internals (go through its index).
- Errors: every network call has loading, empty and error handling with a human message and retry. A failing optional API must never break the core app.

## 4. Financial correctness (non-negotiable)
- **Integer minor units** (`bigint` in DB, `number` safe-integer or `bigint` in TS via a single `Money` helper). **No floating-point arithmetic on money**, ever — including percentages and charts' underlying data.
- **Equal split:** `base = floor(total/n)`, `r = total mod n`, the first `r` participants (sorted by `joined_at`, then `id`) receive +1 minor unit. Output sums exactly to total.
- **Exact split:** sum of per-person amounts must equal the total exactly, else reject with the signed difference.
- **Net balance** = paid − consumed (± recorded settlement payments). A payer's own share is never owed to themselves.
- **Allocations are persisted** in `expense_allocations`. Never recompute historical allocations from the current member list. Joining/leaving/participation edits must not touch existing rows.
- **Estimates are not money.** `est_cost_minor` fields must never be read by balance, total or settlement code. A test must enforce this.
- **Settlement:** exact minimum via bitmask DP up to the documented cap; deterministic greedy fallback above it, labelled "simplified" in UI/README. Ties broken by `(joined_at, id)`. Applying the transfers must bring every net balance to exactly 0 (test it).
- **Eligibility** (`PROJECT_PLAN.md` §13) is a *suggestion* computed in `domain/`; the user (or admin override) decides; the stored allocations are the truth. Server re-validates sums and membership.
- LLM output is never used for any of the above.

## 5. Testing requirements
- **Vitest** for `domain/`. Mandatory coverage: money parsing/formatting per currency exponent; equal split incl. remainders; exact-split validation; eligibility (late joiner, early leaver, admin override, node participants); balances (payer in split, single-person, on-behalf-of); settlement (circular debts, brute-force equivalence for n ≤ 8, greedy fallback reconciliation, determinism); day bucketing (timezone, overnight, multi-day, missing times); fractional ordering.
- **Property tests** (`fast-check`): allocations always sum to total; net balances sum to 0; settlement transfers zero all balances; no transfer to self; result independent of input order.
- **Database tests** (`supabase/tests/*.sql`, runnable in the SQL editor): cross-tenant read/write denied; Member cannot perform admin actions; completed trip rejects writes; allocation-sum constraint; structural RPC invariants.
- **Manual/browser checks** per phase on desktop and 390 px mobile, plus a **two-browser concurrency check** when touching route or expense writes. Record results in `PROGRESS.md`.
- Run `tsc --noEmit`, lint and tests before every commit. Fix, don't skip.

## 6. Security requirements
- **Never commit secrets.** `.env*` is git-ignored from the very first commit; `.env.example` lists variable *names* with placeholder values only. Only the Supabase **anon** key and URL are used client-side. The **service-role key must never appear** in the repo, the client bundle, logs or chat.
- If a secret is ever committed, stop, tell the owner, and rotate the key — don't just delete the file.
- **Authorisation is enforced in the database** (RLS + RPC checks), never by hidden buttons alone. Non-members must be able to read nothing. Joining happens only via `join_trip(code)`.
- `SECURITY DEFINER` functions: set `search_path`, check `auth.uid()`, check membership/role/status first.
- Sanitize/escape all user-supplied text (React escaping; never `dangerouslySetInnerHTML`). Validate file type/size for uploads (P2).
- Join codes: unambiguous alphabet, ≥ 8 chars, rotatable by admins.
- Don't log personal data. Don't send user data to third parties.

## 7. Design consistency
- Follow `PROJECT_PLAN.md` §19. **70% usable app / 30% journal personality.** Tokens live as CSS variables in one file (`src/styles/tokens.css`): paper `#F7F3E9`, forest `#3E6255`, terracotta `#B96F50`, mustard `#D4AD68`, charcoal `#303C3A` (adjust only for contrast; record changes).
- One spacing scale, one type scale (journal serif for headings/section titles, clean sans-serif for body/UI), one radius scale (restrained — not rounded-everywhere).
- Every screen needs loading, empty and error states. Touch targets ≥ 44 px. Visible focus. Contrast ≥ 4.5:1 for body text.
- Every desktop-only interaction (right-click, hover) needs a touch alternative.
- Avoid: purple gradients, glassmorphism, heavy textures, stickers/torn edges, random doodles, gratuitous animation, generic AI dashboard layouts.
- Transport connectors: lightweight SVG/CSS only; unspecified mode = neutral connector with "choose mode" prompt.
- No V2-level art until V1 is tagged.

## 8. Git and repository rules
- Use the **locally configured git identity and credentials** (the owner's logged-in account). Do not change global git config, do not embed tokens in remote URLs, do not echo credentials.
- Small, descriptive commits per chunk. Create a feature branch only if asked; otherwise commit on `main` once it is safe (builds + tests pass) so `main` is always deployable.
- **Never** run destructive operations (`reset --hard`, `push --force`, `clean -fd`, branch/tag deletion, history rewrites) without the owner's explicit approval. Prefer a new commit over amending.
- **Ask before** pushing to the remote, creating the public repo, and deploying — these publish content to the outside world. (Once the owner has said "push/deploy at the end of each phase", that standing instruction covers routine pushes; it does not cover force pushes or new public resources.)
- Stable V1: tags `v1.0.0` / `v1-stable` and branch `backup/v1-stable` (all `8f42cfc`). V2 work happens on `visual-redesign` only (Vercel preview deployments; UI-only, no incompatible DB changes). Recovery steps: PROGRESS.md §13.
- Never commit `node_modules`, build output, `.env*`, or large binaries. Screenshots for the README go in `docs/screenshots/` at reasonable size.

## 9. Environment notes (update as they change)
- Windows 11, **PowerShell 5.1** (`&&` / `||` unavailable — chain with `;` and `if ($?)`). Working dir: `C:\Users\harsh\Downloads\TripSplit`.
- Installed 2026-12-07 via winget with the owner's approval: **Node v26.14.0, npm 11.21.3, Git 2.56.1**. Python is not installed (not needed). If `node`/`git` are "not found" in an already-open shell, refresh PATH: `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`.
- Git identity is configured **repo-locally** (not global) with the owner's GitHub email; `user.name` is pending from the owner — do not guess one. Local repo is on `main`; no remote yet.
- Scratch/temporary files go in the session scratchpad, not the repo.
- No agent memory is used on this project; all continuity lives in the three project documents in `docs/`.

### Commands (Phase 1, confirmed)
```powershell
npm install
npm run dev          # Vite dev server on :5173 (needs .env.local, else shows setup page)
npm run typecheck    # tsc -b --noEmit
npm run lint         # eslint .
npm test             # vitest: unit tests + DB/RLS tests (PGlite, no external services)
npm run build        # tsc -b && vite build
```
Env vars (client): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (public anon/publishable key only).
Migrations: `supabase/migrations/NNNN_*.sql`, forward-only; after applying on the hosted project run `supabase/tests/verify_security.sql`.
Any change to a migration or RPC must update/extend `tests/db/rls.test.ts` and `docs/DATABASE.md`.
Data access lives in `src/services/`; pure financial logic lives in `src/domain/` (`money`, `split`, `ledger`, `expenseEligibility` since Phase 7; `settlement`, `report` since Phase 8). Closing a trip goes only through `close_trip` (ledger fingerprint); any new table that holds money must get the completed-trip guard trigger (see 0010).
Demo trip (0011): `create_demo_trip()` builds a private copy for the caller; it needs the three dormant `demo-*@tripsplit.invalid` companions from `supabase/seed/demo_companions.sql` (run once per project; never delete them). If you change an RPC it calls, re-run `tests/db/demo.test.ts`.
`verify_security.sql` rolls back, so **deferred triggers never fire in it** and PGlite may not reproduce commit-time privilege errors: any new RPC that writes money must also be exercised once against the hosted API (a committed request) before pushing.

## 10. Handover protocol (so agents can be swapped)
At the end of every chunk update `PROGRESS.md`:
1. **Current state** — phase, what works (verified), what's partial.
2. **Done / Pending** checklists.
3. **Known bugs & mocks** — honest, with repro steps.
4. **Decisions log** — any new decision or deviation, with reason and date/time.
5. **Setup requirements** — anything a new agent must install/configure.
6. **Test results** — command run + outcome + date/time.
7. **Next steps** — the next 3–5 concrete actions.
Keep it truthful over flattering. A new agent must be able to continue from these files alone.

## 11. Hackathon constraints to remember
- Code must be written within the event window; libraries/boilerplate allowed **if declared** (keep the README's "Open-source libraries" list current).
- Extra features count only if they work on the deployed site **and** are in the README.
- A dead deployment link is penalised heavily — redeploy and smoke-test after each phase; keep the Supabase project alive.
- Evaluators may run the PS §5 edge cases on the live site; the matrix in `PROJECT_PLAN.md` §24 is the acceptance test.
- Hard feature freeze **14:00 IST, 8 Dec**; submit by ~16:30 IST.
