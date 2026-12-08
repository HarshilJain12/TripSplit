/**
 * Phase 7 (migration 0008): the expense engine. Runs the REAL migrations in
 * PGlite with the Supabase roles emulated, so RLS, grants, SECURITY DEFINER
 * checks and the deferred allocation-sum constraint are genuinely enforced.
 *
 * Demo trip "Rajasthan" (10–15 Jan 2027, Asia/Kolkata): Aman (admin), Riya,
 * Karan from the start; Neha joins on Day 4 (13 Jan 10:00).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const AMAN = '11111111-1111-4111-8111-111111111111' // admin
const RIYA = '22222222-2222-4222-8222-222222222222'
const KARAN = '33333333-3333-4333-8333-333333333333'
const NEHA = '55555555-5555-4555-8555-555555555555'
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

/** Runs a statement as `user`; returns the first row or the error message. */
async function call<T = Record<string, unknown>>(user: string, sql: string, params: unknown[] = []): Promise<T | string> {
  try {
    return await as(user, async () => (await db.query<T>(sql, params)).rows[0] as T)
  } catch (e) {
    return (e as Error).message
  }
}

type Trip = { trip: string; aman: string; riya: string; karan: string; neha: string }

async function memberId(trip: string, user: string): Promise<string> {
  return (await db.query<{ id: string }>('select id from public.trip_members where trip_id = $1 and user_id = $2', [trip, user])).rows[0]!.id
}

/** Fresh Rajasthan trip; Neha joins and the admin sets her window to Day 4, 10:00. */
async function rajasthan(): Promise<Trip> {
  const trip = await as(AMAN, async () => {
    const r = await db.query<{ t: string }>(`select public.create_trip('Rajasthan Trip', 'Delhi', 'Jaipur', '2027-01-10', '2027-01-15') as t`)
    return r.rows[0]!.t
  })
  const code = (await db.query<{ c: string }>('select join_code as c from public.trips where id = $1', [trip])).rows[0]!.c
  for (const u of [RIYA, KARAN, NEHA]) await as(u, () => db.query('select public.join_trip($1)', [code]))
  await as(AMAN, () => db.query('select public.ensure_route($1)', [trip]))
  const t: Trip = {
    trip,
    aman: await memberId(trip, AMAN),
    riya: await memberId(trip, RIYA),
    karan: await memberId(trip, KARAN),
    neha: await memberId(trip, NEHA),
  }
  await setWindow(t.neha, '2027-01-13T10:00:00+05:30', null)
  return t
}

async function setWindow(member: string, from: string, until: string | null) {
  const cur = (await db.query<{ f: string; u: string | null }>('select participates_from f, participates_until u from public.trip_members where id = $1', [member])).rows[0]!
  await as(AMAN, () => db.query('select public.set_participation($1, $2, $3, null, null, $4, $5)', [member, from, until, cur.f, cur.u]))
}

type ExpenseInput = {
  title?: string
  amount: number
  category?: string
  at: string
  paidBy: string
  split?: 'equal' | 'exact'
  among: string[] | { member_id: string; amount_minor: number }[]
  classification?: 'regular' | 'fixed_advance'
  serviceAt?: string | null
  stopId?: string | null
  legId?: string | null
  override?: boolean
  reason?: string | null
  id?: string | null
}

const allocJson = (among: ExpenseInput['among']) =>
  JSON.stringify(among.map((a) => (typeof a === 'string' ? { member_id: a } : a)))

const CREATE = `select public.create_expense(
  p_trip_id => $1, p_title => $2, p_amount_minor => $3, p_category => $4::public.expense_category,
  p_occurred_at => $5, p_paid_by => $6, p_split_method => $7::public.split_method, p_allocations => $8::jsonb,
  p_classification => $9::public.expense_classification, p_service_at => $10, p_stop_id => $11, p_leg_id => $12,
  p_notes => null, p_override => $13, p_override_reason => $14, p_id => $15) as r`

