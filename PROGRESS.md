# PROGRESS.md — TripSplit handover

_Last updated: 2026-12-07 ~19:30 IST by Claude Code (Phase 0)._
Deadline: **2026-12-08 18:00 IST** · Target submit: ~16:30 IST · Feature freeze: 14:00 IST.

## 1. Current state

- **Phase:** 0 — Project context & architecture planning → **complete, awaiting owner confirmation.**
- **Application code:** none. Nothing is scaffolded, installed or deployed. The repo folder contained no files before Phase 0.
- **Files created in Phase 0:** `PROJECT_PLAN.md`, `AGENTS.md`, `PROGRESS.md`.
- **Source PDF:** `C:\Users\harsh\Downloads\TripSplit_PromptWarsPS_GDG.pdf` (5 pages; read via owner-supplied screenshots because no PDF tooling exists here). Its requirements are traced in `PROJECT_PLAN.md` §1.1.

## 2. Phase checklist

| Phase | Status |
|---|---|
| 0 Context & architecture | ✅ done (docs written) |
| 1 Scaffold, DB foundation, auth, first deploy | ⛔ blocked on toolchain + accounts |
| 7a Finance core (pure TS + tests) — *proposed early/parallel* | ⏳ not started |
| 2 Trip creation, join, workspace shell | ⏳ |
| 3a Route data layer + Timeline + structural RPCs + realtime — *proposed split* | ⏳ |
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

## 3. Setup requirements (not yet met)

| Need | Status | Owner action |
|---|---|---|
| Node.js LTS + npm | ✅ installed 2026-12-07 (Node v26.14.0, npm 11.21.3) | — (new terminals/sessions pick up PATH; in an already-open shell refresh `$env:Path` from Machine+User) |
| Git | ✅ installed 2026-12-07 (2.56.1.windows.2, credential helper `manager`) | Local repo initialised on `main` (2026-12-07), repo-local `user.email` = owner-supplied GitHub email. **`user.name` still unset** (owner to supply). No stored GitHub credential yet — Git Credential Manager will prompt a browser sign-in on first push. Remote `origin` = https://github.com/HarshilJain12/TripSplit.git (**currently PRIVATE** — must be made public before submission, per PS "GitHub code linked"; nothing pushed yet). No commits yet. |
| Supabase project (region: Mumbai / ap-south-1; email confirmation **off**) | ❌ | Owner creates; supplies project URL + **anon** key into local `.env` |
| GitHub repo (public) | ❌ | Owner creates / provides URL |
| Vercel project linked to the repo | ❌ | Owner creates |
| Supabase anonymous sign-ins enabled (for "Explore demo") | ❌ optional | Owner toggles in dashboard |

Never share or commit the Supabase **service-role** key.

## 4. Known bugs / mocks

None (no code yet).

## 5. Decisions log

| When | Decision | Status |
|---|---|---|
| 2026-12-07 | Keep proposed stack (React/TS/Vite, React Flow, Tailwind, Supabase, Recharts, Vercel). Add: react-router, TanStack Query, zod, date-fns(+tz), fractional-indexing, vitest, fast-check. | Proposed |
| 2026-12-07 | Visual position stored as offset from auto-layout slot; order kept separate (fractional `order_key`). | Proposed |
| 2026-12-07 | Structural + financial writes via RPC; soft delete everywhere; per-trip realtime channel. | Proposed |
| 2026-12-07 | Eligibility reference time = expense `occurred_at` (G2). | **Needs owner confirmation** |
| 2026-12-07 | "Explore demo" via anonymous auth + `clone_demo_trip()` (G17). | **Needs owner confirmation** |
| 2026-12-07 | Roadmap deviations: finance core early; Phase 3 split 3a/3b; realtime in 3a; deploy in Phase 1; incremental demo seed. | **Needs owner confirmation** |
| 2026-12-07 | Settlement: exact bitmask-DP minimum up to cap (16–18 non-zero members), labelled greedy fallback above. | Proposed |

Full list of resolved ambiguities: `PROJECT_PLAN.md` §21 (G1–G23).

## 6. Test results

None run yet. (No test framework installed.)

## 7. Biggest risks right now

1. **Time:** ≈ 22 h to deadline at end of Phase 0 for a 12-phase vision (R1).
2. **No toolchain** on the machine (R2).
3. Canvas complexity competing with PS-scored expense/settlement work (R3).
4. Supabase free-tier behaviours: project pause, email limits, realtime caps (R5/R6).

## 8. Next steps

1. Owner answers the blocking questions in `PROJECT_PLAN.md` §26 (toolchain install, Supabase/GitHub/Vercel accounts, git identity).
2. Install Node LTS + Git; verify versions; `git init`; `.gitignore` (with `.env*`) as the **first** commit.
3. Phase 1: scaffold Vite+React+TS, tokens, router, Supabase client, migration `0001`, auth; deploy blank-but-working app to Vercel.
4. In parallel, start Phase 7a (pure finance core with tests) — no accounts needed.
5. Update this file at the end of each step.

## 9. Time log

| Time (IST) | Event |
|---|---|
| 2026-12-07 09:00 | Official kick-off (per PS) |
| 2026-12-07 ~19:12 | Phase 0 started in this session (repo empty; no Node/git/Python found) |
| 2026-12-07 ~19:30 | Phase 0 docs written |
