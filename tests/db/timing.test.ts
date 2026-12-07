/**
 * Phase 5 timing tests: date-only precision flags, tentative marker, the new
 * 'in_progress' status, interval validation in the trip timezone, and that
 * ordinary members (not outsiders) can edit schedules with a version guard.
 * Runs the REAL migrations (0001–0005) in PGlite with Supabase roles emulated.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'
const EVE = '44444444-4444-4444-8444-444444444444'

let db: PGlite

async function as<T>(userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${userId ?? ''}', false); set role authenticated;`)
  try {
    return await fn()
  } finally {
    await db.exec('reset role;')
  }
}

type Row = Record<string, unknown> & { id: string; version: number }
interface Route {
  revision: number
  stops: (Row & { name: string; arrival_at: string | null; arrival_time_tbd: boolean; schedule_tentative: boolean; status: string })[]
  legs: (Row & { from_stop_id: string; to_stop_id: string; mode: string; departure_at: string | null; departure_time_tbd: boolean })[]
}

async function route(user: string, trip: string): Promise<Route> {
  return as(user, async () => (await db.query<{ r: Route }>('select public.get_route($1) as r', [trip])).rows[0]!.r)
}

async function newTrip(): Promise<string> {
  const id = await as(ALICE, async () => {
    const r = await db.query<{ t: string }>(`select public.create_trip('Timing trip', 'IIT Patna', 'Manali', '2026-12-15', '2026-12-22') as t`)
    return r.rows[0]!.t
  })
  const code = (await db.query<{ c: string }>('select join_code as c from public.trips where id = $1', [id])).rows[0]!.c
  await as(BOB, () => db.query('select public.join_trip($1)', [code]))
  await as(ALICE, () => db.query('select public.ensure_route($1)', [id]))
  return id
}

/** UPDATE as `user` with a version guard; returns the number of rows changed or the error message. */
async function patch(user: string, table: 'stops' | 'legs', row: Row, set: Record<string, unknown>): Promise<number | string> {
  const cols = Object.keys(set)
  const sql = `update public.${table} set ${cols.map((c, i) => `${c} = $${i + 3}`).join(', ')} where id = $1 and version = $2 returning id`
  try {
    return await as(user, async () => (await db.query(sql, [row.id, row.version, ...cols.map((c) => set[c])])).rows.length)
  } catch (e) {
    return (e as Error).message
  }
}