async function addExpense(user: string, trip: string, o: ExpenseInput): Promise<{ id: string; version: number; duplicate: boolean } | string> {
  const res = await call<{ r: { id: string; version: number; duplicate: boolean } }>(user, CREATE, [
    trip,
    o.title ?? 'Expense',
    o.amount,
    o.category ?? 'food',
    o.at,
    o.paidBy,
    o.split ?? 'equal',
    allocJson(o.among),
    o.classification ?? 'regular',
    o.serviceAt ?? null,
    o.stopId ?? null,
    o.legId ?? null,
    o.override ?? false,
    o.reason ?? null,
    o.id ?? null,
  ])
  return typeof res === 'string' ? res : res.r
}

const UPDATE = `select public.update_expense(
  p_expense_id => $1, p_expected_version => $2, p_title => $3, p_amount_minor => $4,
  p_category => $5::public.expense_category, p_occurred_at => $6, p_paid_by => $7,
  p_split_method => $8::public.split_method, p_allocations => $9::jsonb,
  p_classification => $10::public.expense_classification, p_service_at => $11, p_stop_id => $12, p_leg_id => $13,
  p_notes => null, p_override => $14, p_override_reason => null) as r`

async function editExpense(user: string, id: string, version: number, o: ExpenseInput): Promise<{ id: string; version: number } | string> {
  const res = await call<{ r: { id: string; version: number } }>(user, UPDATE, [
    id,
    version,
    o.title ?? 'Expense',
    o.amount,
    o.category ?? 'food',
    o.at,
    o.paidBy,
    o.split ?? 'equal',
    allocJson(o.among),
    o.classification ?? 'regular',
    o.serviceAt ?? null,
    o.stopId ?? null,
    o.legId ?? null,
    o.override ?? false,
  ])
  return typeof res === 'string' ? res : res.r
}

async function allocations(expenseId: string): Promise<Record<string, number>> {
  const rows = (await db.query<{ member_id: string; amount_minor: string | number }>('select member_id, amount_minor from public.expense_allocations where expense_id = $1', [expenseId])).rows
  return Object.fromEntries(rows.map((r) => [r.member_id, Number(r.amount_minor)]))
}

async function expenseRow(id: string) {
  return (await db.query<Record<string, unknown>>('select * from public.expenses where id = $1', [id])).rows[0]!
}

/** paid / consumed / net per member, from live expenses only (what the UI shows). */
async function balances(trip: string): Promise<Record<string, { paid: number; consumed: number; net: number }>> {
  const rows = (
    await db.query<{ id: string; paid: string; consumed: string }>(
      `select m.id,
              coalesce((select sum(e.amount_minor) from public.expenses e where e.trip_id = m.trip_id and e.paid_by = m.id and e.deleted_at is null), 0) as paid,
              coalesce((select sum(a.amount_minor) from public.expense_allocations a join public.expenses e on e.id = a.expense_id
                        where a.member_id = m.id and e.deleted_at is null), 0) as consumed
       from public.trip_members m where m.trip_id = $1`,
      [trip],
    )
  ).rows
  return Object.fromEntries(rows.map((r) => [r.id, { paid: Number(r.paid), consumed: Number(r.consumed), net: Number(r.paid) - Number(r.consumed) }]))
}

