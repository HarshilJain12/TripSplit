/**
 * Phase 8 (migration 0010): closing and reopening a trip. Runs the REAL
 * migrations in PGlite with the Supabase roles emulated.
 *
 * PGlite is a single connection, so the close-vs-expense RACE itself is
 * exercised against the hosted API (PROGRESS §7f). Here we pin the pieces
 * that make it safe: the fingerprint check, the guard trigger that rejects
 * writes to a completed trip even when the RPC's own check is bypassed, and
 * the FOR SHARE lock in that trigger.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const AMAN = '11111111-1111-4111-8111-111111111111' // admin
const RIYA = '22222222-2222-4222-8222-222222222222'
const KARAN = '33333333-3333-4333-8333-333333333333'
const EVE = '44444444-4444-4444-8444-444444444444' // outsider

let db: PGlite

async function as<T>(userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${userId ?? ''}', false); set role authenticated;`)
  try {
    return await fn()
  } finally {
    await db.exec('reset role;')
  }
}

async function call<T = Record<string, unknown>>(user: string, sql: string, params: unknown[] = []): Promise<T | string> {
  try {
    return await as(user, async () => (await db.query<T>(sql, params)).rows[0] as T)
  } catch (e) {
    return (e as Error).message
  }
}

const memberId = async (trip: string, user: string) =>
  (await db.query<{ id: string }>('select id from public.trip_members where trip_id = $1 and user_id = $2', [trip, user])).rows[0]!.id

type Trip = { trip: string; aman: string; riya: string; karan: string }

async function newTrip(): Promise<Trip> {
  const trip = await as(AMAN, async () => (await db.query<{ t: string }>(`select public.create_trip('Close Trip', 'Delhi', 'Jaipur', '2027-01-10', '2027-01-15') as t`)).rows[0]!.t)
  const code = (await db.query<{ c: string }>('select join_code as c from public.trips where id = $1', [trip])).rows[0]!.c
  for (const u of [RIYA, KARAN]) await as(u, () => db.query('select public.join_trip($1)', [code]))
  await as(AMAN, () => db.query('select public.ensure_route($1)', [trip]))
  return { trip, aman: await memberId(trip, AMAN), riya: await memberId(trip, RIYA), karan: await memberId(trip, KARAN) }
}

const AT = '2027-01-11T20:00:00+05:30'
const CREATE = `select public.create_expense(
  p_trip_id => $1, p_title => 'Dinner', p_amount_minor => $2, p_category => 'food',
  p_occurred_at => '${AT}', p_paid_by => $3, p_split_method => 'equal', p_allocations => $4::jsonb) as r`

async function addExpense(user: string, t: Trip, amount: number, paidBy: string, among: string[]) {
  const r = await call<{ r: { id: string; version: number } }>(user, CREATE, [t.trip, amount, paidBy, JSON.stringify(among.map((m) => ({ member_id: m })))])
  return typeof r === 'string' ? r : r.r
}

const fingerprint = async (user: string, trip: string) => {
  const r = await call<{ f: string }>(user, 'select public.trip_ledger_fingerprint($1) as f', [trip])
  return typeof r === 'string' ? r : r.f
}
const close = (user: string, trip: string, fp: string | null) => call<{ r: { status: string } }>(user, 'select public.close_trip($1, $2) as r', [trip, fp])
const tripRow = async (trip: string) =>
  (await db.query<{ status: string; closed_at: string | null; closed_by: string | null; reopened_at: string | null; started_at: string | null }>(
    'select status::text, closed_at, closed_by, reopened_at, started_at from public.trips where id = $1',
    [trip],
  )).rows[0]!

beforeAll(async () => {
  db = new PGlite()
  await db.exec(readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), 'supabase-shim.sql'), 'utf8'))
  const dir = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'))
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${AMAN}',  'aman@example.com',  '{"display_name":"Aman"}'),
      ('${RIYA}',  'riya@example.com',  '{"display_name":"Riya"}'),
      ('${KARAN}', 'karan@example.com', '{"display_name":"Karan"}'),
      ('${EVE}',   'eve@example.com',   '{"display_name":"Eve"}');
  `)
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('ledger fingerprint', () => {
  it('members can read it; outsiders cannot; it changes on add, edit and delete', async () => {
    const t = await newTrip()
    const empty = await fingerprint(RIYA, t.trip)
    expect(empty).toMatch(/^[0-9a-f]{32}$/)
    expect(await fingerprint(EVE, t.trip)).toMatch(/not_trip_member/)

    const e = (await addExpense(RIYA, t, 3000, t.riya, [t.riya, t.karan])) as { id: string; version: number }
    const afterAdd = await fingerprint(AMAN, t.trip)
    expect(afterAdd).not.toBe(empty)

    await call(RIYA, `select public.update_expense(p_expense_id => $1, p_expected_version => 1, p_title => 'Dinner', p_amount_minor => 3100,
      p_category => 'food', p_occurred_at => '${AT}', p_paid_by => $2, p_split_method => 'equal',
      p_allocations => $3::jsonb, p_classification => 'regular', p_service_at => null, p_stop_id => null, p_leg_id => null,
      p_notes => null, p_override => false, p_override_reason => null)`, [e.id, t.riya, JSON.stringify([{ member_id: t.riya }])])
    const afterEdit = await fingerprint(AMAN, t.trip)
    expect(afterEdit).not.toBe(afterAdd)

    await call(RIYA, 'select public.delete_expense($1, 2)', [e.id])
    const afterDelete = await fingerprint(AMAN, t.trip)
    expect(afterDelete).not.toBe(afterEdit)
    expect(await fingerprint(AMAN, t.trip)).toBe(afterDelete) // stable when nothing changes
  })
})

describe('close_trip', () => {
  it('only an admin can close; a member and an outsider are refused', async () => {
    const t = await newTrip()
    const fp = await fingerprint(AMAN, t.trip)
    expect(await close(RIYA, t.trip, fp)).toMatch(/not_trip_admin/)
    expect(await close(EVE, t.trip, fp)).toMatch(/not_trip_admin/)
    expect((await tripRow(t.trip)).status).toBe('planning')
  })

  it('refuses a stale confirmation (ledger_changed) and leaves the trip open', async () => {
    const t = await newTrip()
    const seen = await fingerprint(AMAN, t.trip)
    await addExpense(KARAN, t, 5000, t.karan, [t.aman, t.karan]) // lands while the admin reads the summary
    expect(await close(AMAN, t.trip, seen)).toMatch(/ledger_changed/)
    expect(await close(AMAN, t.trip, null)).toMatch(/ledger_changed/)
    expect((await tripRow(t.trip)).status).toBe('planning')
    // With the fresh fingerprint it closes.
    expect(await close(AMAN, t.trip, await fingerprint(AMAN, t.trip))).toEqual({ r: { status: 'completed', closed_at: expect.any(String) } })
  })

  it('records who closed it and when; a second close is refused', async () => {
    const t = await newTrip()
    await close(AMAN, t.trip, await fingerprint(AMAN, t.trip))
    const row = await tripRow(t.trip)
    expect(row).toMatchObject({ status: 'completed', closed_by: t.aman })
    expect(row.closed_at).not.toBeNull()
    expect(row.started_at).not.toBeNull()
    expect(await close(AMAN, t.trip, await fingerprint(AMAN, t.trip))).toMatch(/trip_already_completed/)
  })

  it('set_trip_status can no longer close or reopen', async () => {
    const t = await newTrip()
    expect(await call(AMAN, "select public.set_trip_status($1, 'completed')", [t.trip])).toMatch(/use_close_trip/)
    await close(AMAN, t.trip, await fingerprint(AMAN, t.trip))
    expect(await call(AMAN, "select public.set_trip_status($1, 'ongoing')", [t.trip])).toMatch(/use_reopen_trip/)
  })
})

describe('a completed trip is frozen', () => {
  it('rejects expense create / edit / delete, route edits and budget edits; data stays readable', async () => {
    const t = await newTrip()
    const e = (await addExpense(RIYA, t, 9000, t.riya, [t.aman, t.riya, t.karan])) as { id: string }
    await close(AMAN, t.trip, await fingerprint(AMAN, t.trip))

    expect(await addExpense(AMAN, t, 100, t.aman, [t.aman])).toMatch(/trip_completed/)
    expect(await call(RIYA, 'select public.delete_expense($1, 1)', [e.id])).toMatch(/trip_completed/)
    const upd = await as(AMAN, () => db.query('update public.trips set budget_minor = 1 where id = $1', [t.trip]))
    expect(upd.affectedRows).toBe(0)
    const stop = (await db.query<{ id: string }>('select id from public.stops where trip_id = $1 limit 1', [t.trip])).rows[0]!
    expect(await call(AMAN, "select public.update_stop_fields($1, '{\"notes\":\"late\"}', '{\"notes\":null}')", [stop.id])).toMatch(/trip_completed/)

    const seen = await as(KARAN, async () => (await db.query('select id from public.expenses where trip_id = $1', [t.trip])).rows)
    expect(seen).toHaveLength(1)
  })

  it('the guard trigger blocks writes even when the RPC check is skipped', async () => {
    // Simulates the race: a write that passed the RPC's unlocked status check
    // before the close committed. As the table owner (no RPC, no RLS) it still fails.
    const t = await newTrip()
    const e = (await addExpense(RIYA, t, 4000, t.riya, [t.riya])) as { id: string }
    await close(AMAN, t.trip, await fingerprint(AMAN, t.trip))
    await expect(
      db.query(
        `insert into public.expenses (trip_id, title, amount_minor, category, occurred_at, split_method, paid_by, recorded_by)
         values ($1, 'Sneaky', 100, 'food', now(), 'equal', $2, $2)`,
        [t.trip, t.riya],
      ),
    ).rejects.toThrow(/trip_completed/)
    await expect(db.query("update public.expenses set title = 'x' where id = $1", [e.id])).rejects.toThrow(/trip_completed/)
    await expect(db.query('delete from public.expense_allocations where expense_id = $1', [e.id])).rejects.toThrow(/trip_completed/)
    await expect(
      db.query('update public.expense_allocations set amount_minor = 1 where expense_id = $1', [e.id]),
    ).rejects.toThrow(/trip_completed/)
  })

  it('the guard takes a FOR SHARE lock on the trip row and runs as definer', async () => {
    const fn = await db.query<{ src: string; definer: boolean }>(
      "select prosrc as src, prosecdef as definer from pg_proc where proname = 'expense_guard_trip_open'",
    )
    expect(fn.rows[0]!.definer).toBe(true)
    expect(fn.rows[0]!.src).toMatch(/for share/i)
    const close = await db.query<{ src: string }>("select prosrc as src from pg_proc where proname = 'close_trip'")
    expect(close.rows[0]!.src).toMatch(/for update/i)
  })
})

describe('reopen_trip', () => {
  it('admin only; reopens to ongoing, clears closed_*, records reopened_at; edits work again', async () => {
    const t = await newTrip()
    await close(AMAN, t.trip, await fingerprint(AMAN, t.trip))
    const started = (await tripRow(t.trip)).started_at
    expect(await call(RIYA, 'select public.reopen_trip($1)', [t.trip])).toMatch(/not_trip_admin/)
    expect(await call(EVE, 'select public.reopen_trip($1)', [t.trip])).toMatch(/not_trip_admin/)
    expect(await call(AMAN, 'select public.reopen_trip($1) as r', [t.trip])).toEqual({ r: { status: 'ongoing' } })
    const row = await tripRow(t.trip)
    expect(row).toMatchObject({ status: 'ongoing', closed_at: null, closed_by: null })
    expect(row.reopened_at).not.toBeNull()
    expect(row.started_at).toEqual(started)
    expect(typeof (await addExpense(RIYA, t, 500, t.riya, [t.riya, t.karan]))).toBe('object')
    expect(await call(AMAN, 'select public.reopen_trip($1)', [t.trip])).toMatch(/trip_not_completed/)
  })
})

describe('privileges', () => {
  it('internal helpers are not callable by clients; closure columns are not client-writable', async () => {
    const t = await newTrip()
    expect(await call(AMAN, 'select public.ledger_fingerprint_unchecked($1)', [t.trip])).toMatch(/permission denied/)
    expect(await call(AMAN, 'select public.expense_guard_trip_open()')).toMatch(/permission denied|trigger functions can only be called as triggers/)
    expect(await call(AMAN, 'update public.trips set closed_by = null, reopened_at = now() where id = $1', [t.trip])).toMatch(/permission denied/)
    const anon = await db.query<{ ok: boolean }>(
      `select bool_or(has_function_privilege('anon', p.oid, 'execute')) as ok from pg_proc p
       where p.proname in ('close_trip', 'reopen_trip', 'trip_ledger_fingerprint') and p.pronamespace = 'public'::regnamespace`,
    )
    expect(anon.rows[0]!.ok).toBe(false)
  })

  it('PostgREST-style close (one transaction, SET LOCAL ROLE) commits', async () => {
    const t = await newTrip()
    await addExpense(RIYA, t, 4000, t.riya, [t.riya, t.karan])
    await db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${AMAN}', true);`)
      await tx.query('select public.close_trip($1, public.trip_ledger_fingerprint($1))', [t.trip])
    })
    expect((await tripRow(t.trip)).status).toBe('completed')
  })
})