async function stopRow(id: string): Promise<Row> {
  return (await db.query<Row>('select * from public.stops where id = $1', [id])).rows[0]!
}
async function legRow(id: string): Promise<Row> {
  return (await db.query<Row>('select * from public.legs where id = $1', [id])).rows[0]!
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
      ('${ALICE}', 'alice@example.com', '{"display_name":"Alice"}'),
      ('${BOB}',   'bob@example.com',   '{"display_name":"Bob"}'),
      ('${EVE}',   'eve@example.com',   '{}');
  `)
}, 120_000)

afterAll(async () => {
  await db.close()
})

// Trip timezone is Asia/Kolkata (UTC+05:30). Local midnight of 16 Dec = 2026-12-15T18:30Z.
const D16_MIDNIGHT = '2026-12-15T18:30:00Z'
const D16_1100 = '2026-12-16T05:30:00Z'
const D16_1500 = '2026-12-16T09:30:00Z'
const D16_2200 = '2026-12-16T16:30:00Z'
const D17_1100 = '2026-12-17T05:30:00Z'

describe('stop schedules', () => {
  it('a Member can set arrival/departure, date-only flags, tentative and In progress', async () => {
    const trip = await newTrip()
    const r = await route(ALICE, trip)
    const dest = r.stops[1]!
    expect(await patch(BOB, 'stops', await stopRow(dest.id), {
      arrival_at: D16_1100, departure_at: D16_MIDNIGHT, departure_time_tbd: true, schedule_tentative: true, status: 'in_progress',
    })).toBe(1)
    const after = (await route(BOB, trip)).stops[1]!
    expect(after).toMatchObject({ arrival_time_tbd: false, departure_time_tbd: true, schedule_tentative: true, status: 'in_progress' })
  })

  it('rejects departure before arrival; date-only compares calendar days in the trip timezone', async () => {
    const trip = await newTrip()
    const id = (await route(ALICE, trip)).stops[1]!.id
    // exact: 15:00 arrival, 11:00 departure on the same day -> invalid
    expect(await patch(BOB, 'stops', await stopRow(id), { arrival_at: D16_1500, departure_at: D16_1100 })).toMatch(/invalid_stop_times/)
    // arrival 15:00 exact, departure "16 Dec, time unknown" (stored as local midnight) -> valid, same day
    expect(await patch(BOB, 'stops', await stopRow(id), { arrival_at: D16_1500, departure_at: D16_MIDNIGHT, departure_time_tbd: true })).toBe(1)
    // departure date-only on 15 Dec while arriving 16 Dec -> invalid
    expect(await patch(BOB, 'stops', await stopRow(id), { departure_at: '2026-12-14T18:30:00Z' })).toMatch(/invalid_stop_times/)
  })

  it('a date-only flag needs a value', async () => {
    const trip = await newTrip()
    const id = (await route(ALICE, trip)).stops[1]!.id
    expect(await patch(BOB, 'stops', await stopRow(id), { arrival_time_tbd: true })).toMatch(/stops_arrival_tbd_needs_value/)
  })

  it('rows saved before Phase 5 with a reversed interval can still be renamed', async () => {
    const trip = await newTrip()
    const id = (await route(ALICE, trip)).stops[1]!.id
    await db.exec(`set session_replication_role = replica;
      update public.stops set arrival_at = '${D16_1500}', departure_at = '${D16_1100}' where id = '${id}';
      set session_replication_role = origin;`)
    expect(await patch(BOB, 'stops', await stopRow(id), { notes: 'still editable' })).toBe(1)
  })

  it('outsiders cannot read or change schedules; stale versions change nothing', async () => {
    const trip = await newTrip()
    const id = (await route(ALICE, trip)).stops[1]!.id
    expect(await patch(EVE, 'stops', await stopRow(id), { arrival_at: D16_1100 })).toBe(0)
    const stale = await stopRow(id)
    expect(await patch(ALICE, 'stops', stale, { arrival_at: D16_1100 })).toBe(1)
    expect(await patch(BOB, 'stops', stale, { arrival_at: D16_1500 })).toBe(0)
    expect((await stopRow(id)).arrival_at).toEqual(new Date(D16_1100))
    const seen = await as(EVE, async () => (await db.query('select id from public.stops where trip_id = $1', [trip])).rows.length)
    expect(seen).toBe(0)
  })

  it('timing edits never change the itinerary order or revision', async () => {
    const trip = await newTrip()
    const before = await route(ALICE, trip)
    // Return point scheduled BEFORE the origin: a warning in the UI, never a reorder.
    expect(await patch(BOB, 'stops', await stopRow(before.stops[2]!.id), { arrival_at: '2026-12-10T05:30:00Z' })).toBe(1)
    const after = await route(ALICE, trip)
    expect(after.revision).toBe(before.revision)
    expect(after.stops.map((s) => s.id)).toEqual(before.stops.map((s) => s.id))
  })
})

describe('journey (leg) schedules', () => {
  it('an overnight journey is one leg; arrival before departure is rejected', async () => {
    const trip = await newTrip()
    const r = await route(ALICE, trip)
    const leg = r.legs.find((l) => l.from_stop_id === r.stops[0]!.id)!
    expect(await patch(BOB, 'legs', await legRow(leg.id), { departure_at: D16_2200, arrival_at: D17_1100, mode: 'car' })).toBe(1)
    expect((await route(ALICE, trip)).legs).toHaveLength(2) // no midnight split
    expect(await patch(BOB, 'legs', await legRow(leg.id), { arrival_at: D16_1100 })).toMatch(/invalid_leg_times/)
    // date-only arrival on the departure day is fine
    expect(await patch(BOB, 'legs', await legRow(leg.id), { arrival_at: D16_MIDNIGHT, arrival_time_tbd: true })).toBe(1)
  })

  it('inserting a stop on a timed leg keeps its times and precision on the chosen half', async () => {
    const trip = await newTrip()
    const r = await route(ALICE, trip)
    const leg = r.legs.find((l) => l.from_stop_id === r.stops[0]!.id)!
    expect(await patch(BOB, 'legs', await legRow(leg.id), { departure_at: D16_MIDNIGHT, departure_time_tbd: true, mode: 'train' })).toBe(1)
    await as(BOB, () =>
      db.query(`select public.insert_stop($1, $2, 'Delhi', 'transit', null, null, $3, 'second')`, [trip, r.revision, r.stops[0]!.id]),
    )
    const kept = (await route(ALICE, trip)).legs.find((l) => l.id === leg.id)!
    expect(kept).toMatchObject({ mode: 'train', departure_time_tbd: true })
    expect(kept.from_stop_id).not.toBe(r.stops[0]!.id)
  })
})