async function routeRevision(trip: string): Promise<number> {
  return Number((await db.query<{ r: string }>('select revision as r from public.trip_routes where trip_id = $1', [trip])).rows[0]!.r)
}
async function liveStops(trip: string) {
  return (await db.query<{ id: string; name: string }>('select id, name from public.stops where trip_id = $1 and deleted_at is null order by order_key', [trip])).rows
}
async function liveLegs(trip: string) {
  return (await db.query<{ id: string; from_stop_id: string; to_stop_id: string }>('select id, from_stop_id, to_stop_id from public.legs where trip_id = $1 and deleted_at is null', [trip])).rows
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), 'supabase-shim.sql'), 'utf8'))
  const dir = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'))
  }
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${AMAN}',  'aman@example.com',  '{"display_name":"Aman"}'),
      ('${RIYA}',  'riya@example.com',  '{"display_name":"Riya"}'),
      ('${KARAN}', 'karan@example.com', '{"display_name":"Karan"}'),
      ('${NEHA}',  'neha@example.com',  '{"display_name":"Neha"}'),
      ('${EVE}',   'eve@example.com',   '{"display_name":"Eve"}');
  `)
}, 120_000)

afterAll(async () => {
  await db.close()
})

const DAY2_DINNER = '2027-01-11T20:00:00+05:30'
const DAY4_NOON = '2027-01-13T12:00:00+05:30'

describe('schema and access', () => {
  it('REST API shape: expenses has exactly two relationships to trip_members; no junction tables are created', async () => {
    const fks = (
      await db.query<{ cols: string }>(`
        select string_agg(a.attname, ',' order by a.attname) as cols
        from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.contype = 'f' and c.conrelid = 'public.expenses'::regclass and c.confrelid = 'public.trip_members'::regclass
        group by c.oid order by 1`)
    ).rows.map((r) => r.cols)
    expect(fks).toEqual(['paid_by,trip_id', 'recorded_by,trip_id'])
    // PostgREST treats a table as a many-to-many junction only when its FK columns are in its primary key.
    const pk = (
      await db.query<{ cols: string }>(`
        select string_agg(a.attname, ',' order by a.attname) as cols from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.contype = 'p' and c.conrelid = 'public.expense_allocations'::regclass`)
    ).rows[0]!.cols
    expect(pk).toBe('expense_id,member_id')
  })

  it('PostgREST-style request (one transaction, SET LOCAL ROLE, deferred check at COMMIT) succeeds; internals stay private', async () => {
    // Regression (hosted, 8 Dec): the deferred balance trigger fires at COMMIT,
    // after create_expense's SECURITY DEFINER scope has ended, so it runs as
    // `authenticated`. It must not depend on privileges that role lacks.
    const t = await rajasthan()
    const id = await db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${RIYA}', true);`)
      const r = await tx.query<{ r: { id: string } }>(CREATE, [
        t.trip, 'Chai', 10000, 'food', DAY2_DINNER, t.riya, 'equal', allocJson([t.riya, t.karan]), 'regular', null, null, null, false, null, null,
      ])
      return r.rows[0]!.r.id
    })
    expect(await allocations(id)).toEqual({ [t.riya]: 5000, [t.karan]: 5000 })
    // PGlite does not reproduce the hosted failure, so pin the fix (0009) structurally:
    // the commit-time check runs as its owner, and its helper remains uncallable by clients.
    const definer = await db.query<{ proname: string }>(
      `select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
         and proname in ('expense_assert_balanced', 'expenses_check_balanced', 'expense_allocations_check_balanced')`,
    )
    expect(definer.rows).toHaveLength(3)
    expect(await call(RIYA, 'select public.expense_assert_balanced(gen_random_uuid())')).toMatch(/permission denied/)
  })

  it('outsiders read nothing and cannot write; members cannot write tables directly', async () => {
    const t = await rajasthan()
    const r = await addExpense(RIYA, t.trip, { amount: 120000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })
    expect(typeof r).toBe('object')
    const seen = await as(EVE, async () => (await db.query('select * from public.expenses where trip_id = $1', [t.trip])).rows.length)
    expect(seen).toBe(0)
    const seenAlloc = await as(EVE, async () => (await db.query('select * from public.expense_allocations where trip_id = $1', [t.trip])).rows.length)
    expect(seenAlloc).toBe(0)
    expect(await addExpense(EVE, t.trip, { amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/not_trip_member/)
    expect(await call(RIYA, "insert into public.expenses (trip_id, title, amount_minor, category, occurred_at, split_method, paid_by, recorded_by) values ($1, 'x', 1, 'food', now(), 'equal', $2, $2)", [t.trip, t.riya])).toMatch(/permission denied/)
    expect(await call(RIYA, 'update public.expense_allocations set amount_minor = 1')).toMatch(/permission denied/)
    expect(await call(RIYA, 'delete from public.expenses')).toMatch(/permission denied/)
  })
})

