/**
 * Phase 3 route/itinerary tests: stops, legs, layout, structural RPCs, RLS and
 * concurrency control. Runs the REAL migrations in PGlite with Supabase roles
 * emulated (see rls.test.ts). PGlite is single-connection, so "concurrent"
 * edits are modelled as two clients holding the same (stale) revision; true
 * parallel calls are exercised against the hosted project (PROGRESS.md).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'
const CARA = '33333333-3333-4333-8333-333333333333'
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

async function newTrip(userId = ALICE, joiners: string[] = [BOB]): Promise<string> {
  const id = await as(userId, async () => {
    const r = await db.query<{ t: string }>(
      `select public.create_trip('Route trip', 'Patna', 'Manali', '2026-12-01', '2026-12-09') as t`,
    )
    return r.rows[0]!.t
  })
  const code = (await db.query<{ c: string }>('select join_code as c from public.trips where id = $1', [id])).rows[0]!.c
  for (const j of joiners) await as(j, () => db.query('select public.join_trip($1)', [code]))
  return id
}

interface StopRow {
  id: string
  name: string
  section: string
  anchor: string | null
  order_key: string
  node_type: string
  version: number
}
interface LegRow {
  id: string
  from_stop_id: string
  to_stop_id: string
  mode: string
  notes: string | null
}
interface Route {
  revision: number
  initialized: boolean
  stops: StopRow[]
  legs: LegRow[]
  layout: { stop_id: string; dx: number; dy: number }[]
}

async function route(user: string, trip: string): Promise<Route> {
  return as(user, async () => {
    const r = await db.query<{ r: Route }>('select public.get_route($1) as r', [trip])
    return r.rows[0]!.r
  })
}

async function ensure(user: string, trip: string): Promise<Route> {
  await as(user, () => db.query('select public.ensure_route($1)', [trip]))
  return route(user, trip)
}

async function insertStop(
  user: string,
  trip: string,
  rev: number,
  name: string,
  opts: { after?: string | null; section?: string | null; type?: string; keep?: 'first' | 'second' } = {},
): Promise<{ stop_id: string; revision: number }> {
  return as(user, async () => {
    const r = await db.query<{ r: { stop_id: string; revision: number } }>(
      `select public.insert_stop($1, $2, $3, $4::public.stop_type, null, $5::public.route_section, $6, $7) as r`,
      [trip, rev, name, opts.type ?? 'activity', opts.section ?? null, opts.after ?? null, opts.keep ?? 'first'],
    )
    return r.rows[0]!.r
  })
}

const names = (r: Route) => r.stops.map((s) => s.name)

/** Every consecutive pair of stops has exactly one live leg, in order. */
function expectValidChain(r: Route) {
  expect(r.legs).toHaveLength(r.stops.length - 1)
  for (let i = 0; i < r.stops.length - 1; i++) {
    const hits = r.legs.filter((l) => l.from_stop_id === r.stops[i]!.id && l.to_stop_id === r.stops[i + 1]!.id)
    expect(hits).toHaveLength(1)
  }
  const sections = ['departure', 'exploration', 'return']
  for (let i = 1; i < r.stops.length; i++) {
    expect(sections.indexOf(r.stops[i]!.section)).toBeGreaterThanOrEqual(sections.indexOf(r.stops[i - 1]!.section))
  }
  const keys = r.stops.map((s) => s.order_key)
  const sorted = [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  expect(keys).toEqual(sorted)
  expect(new Set(keys).size).toBe(keys.length)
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
      ('${CARA}',  'cara@example.com',  '{}'),
      ('${EVE}',   'eve@example.com',   '{}');
  `)
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('fractional order keys', () => {
  const between = async (a: string | null, b: string | null) =>
    (await db.query<{ k: string }>('select public.route_key_between($1, $2) as k', [a, b])).rows[0]!.k

  it('always produce a key strictly between the neighbours (repeated bisection)', async () => {
    let lo = await between(null, null)
    let hi = await between(lo, null)
    for (let i = 0; i < 150; i++) {
      const mid = await between(lo, hi)
      expect(lo < mid && mid < hi).toBe(true)
      expect(mid.endsWith('0')).toBe(false)
      // alternate which side we keep so keys grow in both directions
      if (i % 2 === 0) hi = mid
      else lo = mid
    }
  })

  it('supports prepending and appending many times', async () => {
    let first = await between(null, null)
    let last = first
    for (let i = 0; i < 80; i++) {
      const before = await between(null, first)
      expect(before < first).toBe(true)
      first = before
      const after = await between(last, null)
      expect(after > last).toBe(true)
      last = after
    }
  })

  it('rejects inverted or malformed input', async () => {
    await expect(between('b', 'a')).rejects.toThrow(/invalid_key_order/)
    await expect(between('a0', null)).rejects.toThrow(/invalid_key/)
  })
})

describe('initial itinerary (ensure_route)', () => {
  it('creates Origin -> Destination -> Return with unspecified legs, no invented data', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    expect(names(r)).toEqual(['Patna', 'Manali', 'Patna'])
    expect(r.stops.map((s) => s.section)).toEqual(['departure', 'exploration', 'return'])
    expect(r.stops.map((s) => s.anchor)).toEqual(['origin', 'destination', 'return'])
    expect(r.legs.map((l) => l.mode)).toEqual(['unspecified', 'unspecified'])
    expect(r.revision).toBe(1)
    expectValidChain(r)
  })

  it('is idempotent and safe to call repeatedly or from several members', async () => {
    const trip = await newTrip()
    const a = await ensure(ALICE, trip)
    await ensure(BOB, trip)
    await ensure(ALICE, trip)
    const b = await route(BOB, trip)
    expect(b.stops.map((s) => s.id)).toEqual(a.stops.map((s) => s.id))
    expect(b.legs).toHaveLength(2)
    const count = await db.query<{ n: number }>('select count(*)::int as n from public.stops where trip_id = $1', [trip])
    expect(count.rows[0]!.n).toBe(3)
  })

  it('reports an uninitialised route before first open, and denies non-members', async () => {
    const trip = await newTrip()
    expect((await route(ALICE, trip)).initialized).toBe(false)
    await as(EVE, async () => {
      await expect(db.query('select public.ensure_route($1)', [trip])).rejects.toThrow(/not_trip_member/)
      await expect(db.query('select public.get_route($1)', [trip])).rejects.toThrow(/not_trip_member/)
    })
    expect(await db.query('select 1 from public.stops where trip_id = $1', [trip])).toHaveProperty('rows.length', 0)
  })

  it('uses a configured return destination for the third stop', async () => {
    const trip = await as(ALICE, async () => {
      const r = await db.query<{ t: string }>(
        `select public.create_trip('X', 'Patna', 'Goa', '2026-12-01', '2026-12-05', 'INR', 'Asia/Kolkata', 'Kolkata') as t`,
      )
      return r.rows[0]!.t
    })
    expect(names(await ensure(ALICE, trip))).toEqual(['Patna', 'Goa', 'Kolkata'])
  })
})

describe('insert_stop', () => {
  it('turns A -> B into A -> X -> B with two independent legs', async () => {
    const trip = await newTrip()
    const r0 = await ensure(ALICE, trip)
    const res = await insertStop(BOB, trip, r0.revision, 'Delhi', { after: r0.stops[0]!.id, type: 'transit' })
    expect(res.revision).toBe(r0.revision + 1)
    const r1 = await route(ALICE, trip)
    expect(names(r1)).toEqual(['Patna', 'Delhi', 'Manali', 'Patna'])
    expect(r1.stops[1]!.node_type).toBe('transit')
    expectValidChain(r1)
    // the two new legs take modes independently
    const [l1, l2] = [r1.legs.find((l) => l.from_stop_id === r1.stops[0]!.id)!, r1.legs.find((l) => l.from_stop_id === r1.stops[1]!.id)!]
    await as(BOB, () => db.query("update public.legs set mode = 'train' where id = $1", [l1.id]))
    await as(ALICE, () => db.query("update public.legs set mode = 'flight' where id = $1", [l2.id]))
    const r2 = await route(BOB, trip)
    expect(r2.legs.find((l) => l.id === l1.id)!.mode).toBe('train')
    expect(r2.legs.find((l) => l.id === l2.id)!.mode).toBe('flight')
  })

  it('keeps the existing leg info on the half the user chooses, never discarding it', async () => {
    for (const keep of ['first', 'second'] as const) {
      const trip = await newTrip()
      const r0 = await ensure(ALICE, trip)
      const original = r0.legs.find((l) => l.from_stop_id === r0.stops[0]!.id)!
      await as(ALICE, () => db.query("update public.legs set mode = 'train', notes = '12345 Express' where id = $1", [original.id]))
      await insertStop(ALICE, trip, r0.revision, 'Delhi', { after: r0.stops[0]!.id, keep })
      const r1 = await route(ALICE, trip)
      expectValidChain(r1)
      const withInfo = r1.legs.filter((l) => l.notes === '12345 Express')
      expect(withInfo).toHaveLength(1)
      expect(withInfo[0]!.id).toBe(original.id)
      expect(withInfo[0]!.mode).toBe('train')
      const delhi = r1.stops[1]!.id
      if (keep === 'first') expect(withInfo[0]!.to_stop_id).toBe(delhi)
      else expect(withInfo[0]!.from_stop_id).toBe(delhi)
      const other = r1.legs.filter((l) => l.id !== original.id && (l.from_stop_id === delhi || l.to_stop_id === delhi))
      expect(other).toHaveLength(1)
      expect(other[0]!.mode).toBe('unspecified')
    }
  })

  it('appends to the end of a chosen section (return stops go before the return endpoint)', async () => {
    const trip = await newTrip()
    let r = await ensure(ALICE, trip)
    let rev = r.revision
    rev = (await insertStop(ALICE, trip, rev, 'Hotel', { section: 'exploration', type: 'accommodation' })).revision
    rev = (await insertStop(ALICE, trip, rev, 'Tea stop', { section: 'return' })).revision
    rev = (await insertStop(ALICE, trip, rev, 'Dhaba', { section: 'return' })).revision
    rev = (await insertStop(ALICE, trip, rev, 'Layover', { section: 'departure' })).revision
    r = await route(ALICE, trip)
    expect(names(r)).toEqual(['Patna', 'Layover', 'Manali', 'Hotel', 'Tea stop', 'Dhaba', 'Patna'])
    expect(r.stops.map((s) => s.section)).toEqual([
      'departure', 'departure', 'exploration', 'exploration', 'return', 'return', 'return',
    ])
    expect(r.stops.at(-1)!.anchor).toBe('return')
    expectValidChain(r)
    expect(r.revision).toBe(rev)
  })

  it('validates section and position against the neighbours', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    // between origin (departure) and destination (exploration): return is impossible
    await expect(insertStop(ALICE, trip, r.revision, 'X', { after: r.stops[0]!.id, section: 'return' })).rejects.toThrow(/invalid_section/)
    // boundary insert may pick either neighbour's section
    await insertStop(ALICE, trip, r.revision, 'Y', { after: r.stops[0]!.id, section: 'exploration' })
    // nothing can follow the return endpoint
    const r2 = await route(ALICE, trip)
    await expect(insertStop(ALICE, trip, r2.revision, 'Z', { after: r2.stops.at(-1)!.id })).rejects.toThrow(/invalid_position/)
    await expect(insertStop(ALICE, trip, r2.revision, '   ', { section: 'exploration' })).rejects.toThrow(/invalid_name/)
    await expect(insertStop(ALICE, trip, r2.revision, 'Q', { section: null })).rejects.toThrow(/invalid_section/)
  })

  it('allows the same place to appear more than once as separate stops', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    const a = await insertStop(ALICE, trip, r.revision, 'Delhi', { section: 'departure' })
    const b = await insertStop(ALICE, trip, a.revision, 'Delhi', { section: 'exploration' })
    expect(a.stop_id).not.toBe(b.stop_id)
    expect(names(await route(ALICE, trip)).filter((n) => n === 'Delhi')).toHaveLength(2)
  })

  it('rejects a stale revision and a missing route, changing nothing', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    await insertStop(ALICE, trip, r.revision, 'First', { section: 'exploration' })
    // Bob still holds the old revision
    await expect(insertStop(BOB, trip, r.revision, 'Second', { section: 'exploration' })).rejects.toThrow(/route_conflict/)
    const after = await route(BOB, trip)
    expect(names(after)).toEqual(['Patna', 'Manali', 'First', 'Patna'])
    // retry on the fresh revision works and nothing is lost or duplicated
    await insertStop(BOB, trip, after.revision, 'Second', { section: 'exploration' })
    expect(names(await route(BOB, trip))).toEqual(['Patna', 'Manali', 'First', 'Second', 'Patna'])
    const t2 = await newTrip()
    await expect(insertStop(ALICE, t2, 1, 'X', { section: 'exploration' })).rejects.toThrow(/route_not_initialized/)
    await expect(
      as(ALICE, () => db.query("select public.insert_stop($1, null, 'x', 'activity', null, 'exploration')", [trip])),
    ).rejects.toThrow(/route_conflict/)
  })
})

describe('delete_stop', () => {
  async function seeded() {
    const trip = await newTrip()
    const r0 = await ensure(ALICE, trip)
    const x = await insertStop(ALICE, trip, r0.revision, 'Delhi', { after: r0.stops[0]!.id })
    return { trip, x, r: await route(ALICE, trip) }
  }
  const del = (user: string, trip: string, rev: number, id: string) =>
    as(user, () => db.query('select public.delete_stop($1, $2, $3)', [trip, rev, id]))

  it('merges A -> X -> B into a fresh unspecified A -> B and keeps the old rows', async () => {
    const { trip, x, r } = await seeded()
    await as(ALICE, () => db.query("update public.legs set mode = 'train' where from_stop_id = $1", [x.stop_id]))
    await del(BOB, trip, x.revision, x.stop_id)
    const after = await route(ALICE, trip)
    expect(names(after)).toEqual(['Patna', 'Manali', 'Patna'])
    expect(after.legs.every((l) => l.mode === 'unspecified')).toBe(true)
    expectValidChain(after)
    // the merged leg is a brand-new row, not one of the old ones
    for (const l of after.legs) expect(r.legs.some((o) => o.id === l.id && o.from_stop_id === l.from_stop_id && o.to_stop_id === l.to_stop_id)).toBe(l.from_stop_id === r.stops[2]!.id)
    const rows = await db.query<{ n: number }>(
      'select count(*)::int as n from public.legs where trip_id = $1 and deleted_at is not null', [trip])
    expect(rows.rows[0]!.n).toBe(2)
    const stop = await db.query<{ deleted_at: string | null }>('select deleted_at from public.stops where id = $1', [x.stop_id])
    expect(stop.rows[0]!.deleted_at).not.toBeNull()
  })

  it('protects origin, destination and return endpoints', async () => {
    const { trip, x, r } = await seeded()
    const rev = x.revision
    for (const s of [r.stops[0]!, r.stops.at(-1)!, r.stops.find((s) => s.anchor === 'destination')!]) {
      await expect(del(ALICE, trip, rev, s.id)).rejects.toThrow(/anchor_protected/)
    }
    expect((await route(ALICE, trip)).revision).toBe(rev)
  })

  it('rejects stale revisions, unknown stops and non-members', async () => {
    const { trip, x } = await seeded()
    await expect(del(ALICE, trip, x.revision - 1, x.stop_id)).rejects.toThrow(/route_conflict/)
    await expect(del(ALICE, trip, x.revision, '99999999-9999-4999-8999-999999999999')).rejects.toThrow(/stop_not_found/)
    await expect(del(EVE, trip, x.revision, x.stop_id)).rejects.toThrow(/not_trip_member/)
    await del(ALICE, trip, x.revision, x.stop_id)
    // already gone: a second delete with the new revision cannot succeed
    await expect(del(BOB, trip, x.revision + 1, x.stop_id)).rejects.toThrow(/stop_not_found/)
  })
})

describe('move_stop and set_stop_section', () => {
  const move = (user: string, trip: string, rev: number, id: string, dir: string) =>
    as(user, () => db.query('select public.move_stop($1, $2, $3, $4)', [trip, rev, id, dir]))
  const setSection = (user: string, trip: string, rev: number, id: string, section: string) =>
    as(user, () => db.query('select public.set_stop_section($1, $2, $3, $4::public.route_section)', [trip, rev, id, section]))

  async function seeded() {
    const trip = await newTrip()
    const r0 = await ensure(ALICE, trip)
    let rev = r0.revision
    rev = (await insertStop(ALICE, trip, rev, 'A', { section: 'departure' })).revision
    rev = (await insertStop(ALICE, trip, rev, 'B', { section: 'departure' })).revision
    await insertStop(ALICE, trip, rev, 'C', { section: 'exploration' })
    const r = await route(ALICE, trip)
    return { trip, r }
  }

  it('swaps neighbours, keeps every leg (id, mode, notes) and the chain valid', async () => {
    const { trip, r } = await seeded()
    expect(names(r)).toEqual(['Patna', 'A', 'B', 'Manali', 'C', 'Patna'])
    const legByPair = new Map(r.legs.map((l) => [`${l.from_stop_id}>${l.to_stop_id}`, l]))
    const [, a, b] = r.stops
    const mid = legByPair.get(`${a!.id}>${b!.id}`)!
    await as(ALICE, () => db.query("update public.legs set mode = 'bus', notes = 'night bus' where id = $1", [mid.id]))
    await move(BOB, trip, r.revision, b!.id, 'earlier')
    const after = await route(ALICE, trip)
    expect(names(after)).toEqual(['Patna', 'B', 'A', 'Manali', 'C', 'Patna'])
    expectValidChain(after)
    const ids = new Set(after.legs.map((l) => l.id))
    for (const l of r.legs) expect(ids.has(l.id)).toBe(true)
    const kept = after.legs.find((l) => l.id === mid.id)!
    expect(kept.mode).toBe('bus')
    expect(kept.notes).toBe('night bus')
    // moving the same stop "later" restores the original order
    await move(ALICE, trip, after.revision, b!.id, 'later')
    expect(names(await route(ALICE, trip))).toEqual(['Patna', 'A', 'B', 'Manali', 'C', 'Patna'])
  })

  it('moving across a section boundary adopts the neighbour\'s section', async () => {
    const { trip, r } = await seeded()
    const b = r.stops.find((s) => s.name === 'B')!
    // B (departure) later past the destination anchor (exploration)
    await move(ALICE, trip, r.revision, b.id, 'later')
    const after = await route(ALICE, trip)
    expect(names(after)).toEqual(['Patna', 'A', 'Manali', 'B', 'C', 'Patna'])
    expect(after.stops.find((s) => s.name === 'B')!.section).toBe('exploration')
    expectValidChain(after)
  })

  it('never displaces origin/return and never moves anchors', async () => {
    const { trip, r } = await seeded()
    const a = r.stops.find((s) => s.name === 'A')!
    const c = r.stops.find((s) => s.name === 'C')!
    await expect(move(ALICE, trip, r.revision, a.id, 'earlier')).rejects.toThrow(/move_blocked/)
    await expect(move(ALICE, trip, r.revision, c.id, 'later')).rejects.toThrow(/move_blocked/)
    await expect(move(ALICE, trip, r.revision, r.stops[0]!.id, 'later')).rejects.toThrow(/anchor_protected/)
    await expect(move(ALICE, trip, r.revision, a.id, 'sideways')).rejects.toThrow(/invalid_direction/)
    await expect(move(ALICE, trip, r.revision - 1, a.id, 'later')).rejects.toThrow(/route_conflict/)
    expect(names(await route(ALICE, trip))).toEqual(names(r))
  })

  it('set_stop_section only allows monotonic sections', async () => {
    const { trip, r } = await seeded()
    const b = r.stops.find((s) => s.name === 'B')!
    const a = r.stops.find((s) => s.name === 'A')!
    await setSection(ALICE, trip, r.revision, b.id, 'exploration') // next is destination (exploration)
    const after = await route(ALICE, trip)
    expect(after.stops.find((s) => s.name === 'B')!.section).toBe('exploration')
    expectValidChain(after)
    // A (departure) now precedes an exploration stop: moving it to return would break order
    await expect(setSection(ALICE, trip, after.revision, a.id, 'return')).rejects.toThrow(/invalid_section/)
    const c = after.stops.find((s) => s.name === 'C')!
    await expect(setSection(ALICE, trip, after.revision, c.id, 'departure')).rejects.toThrow(/invalid_section/)
    await expect(setSection(ALICE, trip, after.revision, r.stops[0]!.id, 'return')).rejects.toThrow(/anchor_protected/)
  })
})

describe('field edits, RLS and authorisation', () => {
  it('members and admins edit fields granularly; version increments; other columns untouched', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    const stop = r.stops[1]!
    const res = await as(BOB, () =>
      db.query("update public.stops set name = 'Manali Town', notes = 'cold!' where id = $1 and version = $2", [stop.id, stop.version]))
    expect(res.affectedRows).toBe(1)
    // stale optimistic update affects nothing
    const stale = await as(ALICE, () =>
      db.query("update public.stops set notes = 'overwrite' where id = $1 and version = $2", [stop.id, stop.version]))
    expect(stale.affectedRows).toBe(0)
    const after = await route(ALICE, trip)
    expect(after.stops[1]!.version).toBe(stop.version + 1)
    expect(after.stops[1]!.order_key).toBe(stop.order_key)
    expect(after.revision).toBe(r.revision) // field edits do not bump the route revision
  })

  it('clients cannot touch structural columns, insert or hard-delete', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    const s = r.stops[1]!
    await as(BOB, async () => {
      for (const col of ["section = 'return'", "order_key = 'zzz'", 'deleted_at = now()', "anchor = null", `trip_id = '${trip}'`]) {
        await expect(db.query(`update public.stops set ${col} where id = $1`, [s.id])).rejects.toThrow(/permission denied/)
      }
      await expect(db.query('update public.legs set to_stop_id = from_stop_id where id = $1', [r.legs[0]!.id])).rejects.toThrow(/permission denied/)
      await expect(db.query('delete from public.stops where id = $1', [s.id])).rejects.toThrow(/permission denied/)
      await expect(
        db.query("insert into public.stops (trip_id, name, section, order_key) values ($1, 'x', 'departure', 'a')", [trip]),
      ).rejects.toThrow(/permission denied/)
      await expect(db.query('insert into public.stop_layout (stop_id, trip_id) values ($1, $2)', [s.id, trip])).rejects.toThrow(/permission denied/)
      await expect(db.query('update public.trip_routes set revision = 99 where trip_id = $1', [trip])).rejects.toThrow(/permission denied/)
    })
  })

  it('non-members can read and write nothing, in any table or RPC', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    await as(EVE, async () => {
      for (const t of ['stops', 'legs', 'stop_layout', 'trip_routes']) {
        const rows = await db.query(`select 1 from public.${t}`)
        expect(rows.rows).toHaveLength(0)
      }
      const upd = await db.query("update public.stops set name = 'pwn' where id = $1", [r.stops[1]!.id])
      expect(upd.affectedRows).toBe(0)
      const updLeg = await db.query("update public.legs set mode = 'car' where id = $1", [r.legs[0]!.id])
      expect(updLeg.affectedRows).toBe(0)
      await expect(db.query("select public.set_stop_positions($1, '[]')", [trip])).rejects.toThrow(/not_trip_member/)
      await expect(db.query('select public.reset_layout($1)', [trip])).rejects.toThrow(/not_trip_member/)
      await expect(
        db.query('select public.move_stop($1, $2, $3, $4)', [trip, r.revision, r.stops[1]!.id, 'earlier']),
      ).rejects.toThrow(/not_trip_member/)
    })
    expect(names(await route(ALICE, trip))).toEqual(['Patna', 'Manali', 'Patna'])
  })

  it('a member of trip A cannot read or edit trip B (cross-tenant)', async () => {
    const tripA = await newTrip(ALICE, [])
    const tripB = await newTrip(CARA, [])
    await ensure(ALICE, tripA)
    const rb = await ensure(CARA, tripB)
    await as(ALICE, async () => {
      const rows = await db.query('select id from public.stops where trip_id = $1', [tripB])
      expect(rows.rows).toHaveLength(0)
      await expect(db.query('select public.get_route($1)', [tripB])).rejects.toThrow(/not_trip_member/)
      await expect(
        db.query("select public.insert_stop($1, $2, 'x', 'activity', null, 'exploration')", [tripB, rb.revision]),
      ).rejects.toThrow(/not_trip_member/)
      // using A's own trip id with B's stop id must not reach B's stop
      await expect(
        db.query('select public.delete_stop($1, 1, $2)', [tripA, rb.stops[1]!.id]),
      ).rejects.toThrow(/stop_not_found/)
    })
  })

  it('database constraints prevent cross-trip legs and layout rows', async () => {
    const t1 = await newTrip(ALICE, [])
    const t2 = await newTrip(CARA, [])
    const r1 = await ensure(ALICE, t1)
    const r2 = await ensure(CARA, t2)
    await expect(
      db.query('insert into public.legs (trip_id, from_stop_id, to_stop_id, deleted_at) values ($1, $2, $3, now())', [t1, r1.stops[0]!.id, r2.stops[0]!.id]),
    ).rejects.toThrow(/foreign key/)
    await expect(
      db.query('insert into public.legs (trip_id, from_stop_id, to_stop_id, deleted_at) values ($1, $2, $3, now())', [t1, r2.stops[0]!.id, r1.stops[0]!.id]),
    ).rejects.toThrow(/foreign key/)
    await expect(
      db.query('insert into public.stop_layout (stop_id, trip_id) values ($1, $2)', [r2.stops[0]!.id, t1]),
    ).rejects.toThrow(/foreign key/)
    await expect(
      db.query('insert into public.legs (trip_id, from_stop_id, to_stop_id) values ($1, $2, $2)', [t1, r1.stops[0]!.id]),
    ).rejects.toThrow(/legs_distinct_stops/)
    // a stop already has an outgoing live leg: a second one is refused
    await expect(
      db.query('insert into public.legs (trip_id, from_stop_id, to_stop_id) values ($1, $2, $3)', [t1, r1.stops[0]!.id, r1.stops[2]!.id]),
    ).rejects.toThrow(/duplicate key/)
  })

  it('left members can read but not edit; completed trips are frozen', async () => {
    const trip = await newTrip(ALICE, [BOB, CARA])
    const r = await ensure(ALICE, trip)
    const bob = (await db.query<{ id: string }>('select id from public.trip_members where trip_id = $1 and user_id = $2', [trip, BOB])).rows[0]!.id
    await as(ALICE, () => db.query("select public.set_member_participation($1, null, now(), 'left')", [bob]))
    expect((await route(BOB, trip)).stops).toHaveLength(3)
    await expect(insertStop(BOB, trip, r.revision, 'x', { section: 'exploration' })).rejects.toThrow(/not_trip_member/)
    const upd = await as(BOB, () => db.query("update public.stops set notes = 'n' where id = $1", [r.stops[1]!.id]))
    expect(upd.affectedRows).toBe(0)

    await as(ALICE, () => db.query("select public.set_trip_status($1, 'ongoing')", [trip]))
    await as(ALICE, () => db.query("select public.close_trip($1, public.trip_ledger_fingerprint($1))", [trip]))
    await expect(insertStop(ALICE, trip, r.revision, 'late', { section: 'exploration' })).rejects.toThrow(/trip_completed/)
    const frozen = await as(CARA, () => db.query("update public.legs set mode = 'car' where id = $1", [r.legs[0]!.id]))
    expect(frozen.affectedRows).toBe(0)
    await expect(
      as(ALICE, () => db.query("select public.set_stop_positions($1, '[]')", [trip])),
    ).rejects.toThrow(/trip_completed/)
    expect((await route(ALICE, trip)).stops).toHaveLength(3)
  })

  it('anon has no access to any route table or RPC', async () => {
    await db.exec("select set_config('request.jwt.claim.sub', '', false); set role anon;")
    try {
      await expect(db.query('select * from public.stops')).rejects.toThrow(/permission denied/)
      await expect(db.query('select public.get_route(gen_random_uuid())')).rejects.toThrow(/permission denied/)
      await expect(db.query('select public.ensure_route(gen_random_uuid())')).rejects.toThrow(/permission denied/)
    } finally {
      await db.exec('reset role;')
    }
  })

  it('internal helpers are not callable by clients', async () => {
    await as(ALICE, async () => {
      await expect(db.query("select public.route_key_between('a','b')")).rejects.toThrow(/permission denied/)
      await expect(db.query('select public.route_begin(gen_random_uuid(), 1)')).rejects.toThrow(/permission denied/)
      await expect(db.query('select public.route_assert_valid(gen_random_uuid())')).rejects.toThrow(/permission denied/)
    })
  })
})

describe('canvas layout is separate from the logical route', () => {
  it('saving and resetting positions never changes order, legs or the revision', async () => {
    const trip = await newTrip()
    const r0 = await ensure(ALICE, trip)
    const before = JSON.stringify([r0.stops.map((s) => [s.id, s.order_key, s.section, s.version]), r0.legs])
    await as(BOB, () =>
      db.query('select public.set_stop_positions($1, $2::jsonb)', [
        trip,
        JSON.stringify([
          { stop_id: r0.stops[0]!.id, dx: 120, dy: -40 },
          { stop_id: r0.stops[2]!.id, dx: -300.4, dy: 77.6 },
        ]),
      ]))
    const r1 = await route(ALICE, trip)
    expect(r1.layout).toHaveLength(2)
    expect(r1.layout.find((l) => l.stop_id === r0.stops[2]!.id)).toMatchObject({ dx: -300, dy: 78 })
    expect(r1.revision).toBe(r0.revision)
    expect(JSON.stringify([r1.stops.map((s) => [s.id, s.order_key, s.section, s.version]), r1.legs])).toBe(before)

    const reset = await as(ALICE, () => db.query<{ n: number }>('select public.reset_layout($1) as n', [trip]))
    expect(reset.rows[0]!.n).toBe(2)
    const r2 = await route(ALICE, trip)
    expect(r2.layout.every((l) => l.dx === 0 && l.dy === 0)).toBe(true)
    expect(JSON.stringify([r2.stops.map((s) => [s.id, s.order_key, s.section, s.version]), r2.legs])).toBe(before)
  })

  it('rejects positions for stops of another trip, deleted stops and absurd values', async () => {
    const t1 = await newTrip(ALICE, [])
    const t2 = await newTrip(CARA, [])
    const r1 = await ensure(ALICE, t1)
    const r2 = await ensure(CARA, t2)
    const save = (trip: string, items: unknown) =>
      as(ALICE, () => db.query('select public.set_stop_positions($1, $2::jsonb)', [trip, JSON.stringify(items)]))
    await expect(save(t1, [{ stop_id: r2.stops[0]!.id, dx: 1, dy: 1 }])).rejects.toThrow(/stop_not_found/)
    await expect(save(t1, [{ stop_id: r1.stops[0]!.id, dx: 10 ** 9, dy: 0 }])).rejects.toThrow(/invalid_positions/)
    await expect(save(t1, [{ stop_id: 'not-a-uuid', dx: 0, dy: 0 }])).rejects.toThrow(/invalid_positions/)
    await expect(save(t1, { not: 'array' })).rejects.toThrow(/invalid_positions/)
    const x = await insertStop(ALICE, t1, r1.revision, 'Temp', { section: 'exploration' })
    await as(ALICE, () => db.query('select public.delete_stop($1, $2, $3)', [t1, x.revision, x.stop_id]))
    await expect(save(t1, [{ stop_id: x.stop_id, dx: 1, dy: 1 }])).rejects.toThrow(/stop_not_found/)
  })
})

describe('anchor names stay in sync with the trip labels', () => {
  it('renaming an anchor stop updates the trip; editing trip settings updates the anchors', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    await as(BOB, () => db.query("update public.stops set name = 'Patna Junction' where id = $1", [r.stops[0]!.id]))
    let t = (await db.query<{ origin_label: string; return_label: string | null }>(
      'select origin_label, return_label from public.trips where id = $1', [trip])).rows[0]!
    expect(t.origin_label).toBe('Patna Junction')
    // return follows the origin while it has no explicit label
    expect(names(await route(ALICE, trip))).toEqual(['Patna Junction', 'Manali', 'Patna Junction'])

    await as(ALICE, () => db.query("update public.trips set destination_label = 'Kullu Manali' where id = $1", [trip]))
    expect(names(await route(ALICE, trip))[1]).toBe('Kullu Manali')

    await as(BOB, () => db.query("update public.stops set name = 'Kolkata' where id = $1", [r.stops[2]!.id]))
    t = (await db.query<{ origin_label: string; return_label: string | null }>(
      'select origin_label, return_label from public.trips where id = $1', [trip])).rows[0]!
    expect(t.return_label).toBe('Kolkata')
    expect(names(await route(ALICE, trip))).toEqual(['Patna Junction', 'Kullu Manali', 'Kolkata'])
  })
})

describe('integrity check and scale', () => {
  it('route_assert_valid detects a corrupted route (defence in depth)', async () => {
    const trip = await newTrip()
    const r = await ensure(ALICE, trip)
    await db.query('select public.route_assert_valid($1)', [trip])
    await db.query('update public.legs set deleted_at = now() where id = $1', [r.legs[0]!.id])
    await expect(db.query('select public.route_assert_valid($1)', [trip])).rejects.toThrow(/route_corrupt/)
    await db.query('update public.legs set deleted_at = null where id = $1', [r.legs[0]!.id])
    await db.query("update public.stops set section = 'departure' where id = $1", [r.stops[2]!.id])
    await db.query("update public.stops set section = 'return' where id = $1", [r.stops[1]!.id])
    await expect(db.query('select public.route_assert_valid($1)', [trip])).rejects.toThrow(/route_corrupt/)
  })

  it('stays valid and ordered through 60 mixed operations on a 40+ stop route', async () => {
    const trip = await newTrip()
    let r = await ensure(ALICE, trip)
    let rev = r.revision
    const sections = ['departure', 'exploration', 'return'] as const
    for (let i = 0; i < 40; i++) {
      const res = await insertStop(i % 2 ? ALICE : BOB, trip, rev, `Stop ${i}`, { section: sections[i % 3]! })
      rev = res.revision
    }
    r = await route(ALICE, trip)
    expect(r.stops).toHaveLength(43)
    expectValidChain(r)
    // insert repeatedly into the same gap (worst case for key growth)
    const after = r.stops[0]!.id
    for (let i = 0; i < 12; i++) {
      rev = (await insertStop(ALICE, trip, rev, `Gap ${i}`, { after, keep: i % 2 ? 'first' : 'second' })).revision
    }
    r = await route(ALICE, trip)
    expectValidChain(r)
    // shuffle: move some stops around and delete some
    const movable = r.stops.filter((s) => !s.anchor)
    for (let i = 0; i < 10; i++) {
      const s = movable[(i * 7) % movable.length]!
      try {
        await as(ALICE, () => db.query('select public.move_stop($1, $2, $3, $4)', [trip, rev, s.id, i % 2 ? 'earlier' : 'later']))
        rev++
      } catch (e) {
        expect(String(e)).toMatch(/move_blocked/)
      }
    }
    for (let i = 0; i < 8; i++) {
      const s = movable[(i * 5 + 1) % movable.length]!
      try {
        await as(BOB, () => db.query('select public.delete_stop($1, $2, $3)', [trip, rev, s.id]))
        rev++
      } catch (e) {
        expect(String(e)).toMatch(/stop_not_found/)
      }
    }
    r = await route(BOB, trip)
    expectValidChain(r)
    expect(r.revision).toBe(rev)
    expect(r.stops[0]!.anchor).toBe('origin')
    expect(r.stops.at(-1)!.anchor).toBe('return')
  }, 120_000)
})
