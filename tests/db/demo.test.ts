/**
 * Migration 0011: create_demo_trip() builds "Manali Diaries (demo)" for the
 * caller only, through the same validated RPCs as the UI. Runs the REAL
 * migrations in PGlite with the Supabase roles emulated.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const AMAN = '11111111-1111-4111-8111-111111111111'
const EVE = '44444444-4444-4444-8444-444444444444'
const ZED = '55555555-5555-4555-8555-555555555555'
const COMPANIONS = [
  ['a1111111-1111-4111-8111-111111111111', 'demo-riya@tripsplit.invalid', 'Riya (demo)'],
  ['a2222222-2222-4222-8222-222222222222', 'demo-karan@tripsplit.invalid', 'Karan (demo)'],
  ['a3333333-3333-4333-8333-333333333333', 'demo-neha@tripsplit.invalid', 'Neha (demo)'],
] as const

let db: PGlite

async function as<T>(userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${userId ?? ''}', false); set role ${userId ? 'authenticated' : 'anon'};`)
  try {
    return await fn()
  } finally {
    await db.exec('reset role;')
  }
}

async function createDemo(user: string | null): Promise<string> {
  try {
    return await as(user, async () => (await db.query<{ t: string }>('select public.create_demo_trip() as t')).rows[0]!.t)
  } catch (e) {
    return (e as Error).message
  }
}

const q = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows

beforeAll(async () => {
  db = new PGlite()
  await db.exec(readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), 'supabase-shim.sql'), 'utf8'))
  const dir = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'))
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${AMAN}', 'aman@example.com', '{"display_name":"Aman"}'),
      ('${EVE}',  'eve@example.com',  '{"display_name":"Eve"}'),
      ('${ZED}',  'zed@example.com',  '{"display_name":"Zed"}');
  `)
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('create_demo_trip', () => {
  it('refuses with demo_unavailable until the companion accounts exist, and refuses anon', async () => {
    expect(await createDemo(AMAN)).toMatch(/demo_unavailable/)
    for (const [id, email, name] of COMPANIONS) {
      await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, jsonb_build_object('display_name', $3::text))`, [id, email, name])
    }
    expect(await createDemo(null)).toMatch(/permission denied|not_authenticated/)
  })

  it('builds a complete ongoing trip owned by the caller', async () => {
    const trip = await createDemo(AMAN)
    expect(trip).toMatch(/^[0-9a-f-]{36}$/)

    const [t] = await q<{ name: string; status: string; started_at: string | null; budget_minor: string; created_by: string }>(
      'select name, status::text, started_at, budget_minor::text, created_by from public.trips where id = $1',
      [trip],
    )
    expect(t).toMatchObject({ name: 'Manali Diaries (demo)', status: 'ongoing', budget_minor: '9000000', created_by: AMAN })
    expect(t!.started_at).not.toBeNull()

    const members = await q<{ user_id: string; role: string; until: string | null; join_stop: string | null; leave_stop: string | null }>(
      `select user_id, role::text, participates_until as until, join_stop_id as join_stop, leave_stop_id as leave_stop
       from public.trip_members where trip_id = $1 order by joined_at, id`,
      [trip],
    )
    expect(members.map((m) => [m.user_id, m.role])).toEqual([[AMAN, 'admin'], ...COMPANIONS.map(([id]) => [id, 'member'])])
    expect(members[2]!.until).not.toBeNull() // Karan leaves early
    expect(members[2]!.leave_stop).not.toBeNull()
    expect(members[3]!.join_stop).not.toBeNull() // Neha joins late

    // Route is valid and readable through the normal RPC.
    const route = await as(AMAN, async () => (await db.query<{ r: { stops: { name: string; status: string; group_id: string | null; section: string }[]; groups: unknown[]; legs: { mode: string }[] } }>('select public.get_route($1) as r', [trip])).rows[0]!.r)
    expect(route.stops).toHaveLength(15)
    expect(route.groups).toHaveLength(2)
    expect(route.stops.filter((s) => s.status === 'skipped').map((s) => s.name)).toEqual(['Rohtang Pass'])
    expect(route.stops.filter((s) => s.section === 'return').length).toBeGreaterThanOrEqual(3)
    const modes = new Set(route.legs.map((l) => l.mode))
    for (const m of ['train', 'car', 'metro', 'walk', 'bike', 'bus', 'flight', 'unspecified']) expect(modes.has(m)).toBe(true)

    // Money: every expense's allocations sum to its amount; balances net to zero.
    const exps = await q<{ amount: string; alloc: string; classification: string; split: string }>(
      `select e.amount_minor::text as amount, sum(a.amount_minor)::text as alloc, e.classification::text, e.split_method::text as split
       from public.expenses e join public.expense_allocations a on a.expense_id = e.id
       where e.trip_id = $1 and e.deleted_at is null group by e.id`,
      [trip],
    )
    expect(exps).toHaveLength(13)
    for (const e of exps) expect(e.alloc).toBe(e.amount)
    expect(exps.some((e) => e.classification === 'fixed_advance' && e.split === 'exact')).toBe(true)
    const [net] = await q<{ s: string }>(
      `select (select coalesce(sum(amount_minor), 0) from public.expenses where trip_id = $1 and deleted_at is null)
            - (select coalesce(sum(a.amount_minor), 0) from public.expense_allocations a join public.expenses e on e.id = a.expense_id
               where e.trip_id = $1 and e.deleted_at is null) as s`,
      [trip],
    )
    expect(net!.s).toBe('0')

    // Estimates exist on upcoming items but are not expenses.
    const [est] = await q<{ n: number }>(
      `select (select count(*) from public.stops where trip_id = $1 and est_cost_minor is not null)
            + (select count(*) from public.legs where trip_id = $1 and est_cost_minor is not null) as n`,
      [trip],
    )
    expect(Number(est!.n)).toBeGreaterThanOrEqual(4)
  })

  it('each caller gets a private copy; other users cannot read it', async () => {
    const mine = await createDemo(EVE)
    expect(mine).toMatch(/^[0-9a-f-]{36}$/)
    const amanSees = await as(AMAN, () => q<{ id: string }>('select id from public.trips where id = $1', [mine]))
    expect(amanSees).toHaveLength(0)
    const zedSees = await as(ZED, () => q<{ id: string }>('select id from public.expenses where trip_id = $1', [mine]))
    expect(zedSees).toHaveLength(0)
    const eveSees = await as(EVE, () => q<{ id: string }>('select id from public.expenses where trip_id = $1', [mine]))
    expect(eveSees).toHaveLength(13)
  })

  it('limits a user to three demo copies', async () => {
    expect(await createDemo(ZED)).toMatch(/^[0-9a-f-]{36}$/)
    expect(await createDemo(ZED)).toMatch(/^[0-9a-f-]{36}$/)
    expect(await createDemo(ZED)).toMatch(/^[0-9a-f-]{36}$/)
    expect(await createDemo(ZED)).toMatch(/demo_limit/)
  })

  it('the private helper is not callable by clients', async () => {
    const r = await as(AMAN, async () => {
      try {
        await db.query(`select public.demo_stop(gen_random_uuid(), 'x', 'activity', null, 'exploration', gen_random_uuid())`)
        return 'ok'
      } catch (e) {
        return (e as Error).message
      }
    })
    expect(r).toMatch(/permission denied/)
  })
})

describe('verify_security.sql with the demo companions present', () => {
  it('runs the demo checks (118) and still passes, leaving no data behind', async () => {
    const before = await q<{ n: number }>('select count(*)::int as n from public.trips')
    await db.exec(readFileSync(fileURLToPath(new URL('../../supabase/tests/verify_security.sql', import.meta.url)), 'utf8'))
    const after = await q<{ n: number }>('select count(*)::int as n from public.trips')
    expect(after[0]!.n).toBe(before[0]!.n)
  })
})