describe('splitting (server is the authority)', () => {
  it('case 1–3: equal split, remainder to the earliest joiners, single person', async () => {
    const t = await rajasthan()
    const e1 = (await addExpense(RIYA, t.trip, { amount: 120000, at: DAY2_DINNER, paidBy: t.riya, among: [t.karan, t.riya, t.aman] })) as { id: string }
    expect(await allocations(e1.id)).toEqual({ [t.aman]: 40000, [t.riya]: 40000, [t.karan]: 40000 })
    // ₹100 / 3 → 33.34 to the first in (joined_at, id) order = Aman (created the trip first).
    const e2 = (await addExpense(RIYA, t.trip, { amount: 10000, at: DAY2_DINNER, paidBy: t.riya, among: [t.karan, t.riya, t.aman] })) as { id: string }
    expect(await allocations(e2.id)).toEqual({ [t.aman]: 3334, [t.riya]: 3333, [t.karan]: 3333 })
    // Equal amounts sent by a client are ignored.
    const e3 = (await addExpense(RIYA, t.trip, { amount: 5000, at: DAY2_DINNER, paidBy: t.riya, among: [{ member_id: t.riya, amount_minor: 1 }] })) as { id: string }
    expect(await allocations(e3.id)).toEqual({ [t.riya]: 5000 })
    expect(await addExpense(RIYA, t.trip, { amount: 2, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })).toMatch(/amount_too_small/)
    expect(await addExpense(RIYA, t.trip, { amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [] })).toMatch(/no_beneficiaries/)
  })

  it('case 6–7: exact split must sum exactly; mismatches, zeros, negatives, duplicates and strangers are rejected', async () => {
    const t = await rajasthan()
    const other = await rajasthan()
    const ok = (await addExpense(RIYA, t.trip, {
      amount: 120000, at: DAY2_DINNER, paidBy: t.aman, split: 'exact',
      among: [{ member_id: t.aman, amount_minor: 50000 }, { member_id: t.riya, amount_minor: 30000 }, { member_id: t.karan, amount_minor: 40000 }],
    })) as { id: string }
    expect(await allocations(ok.id)).toEqual({ [t.aman]: 50000, [t.riya]: 30000, [t.karan]: 40000 })
    const exact = (among: { member_id: string; amount_minor: number }[], amount = 120000) =>
      addExpense(RIYA, t.trip, { amount, at: DAY2_DINNER, paidBy: t.aman, split: 'exact', among })
    expect(await exact([{ member_id: t.aman, amount_minor: 50000 }, { member_id: t.riya, amount_minor: 30000 }, { member_id: t.karan, amount_minor: 39999 }])).toMatch(/allocation_sum_mismatch/)
    expect(await exact([{ member_id: t.aman, amount_minor: 120000 }, { member_id: t.riya, amount_minor: 0 }])).toMatch(/invalid_allocation/)
    expect(await exact([{ member_id: t.aman, amount_minor: 130000 }, { member_id: t.riya, amount_minor: -10000 }])).toMatch(/invalid_allocation/)
    expect(await exact([{ member_id: t.aman, amount_minor: 60000 }, { member_id: t.aman, amount_minor: 60000 }])).toMatch(/duplicate_beneficiary/)
    expect(await exact([{ member_id: t.aman, amount_minor: 60000 }, { member_id: other.riya, amount_minor: 60000 }])).toMatch(/invalid_beneficiary/)
    expect(await exact([{ member_id: t.aman, amount_minor: 1199.99 as unknown as number }], 1199)).toMatch(/invalid_allocation/)
    // Payer from another trip, zero / huge amounts.
    expect(await addExpense(RIYA, t.trip, { amount: 100, at: DAY2_DINNER, paidBy: other.riya, among: [t.riya] })).toMatch(/invalid_payer/)
    expect(await addExpense(RIYA, t.trip, { amount: 0, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/invalid_amount/)
    expect(await addExpense(RIYA, t.trip, { amount: 1_000_000_000_001, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/invalid_amount/)
    expect(await addExpense(RIYA, t.trip, { title: '   ', amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/invalid_title/)
  })

  it('the database itself refuses allocations that do not sum to the amount (deferred constraint)', async () => {
    const t = await rajasthan()
    const e = (await addExpense(RIYA, t.trip, { amount: 120000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })) as { id: string }
    // Even the table owner (bypassing RLS) can't break the invariant.
    await expect(db.query('update public.expense_allocations set amount_minor = amount_minor + 1 where expense_id = $1 and member_id = $2', [e.id, t.aman])).rejects.toThrow(/allocation_sum_mismatch/)
    await expect(db.query('delete from public.expense_allocations where expense_id = $1 and member_id = $2', [e.id, t.aman])).rejects.toThrow(/allocation_sum_mismatch/)
    await expect(db.query('update public.expenses set amount_minor = 1 where id = $1', [e.id])).rejects.toThrow(/allocation_sum_mismatch/)
    expect(await allocations(e.id)).toEqual({ [t.aman]: 40000, [t.riya]: 40000, [t.karan]: 40000 })
  })
})

describe('the Rajasthan demo ledger', () => {
  it('matches the expected balances exactly and reconciles', async () => {
    const t = await rajasthan()
    // A: hotel booked weeks ahead, used from Day 1.
    const A = await addExpense(AMAN, t.trip, {
      title: 'Hotel advance', amount: 900000, category: 'stay', at: '2026-12-20T12:00:00+05:30', paidBy: t.aman,
      among: [t.aman, t.riya, t.karan], classification: 'fixed_advance', serviceAt: '2027-01-10T14:00:00+05:30',
    })
    const B = await addExpense(RIYA, t.trip, { title: 'Dinner', amount: 240000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })
    const C = await addExpense(KARAN, t.trip, { title: 'Scooter', amount: 120000, category: 'transport', at: DAY4_NOON, paidBy: t.karan, among: [t.aman, t.riya, t.karan, t.neha] })
    for (const x of [A, B, C]) expect(typeof x).toBe('object')

    const b = await balances(t.trip)
    expect(b[t.aman]).toEqual({ paid: 900000, consumed: 410000, net: 490000 })
    expect(b[t.riya]).toEqual({ paid: 240000, consumed: 410000, net: -170000 })
    expect(b[t.karan]).toEqual({ paid: 120000, consumed: 410000, net: -290000 })
    expect(b[t.neha]).toEqual({ paid: 0, consumed: 30000, net: -30000 })
    const all = Object.values(b)
    expect(all.reduce((s, x) => s + x.net, 0)).toBe(0)
    expect(all.reduce((s, x) => s + x.paid, 0)).toBe(1260000)
    expect(all.reduce((s, x) => s + x.consumed, 0)).toBe(1260000)

    // case 14: a ₹15,000 estimate on a stop changes no actual and no balance.
    const stop = (await liveStops(t.trip))[0]!
    const saved = await call<{ r: { status: string } }>(RIYA, 'select public.update_stop_fields($1, $2::jsonb, $3::jsonb) as r', [
      stop.id, JSON.stringify({ est_cost_minor: 1500000 }), JSON.stringify({ est_cost_minor: null }),
    ])
    expect(saved).toEqual({ r: { status: 'saved' } })
    expect(await balances(t.trip)).toEqual(b)
    const total = Number((await db.query<{ s: string }>('select sum(amount_minor) s from public.expenses where trip_id = $1 and deleted_at is null', [t.trip])).rows[0]!.s)
    expect(total).toBe(1260000)
    expect(await call(RIYA, 'select public.update_stop_fields($1, $2::jsonb, $3::jsonb) as r', [stop.id, JSON.stringify({ est_cost_minor: -5 }), JSON.stringify({ est_cost_minor: 1500000 })])).toMatch(/stops_est_cost_range/)
  })
})

describe('participation eligibility', () => {
  it('case 8 + 11: a late joiner is refused for members; an admin must explicitly override; the window is untouched', async () => {
    const t = await rajasthan()
    const before = (await db.query('select participates_from, participates_until from public.trip_members where id = $1', [t.neha])).rows[0]
    const dinner = { amount: 240000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan, t.neha] }
    expect(await addExpense(RIYA, t.trip, dinner)).toMatch(/beneficiary_not_eligible/)
    expect(await addExpense(AMAN, t.trip, dinner)).toMatch(/override_required/)
    const ok = (await addExpense(AMAN, t.trip, { ...dinner, override: true, reason: 'Neha ordered in for everyone' })) as { id: string }
    const row = await expenseRow(ok.id)
    expect(row.override_by).toBe(t.aman)
    expect(row.override_reason).toBe('Neha ordered in for everyone')
    expect(await allocations(ok.id)).toEqual({ [t.aman]: 60000, [t.riya]: 60000, [t.karan]: 60000, [t.neha]: 60000 })
    // A member may never pass the override flag themselves.
    expect(await addExpense(RIYA, t.trip, { ...dinner, override: true })).toMatch(/beneficiary_not_eligible/)
    const after = (await db.query('select participates_from, participates_until from public.trip_members where id = $1', [t.neha])).rows[0]
    expect(after).toEqual(before)
    // Without Neha nobody needs an override and none is recorded.
    const plain = (await addExpense(AMAN, t.trip, { ...dinner, among: [t.aman, t.riya, t.karan], override: true })) as { id: string }
    expect((await expenseRow(plain.id)).override_by).toBeNull()
  })

  it('case 9: early leaver at the exact cutoff (from <= t < until)', async () => {
    const t = await rajasthan()
    await setWindow(t.karan, '2027-01-10T00:00:00+05:30', '2027-01-14T10:00:00+05:30')
    const base = { amount: 3000, paidBy: t.riya, among: [t.riya, t.karan] }
    expect(typeof (await addExpense(RIYA, t.trip, { ...base, at: '2027-01-14T09:59:00+05:30' }))).toBe('object')
    expect(await addExpense(RIYA, t.trip, { ...base, at: '2027-01-14T10:00:00+05:30' })).toMatch(/beneficiary_not_eligible/)
    // Neha's join instant is inside her window.
    expect(typeof (await addExpense(RIYA, t.trip, { ...base, among: [t.riya, t.neha], at: '2027-01-13T10:00:00+05:30' }))).toBe('object')
  })

  it('case 12: an advance uses the moment of use, never a bypass', async () => {
    const t = await rajasthan()
    const paidEarly = '2026-12-20T12:00:00+05:30'
    const hotel = { amount: 900000, category: 'stay', at: paidEarly, paidBy: t.aman, among: [t.aman, t.riya, t.karan] }
    // As a regular expense on the payment date nobody is travelling yet.
    expect(await addExpense(RIYA, t.trip, hotel)).toMatch(/beneficiary_not_eligible/)
    expect(typeof (await addExpense(RIYA, t.trip, { ...hotel, classification: 'fixed_advance', serviceAt: '2027-01-10T14:00:00+05:30' }))).toBe('object')
    // Service on Day 1: Neha (joins Day 4) is not covered without an admin.
    expect(await addExpense(RIYA, t.trip, { ...hotel, among: [t.riya, t.neha], classification: 'fixed_advance', serviceAt: '2027-01-10T14:00:00+05:30' })).toMatch(/beneficiary_not_eligible/)
    // Whole-trip package (no service date): anyone travelling on the trip dates.
    expect(typeof (await addExpense(RIYA, t.trip, { ...hotel, among: [t.riya, t.neha], classification: 'fixed_advance' }))).toBe('object')
    // …but not someone whose window misses the trip entirely.
    await setWindow(t.karan, '2027-01-01T00:00:00+05:30', '2027-01-05T00:00:00+05:30')
    expect(await addExpense(RIYA, t.trip, { ...hotel, among: [t.riya, t.karan], classification: 'fixed_advance' })).toMatch(/beneficiary_not_eligible/)
    expect(await addExpense(RIYA, t.trip, { ...hotel, serviceAt: '2027-01-10T14:00:00+05:30' })).toMatch(/service_date_only_for_advance/)
  })

  it('case 13: joining, leaving and window edits never touch stored allocations', async () => {
    const t = await rajasthan()
    const e = (await addExpense(RIYA, t.trip, { amount: 240000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })) as { id: string }
    const before = await allocations(e.id)
    await setWindow(t.karan, '2027-01-12T00:00:00+05:30', null) // Karan's dates corrected afterwards
    await setWindow(t.neha, '2027-01-10T00:00:00+05:30', null)
    expect(await allocations(e.id)).toEqual(before)
    expect((await expenseRow(e.id)).version).toBe(1)
  })
})

describe('edit, delete and permissions', () => {
  it('case 15: the recorder or an admin edits with a version check; others are refused', async () => {
    const t = await rajasthan()
    const e = (await addExpense(RIYA, t.trip, { title: 'Dinner', amount: 240000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })) as { id: string; version: number }
    const v2 = await editExpense(RIYA, e.id, 1, { title: 'Dinner at Chokhi Dhani', amount: 300000, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya, t.karan] })
    expect(v2).toEqual({ id: e.id, version: 2 })
    expect(await allocations(e.id)).toEqual({ [t.riya]: 150000, [t.karan]: 150000 })
    // Stale version: refused, nothing overwritten.
    expect(await editExpense(RIYA, e.id, 1, { amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/expense_conflict/)
    // Karan didn't record it and isn't an admin.
    expect(await editExpense(KARAN, e.id, 2, { amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/not_expense_owner/)
    // An outsider learns nothing.
    expect(await editExpense(EVE, e.id, 2, { amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/expense_not_found/)
    // The admin may edit anyone's expense.
    expect(await editExpense(AMAN, e.id, 2, { title: 'Dinner', amount: 300000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })).toEqual({ id: e.id, version: 3 })
    const row = await expenseRow(e.id)
    expect(row.recorded_by).toBe(t.riya) // still Riya's
    expect(await allocations(e.id)).toEqual({ [t.aman]: 100000, [t.riya]: 100000, [t.karan]: 100000 })
  })

  it('an edit keeps beneficiaries already on the expense while its moment is unchanged', async () => {
    const t = await rajasthan()
    const e = (await addExpense(RIYA, t.trip, { amount: 240000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })) as { id: string }
    await setWindow(t.karan, '2027-01-12T00:00:00+05:30', null) // Karan's dates corrected: now "not joined" at the dinner
    expect(typeof (await editExpense(RIYA, e.id, 1, { title: 'Dinner (renamed)', amount: 240000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] }))).toBe('object')
    // Moving the date re-checks everyone.
    expect(await editExpense(RIYA, e.id, 2, { amount: 240000, at: '2027-01-11T21:00:00+05:30', paidBy: t.riya, among: [t.aman, t.riya, t.karan] })).toMatch(/beneficiary_not_eligible/)
  })

  it('case 16: delete is soft, ownership-checked and leaves the ledger consistent', async () => {
    const t = await rajasthan()
    const e = (await addExpense(RIYA, t.trip, { amount: 240000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] })) as { id: string }
    expect(await call(KARAN, 'select public.delete_expense($1, 1)', [e.id])).toMatch(/not_expense_owner/)
    expect(await call(RIYA, 'select public.delete_expense($1, 7)', [e.id])).toMatch(/expense_conflict/)
    expect(typeof (await call(RIYA, 'select public.delete_expense($1, 1)', [e.id]))).toBe('object')
    const row = await expenseRow(e.id)
    expect(row.deleted_at).not.toBeNull()
    expect(Object.keys(await allocations(e.id))).toHaveLength(3) // history kept
    expect(Object.values(await balances(t.trip)).every((b) => b.paid === 0 && b.consumed === 0)).toBe(true)
    expect(await call(RIYA, 'select public.delete_expense($1, 2)', [e.id])).toMatch(/expense_not_found/)
    expect(await editExpense(RIYA, e.id, 2, { amount: 1, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/expense_not_found/)
  })

  it('completed trips reject every expense write', async () => {
    const t = await rajasthan()
    const e = (await addExpense(RIYA, t.trip, { amount: 3000, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })) as { id: string }
    await as(AMAN, () => db.query("select public.close_trip($1, public.trip_ledger_fingerprint($1))", [t.trip]))
    expect(await addExpense(RIYA, t.trip, { amount: 3000, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/trip_completed/)
    expect(await editExpense(AMAN, e.id, 1, { amount: 3000, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })).toMatch(/trip_completed/)
    expect(await call(AMAN, 'select public.delete_expense($1, 1)', [e.id])).toMatch(/trip_completed/)
  })
})

describe('contexts survive route edits', () => {
  it('case 17: deleting a stop keeps its expenses (association + label retained); new expenses need a live stop', async () => {
    const t = await rajasthan()
    const rev = await routeRevision(t.trip)
    const ins = (await call<{ r: { stop_id: string; revision: number } }>(AMAN, "select public.insert_stop($1, $2, 'Amber Fort', 'activity', null, 'exploration') as r", [t.trip, rev])) as { r: { stop_id: string; revision: number } }
    const fort = ins.r.stop_id
    const e = (await addExpense(RIYA, t.trip, { title: 'Tickets', category: 'activities', amount: 60000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan], stopId: fort })) as { id: string }
    expect((await expenseRow(e.id)).context_label).toBe('Amber Fort')
    await as(AMAN, () => db.query('select public.delete_stop($1, $2, $3)', [t.trip, ins.r.revision, fort]))
    const row = await expenseRow(e.id)
    expect(row.deleted_at).toBeNull()
    expect(row.stop_id).toBe(fort)
    expect(row.context_label).toBe('Amber Fort')
    expect(Number((await balances(t.trip))[t.riya]!.paid)).toBe(60000)
    // Editing it still works (the historical association is kept)…
    expect(typeof (await editExpense(RIYA, e.id, 1, { title: 'Fort tickets', amount: 60000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan], stopId: fort }))).toBe('object')
    // …or it can be made general.
    expect(typeof (await editExpense(RIYA, e.id, 2, { title: 'Fort tickets', amount: 60000, at: DAY2_DINNER, paidBy: t.riya, among: [t.aman, t.riya, t.karan] }))).toBe('object')
    expect((await expenseRow(e.id)).stop_id).toBeNull()
    // A deleted stop can't receive new expenses, nor can another trip's stop.
    expect(await addExpense(RIYA, t.trip, { amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya], stopId: fort })).toMatch(/context_not_found/)
    const other = await rajasthan()
    const otherStop = (await liveStops(other.trip))[0]!.id
    expect(await addExpense(RIYA, t.trip, { amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya], stopId: otherStop })).toMatch(/context_not_found/)
    expect(await addExpense(RIYA, t.trip, { amount: 100, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya], stopId: otherStop, legId: (await liveLegs(t.trip))[0]!.id })).toMatch(/invalid_context/)
  })

  it('case 18: inserting a stop on a journey that holds an expense keeps it on one half — never duplicated or lost', async () => {
    const t = await rajasthan()
    const [first] = await liveStops(t.trip)
    const leg = (await liveLegs(t.trip)).find((l) => l.from_stop_id === first!.id)!
    const e = (await addExpense(KARAN, t.trip, { title: 'Train', category: 'transport', amount: 120000, at: DAY2_DINNER, paidBy: t.karan, among: [t.aman, t.riya, t.karan], legId: leg.id })) as { id: string }
    const rev = await routeRevision(t.trip)
    await as(AMAN, () => db.query("select public.insert_stop($1, $2, 'Ajmer', 'transit', null, null, $3, 'first')", [t.trip, rev, first!.id]))
    const legs = await liveLegs(t.trip)
    expect(legs.some((l) => l.id === leg.id)).toBe(true) // the first half keeps the original leg row
    const n = Number((await db.query<{ n: string }>('select count(*) n from public.expenses where trip_id = $1 and deleted_at is null', [t.trip])).rows[0]!.n)
    expect(n).toBe(1)
    expect((await expenseRow(e.id)).leg_id).toBe(leg.id)
    expect((await balances(t.trip))[t.karan]!.paid).toBe(120000)
  })

  it('case 19: a retried / double-submitted create is recorded once (client id)', async () => {
    const t = await rajasthan()
    const id = 'aaaaaaaa-0000-4000-8000-000000000001'
    const input = { amount: 50000, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya, t.karan], id }
    const [a, b] = await Promise.all([addExpense(RIYA, t.trip, input), addExpense(RIYA, t.trip, input)])
    expect(a).toMatchObject({ id })
    expect(b).toMatchObject({ id })
    const n = Number((await db.query<{ n: string }>('select count(*) n from public.expenses where id = $1', [id])).rows[0]!.n)
    expect(n).toBe(1)
    // Someone else reusing the id is refused.
    expect(await addExpense(KARAN, t.trip, { ...input, paidBy: t.karan })).toMatch(/expense_exists/)
    // Two different expenses created back to back both land. (PGlite has one
    // connection, so true parallelism is exercised in the hosted check.)
    await addExpense(RIYA, t.trip, { amount: 1000, at: DAY2_DINNER, paidBy: t.riya, among: [t.riya] })
    await addExpense(KARAN, t.trip, { amount: 2000, at: DAY2_DINNER, paidBy: t.karan, among: [t.karan] })
    const total = Number((await db.query<{ s: string }>('select sum(amount_minor) s from public.expenses where trip_id = $1', [t.trip])).rows[0]!.s)
    expect(total).toBe(53000)
  })
})
