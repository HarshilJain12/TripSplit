/**
 * Phase 4 location-group tests: membership, contiguity, group-aware insert /
 * move / delete, ungroup, group layout, RLS and stale-revision rejection.
 * Runs the REAL migrations (0001–0004) in PGlite with Supabase roles emulated.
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

interface StopRow {
  id: string
  name: string
  section: string
  anchor: string | null
  order_key: string
  group_id: string | null
}
interface LegRow {
  id: string
  from_stop_id: string
  to_stop_id: string
  mode: string
}
interface GroupRow {
  id: string
  name: string
  version: number
}
interface Route {
  revision: number
  stops: StopRow[]
  legs: LegRow[]
  groups: GroupRow[]
  layout: { stop_id: string; dx: number; dy: number }[]
  group_layout: { group_id: string; dx: number; dy: number }[]
}

async function route(user: string, trip: string): Promise<Route> {
  return as(user, async () => (await db.query<{ r: Route }>('select public.get_route($1) as r', [trip])).rows[0]!.r)
}

async function rpc<T = { revision: number }>(user: string, sql: string, params: unknown[]): Promise<T> {
  return as(user, async () => (await db.query<{ r: T }>(`select ${sql} as r`, params)).rows[0]!.r)
}

async function newTrip(joiners: string[] = [BOB]): Promise<string> {
  const id = await as(ALICE, async () => {
    const r = await db.query<{ t: string }>(`select public.create_trip('Group trip', 'IIT Patna', 'Manali', '2026-12-01', '2026-12-09') as t`)
    return r.rows[0]!.t
  })
  const code = (await db.query<{ c: string }>('select join_code as c from public.trips where id = $1', [id])).rows[0]!.c
  for (const j of joiners) await as(j, () => db.query('select public.join_trip($1)', [code]))
  await as(ALICE, () => db.query('select public.ensure_route($1)', [id]))
  return id
}

type InsertOpts = { after?: string | null; section?: string | null; type?: string; groupId?: string | null; newGroup?: string | null }

async function insert(user: string, trip: string, rev: number, name: string, o: InsertOpts = {}) {
  return rpc<{ stop_id: string; group_id: string | null; revision: number }>(
    user,
    `public.insert_stop($1, $2, $3, $4::public.stop_type, null, $5::public.route_section, $6, 'first', $7, $8)`,
    [trip, rev, name, o.type ?? 'activity', o.section ?? null, o.after ?? null, o.groupId ?? null, o.newGroup ?? null],
  )
}

const names = (r: Route) => r.stops.map((s) => s.name)
const byName = (r: Route, n: string) => r.stops.find((s) => s.name === n)!
const groupOf = (r: Route, n: string) => r.groups.find((g) => g.id === byName(r, n).group_id)?.name ?? null

function expectValidChain(r: Route) {
  expect(r.legs).toHaveLength(r.stops.length - 1)
  for (let i = 0; i < r.stops.length - 1; i++) {
    expect(r.legs.filter((l) => l.from_stop_id === r.stops[i]!.id && l.to_stop_id === r.stops[i + 1]!.id)).toHaveLength(1)
  }
  // every group is one contiguous run
  const runs = r.stops.map((s) => s.group_id).filter((g, i, a) => g !== null && g !== a[i - 1])
  expect(new Set(runs).size).toBe(runs.length)
}

/**
 * IIT Patna → [Delhi: Station, Hotel, Market] → Manali → IIT Patna, all in departure
 * except the anchors (Manali = exploration, return = return).
 */
async function delhiTrip() {
  const trip = await newTrip()
  let r = await route(ALICE, trip)
  const origin = r.stops[0]!.id
  const a = await insert(ALICE, trip, r.revision, 'Station', { after: origin, type: 'transit', newGroup: 'Delhi' })
  const b = await insert(ALICE, trip, a.revision, 'Hotel', { after: a.stop_id, type: 'accommodation', groupId: a.group_id })
  const c = await insert(ALICE, trip, b.revision, 'Market', { after: b.stop_id, groupId: a.group_id })
  r = await route(ALICE, trip)
  return { trip, r, groupId: a.group_id!, rev: c.revision }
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

describe('creating groups and adding stops', () => {
  it('builds Delhi as a contiguous group of three physical stops (no phantom stop, no extra legs)', async () => {
    const { r } = await delhiTrip()
    expect(names(r)).toEqual(['IIT Patna', 'Station', 'Hotel', 'Market', 'Manali', 'IIT Patna'])
    expect(r.groups.map((g) => g.name)).toEqual(['Delhi'])
    expect(['Station', 'Hotel', 'Market'].map((n) => groupOf(r, n))).toEqual(['Delhi', 'Delhi', 'Delhi'])
    expect(groupOf(r, 'Manali')).toBeNull()
    expect(r.legs).toHaveLength(5) // 6 stops, 5 real legs — the group adds none
    expectValidChain(r)
  })

  it('a stop inserted between two stops of a group joins that group (G3)', async () => {
    const { trip, r, rev } = await delhiTrip()
    const x = await insert(BOB, trip, rev, 'Tea break', { after: byName(r, 'Hotel').id })
    const r2 = await route(BOB, trip)
    expect(names(r2)).toEqual(['IIT Patna', 'Station', 'Hotel', 'Tea break', 'Market', 'Manali', 'IIT Patna'])
    expect(groupOf(r2, 'Tea break')).toBe('Delhi')
    expect(x.group_id).toBe(byName(r, 'Hotel').group_id)
    expectValidChain(r2)
  })

  it('next to a group a new stop is ungrouped unless the adjacent group is asked for', async () => {
    const { trip, r, rev, groupId } = await delhiTrip()
    const out = await insert(ALICE, trip, rev, 'Dhaba', { after: byName(r, 'Market').id, section: 'departure' })
    let r2 = await route(ALICE, trip)
    expect(groupOf(r2, 'Dhaba')).toBeNull()
    const inn = await insert(ALICE, trip, out.revision, 'Cab pickup', { after: byName(r2, 'Market').id, groupId })
    r2 = await route(ALICE, trip)
    expect(names(r2).slice(1, 6)).toEqual(['Station', 'Hotel', 'Market', 'Cab pickup', 'Dhaba'])
    expect(groupOf(r2, 'Cab pickup')).toBe('Delhi')
    // a group that is not adjacent cannot be joined
    const other = await insert(ALICE, trip, inn.revision, 'Kasol camp', { after: byName(r2, 'Manali').id, newGroup: 'Kasol' })
    r2 = await route(ALICE, trip)
    await expect(
      insert(ALICE, trip, other.revision, 'Nope', { after: byName(r2, 'IIT Patna').id, groupId: other.group_id }),
    ).rejects.toThrow(/invalid_group/)
    expectValidChain(r2)
  })

  it('groups never nest, and names are validated', async () => {
    const { trip, r, rev } = await delhiTrip()
    await expect(insert(ALICE, trip, rev, 'X', { after: byName(r, 'Station').id, newGroup: 'Inner' })).rejects.toThrow(/group_nesting/)
    await expect(
      rpc(ALICE, 'public.create_group($1, $2, $3, $4)', [trip, rev, '  ', byName(r, 'Manali').id]),
    ).rejects.toThrow(/invalid_group_name/)
    await expect(
      rpc(ALICE, 'public.create_group($1, $2, $3, $4)', [trip, rev, 'Again', byName(r, 'Hotel').id]),
    ).rejects.toThrow(/already_grouped/)
  })

  it('create_group wraps an existing contiguous run; mixed chapters are rejected', async () => {
    const trip = await newTrip()
    let r = await route(ALICE, trip)
    let rev = r.revision
    for (const n of ['A', 'B', 'C']) {
      rev = (await insert(ALICE, trip, rev, n, { section: 'exploration' })).revision
    }
    r = await route(ALICE, trip)
    expect(names(r)).toEqual(['IIT Patna', 'Manali', 'A', 'B', 'C', 'IIT Patna'])
    const g = await rpc<{ group_id: string; revision: number }>(ALICE, 'public.create_group($1, $2, $3, $4, $5)', [
      trip, rev, 'Manali town', byName(r, 'C').id, byName(r, 'Manali').id, // reversed range is fine
    ])
    r = await route(ALICE, trip)
    expect(['Manali', 'A', 'B', 'C'].map((n) => groupOf(r, n))).toEqual(Array(4).fill('Manali town'))
    // spanning departure → exploration is refused
    const d = await insert(ALICE, trip, g.revision, 'D0', { section: 'departure' })
    r = await route(ALICE, trip)
    await expect(
      rpc(ALICE, 'public.ungroup($1, $2, $3)', [trip, d.revision, g.group_id]).then(() =>
        rpc(ALICE, 'public.create_group($1, $2, $3, $4, $5)', [trip, d.revision + 1, 'Bad', byName(r, 'D0').id, byName(r, 'Manali').id]),
      ),
    ).rejects.toThrow(/group_mixed_sections/)
  })
})

describe('membership changes keep groups contiguous', () => {
  it('adds an adjacent stop, refuses a non-adjacent one, and removes only edge stops', async () => {
    const { trip, r, rev, groupId } = await delhiTrip()
    // Manali is right after Market but in another chapter → refused
    await expect(rpc(ALICE, 'public.set_stop_group($1, $2, $3, $4)', [trip, rev, byName(r, 'Manali').id, groupId])).rejects.toThrow(
      /group_mixed_sections/,
    )
    // removing the middle stop would split Delhi
    await expect(rpc(ALICE, 'public.set_stop_group($1, $2, $3, null)', [trip, rev, byName(r, 'Hotel').id])).rejects.toThrow(
      /group_not_contiguous/,
    )
    const gap = await insert(ALICE, trip, rev, 'Gap', { after: byName(r, 'Market').id, section: 'departure' })
    const x = await insert(ALICE, trip, gap.revision, 'Far', { after: gap.stop_id })
    await expect(rpc(ALICE, 'public.set_stop_group($1, $2, $3, $4)', [trip, x.revision, x.stop_id, groupId])).rejects.toThrow(
      /group_not_contiguous/,
    )
    // edge stop leaves; it keeps its legs and position in the route
    const before = await route(ALICE, trip)
    const out = await rpc(ALICE, 'public.set_stop_group($1, $2, $3, null)', [trip, x.revision, byName(r, 'Station').id])
    const after = await route(ALICE, trip)
    expect(names(after)).toEqual(names(before))
    expect(after.legs.map((l) => l.id).sort()).toEqual(before.legs.map((l) => l.id).sort())
    expect(groupOf(after, 'Station')).toBeNull()
    // and can rejoin (adjacent again)
    await rpc(ALICE, 'public.set_stop_group($1, $2, $3, $4)', [trip, out.revision, byName(r, 'Station').id, groupId])
    expect(groupOf(await route(ALICE, trip), 'Station')).toBe('Delhi')
  })

  it('removing or deleting the last stop of a group removes the empty group', async () => {
    const trip = await newTrip()
    const r = await route(ALICE, trip)
    const a = await insert(ALICE, trip, r.revision, 'Solo', { after: r.stops[0]!.id, newGroup: 'Agra' })
    const d = await rpc(ALICE, 'public.delete_stop($1, $2, $3)', [trip, a.revision, a.stop_id])
    let r2 = await route(ALICE, trip)
    expect(r2.groups).toHaveLength(0)
    const b = await insert(ALICE, trip, d.revision, 'Solo 2', { after: r2.stops[0]!.id, newGroup: 'Agra' })
    await rpc(ALICE, 'public.set_stop_group($1, $2, $3, null)', [trip, b.revision, b.stop_id])
    r2 = await route(ALICE, trip)
    expect(r2.groups).toHaveLength(0)
    expect(names(r2)).toContain('Solo 2')
    expectValidChain(r2)
  })

  it('ungroup keeps every stop, leg, mode and note exactly as it was', async () => {
    const { trip, r, rev, groupId } = await delhiTrip()
    await as(BOB, () => db.query("update public.legs set mode = 'metro', notes = 'Yellow line' where from_stop_id = $1", [byName(r, 'Hotel').id]))
    const before = await route(ALICE, trip)
    await rpc(ALICE, 'public.ungroup($1, $2, $3)', [trip, rev, groupId])
    const after = await route(ALICE, trip)
    expect(after.groups).toHaveLength(0)
    expect(after.stops.map((s) => [s.id, s.order_key, s.section])).toEqual(before.stops.map((s) => [s.id, s.order_key, s.section]))
    expect(after.legs).toEqual(before.legs)
    expect(after.stops.every((s) => s.group_id === null)).toBe(true)
  })
})

describe('reordering with groups', () => {
  it('an ungrouped stop jumps over a whole group; legs are re-pointed, not recreated', async () => {
    const { trip, rev } = await delhiTrip()
    let r = await route(ALICE, trip)
    const x = await insert(ALICE, trip, rev, 'Varanasi', { after: r.stops[0]!.id })
    r = await route(ALICE, trip)
    expect(names(r).slice(0, 5)).toEqual(['IIT Patna', 'Varanasi', 'Station', 'Hotel', 'Market'])
    const legIds = r.legs.map((l) => l.id).sort()
    await rpc(ALICE, "public.move_stop($1, $2, $3, 'later')", [trip, x.revision, x.stop_id])
    const r2 = await route(ALICE, trip)
    expect(names(r2).slice(0, 5)).toEqual(['IIT Patna', 'Station', 'Hotel', 'Market', 'Varanasi'])
    expect(r2.legs.map((l) => l.id).sort()).toEqual(legIds)
    expect(groupOf(r2, 'Varanasi')).toBeNull()
    expectValidChain(r2)
  })

  it('a grouped stop reorders inside its group but cannot silently leave it', async () => {
    const { trip, r, rev } = await delhiTrip()
    const m = await rpc(ALICE, "public.move_stop($1, $2, $3, 'earlier')", [trip, rev, byName(r, 'Market').id])
    const r2 = await route(ALICE, trip)
    expect(names(r2).slice(1, 4)).toEqual(['Station', 'Market', 'Hotel'])
    await expect(rpc(ALICE, "public.move_stop($1, $2, $3, 'earlier')", [trip, m.revision, byName(r, 'Station').id])).rejects.toThrow(
      /move_leaves_group|move_blocked/,
    )
    await expect(rpc(ALICE, "public.move_stop($1, $2, $3, 'later')", [trip, m.revision, byName(r, 'Hotel').id])).rejects.toThrow(
      /move_leaves_group/,
    )
    expectValidChain(r2)
  })

  it('a whole group moves past a stop and past another group, keeping its internal order and legs', async () => {
    const { trip, r, rev, groupId } = await delhiTrip()
    // IIT Patna → [Delhi] → Agra → [Jaipur: Fort, Bazaar] → Manali …   (all departure)
    const a = await insert(ALICE, trip, rev, 'Agra', { after: byName(r, 'Market').id, section: 'departure' })
    const j = await insert(ALICE, trip, a.revision, 'Fort', { after: a.stop_id, newGroup: 'Jaipur' })
    const k = await insert(ALICE, trip, j.revision, 'Bazaar', { after: j.stop_id, groupId: j.group_id })
    let r2 = await route(ALICE, trip)
    const internal = r2.legs.filter((l) => byName(r2, 'Station').id === l.from_stop_id || byName(r2, 'Hotel').id === l.from_stop_id)
    const m1 = await rpc(ALICE, "public.move_group($1, $2, $3, 'later')", [trip, k.revision, groupId])
    r2 = await route(ALICE, trip)
    expect(names(r2).slice(0, 7)).toEqual(['IIT Patna', 'Agra', 'Station', 'Hotel', 'Market', 'Fort', 'Bazaar'])
    await rpc(ALICE, "public.move_group($1, $2, $3, 'later')", [trip, m1.revision, groupId])
    r2 = await route(ALICE, trip)
    expect(names(r2).slice(0, 7)).toEqual(['IIT Patna', 'Agra', 'Fort', 'Bazaar', 'Station', 'Hotel', 'Market'])
    // Delhi's internal legs are the very same rows
    for (const l of internal) expect(r2.legs.find((x) => x.id === l.id)).toMatchObject({ from_stop_id: l.from_stop_id, to_stop_id: l.to_stop_id })
    expect(['Station', 'Hotel', 'Market'].map((n) => groupOf(r2, n))).toEqual(['Delhi', 'Delhi', 'Delhi'])
    expectValidChain(r2)
  })

  it('a group cannot move before the start, and crossing a chapter adopts the neighbour chapter', async () => {
    const { trip, rev, groupId } = await delhiTrip()
    await expect(rpc(ALICE, "public.move_group($1, $2, $3, 'earlier')", [trip, rev, groupId])).rejects.toThrow(/move_blocked/)
    await rpc(ALICE, "public.move_group($1, $2, $3, 'later')", [trip, rev, groupId]) // past Manali (exploration)
    const r = await route(ALICE, trip)
    expect(names(r)).toEqual(['IIT Patna', 'Manali', 'Station', 'Hotel', 'Market', 'IIT Patna'])
    expect(['Station', 'Hotel', 'Market'].map((n) => byName(r, n).section)).toEqual(['exploration', 'exploration', 'exploration'])
    expectValidChain(r)
  })

  it('chapter changes apply to the whole group; a single grouped stop cannot switch alone', async () => {
    const { trip, r, rev, groupId } = await delhiTrip()
    await expect(
      rpc(ALICE, "public.set_stop_section($1, $2, $3, 'exploration')", [trip, rev, byName(r, 'Market').id]),
    ).rejects.toThrow(/group_mixed_sections/)
    await rpc(ALICE, "public.set_group_section($1, $2, $3, 'exploration')", [trip, rev, groupId])
    const r2 = await route(ALICE, trip)
    expect(['Station', 'Hotel', 'Market'].map((n) => byName(r2, n).section)).toEqual(['exploration', 'exploration', 'exploration'])
    await expect(
      rpc(ALICE, "public.set_group_section($1, $2, $3, 'return')", [trip, r2.revision, groupId]),
    ).rejects.toThrow(/invalid_section/)
  })
})

describe('concurrency, layout and security', () => {
  it('group RPCs reject a stale revision (no partial change)', async () => {
    const { trip, r, rev, groupId } = await delhiTrip()
    await insert(BOB, trip, rev, 'Bob first', { after: byName(r, 'Hotel').id })
    for (const [sql, p] of [
      ['public.ungroup($1, $2, $3)', [trip, rev, groupId]],
      ["public.move_group($1, $2, $3, 'later')", [trip, rev, groupId]],
      ['public.set_stop_group($1, $2, $3, null)', [trip, rev, byName(r, 'Station').id]],
      ['public.create_group($1, $2, $3, $4)', [trip, rev, 'X', byName(r, 'Manali').id]],
      ["public.set_group_section($1, $2, $3, 'exploration')", [trip, rev, groupId]],
    ] as const) {
      await expect(rpc(ALICE, sql, [...p])).rejects.toThrow(/route_conflict/)
    }
    const after = await route(ALICE, trip)
    expect(after.groups).toHaveLength(1)
    expect(names(after)).toEqual(['IIT Patna', 'Station', 'Hotel', 'Bob first', 'Market', 'Manali', 'IIT Patna'])
  })

  it('group position is visual only: saved, reset by Auto Arrange, never bumps the revision', async () => {
    const { trip, rev, groupId } = await delhiTrip()
    await as(BOB, () => db.query('select public.set_group_position($1, $2, 40, -25)', [trip, groupId]))
    let r = await route(ALICE, trip)
    expect(r.revision).toBe(rev)
    expect(r.group_layout).toEqual([{ group_id: groupId, dx: 40, dy: -25 }])
    await expect(as(BOB, () => db.query('select public.set_group_position($1, $2, 999999, 0)', [trip, groupId]))).rejects.toThrow(/invalid_positions/)
    await as(BOB, () => db.query('select public.reset_layout($1)', [trip]))
    r = await route(ALICE, trip)
    expect(r.group_layout).toEqual([{ group_id: groupId, dx: 0, dy: 0 }])
    expect(r.revision).toBe(rev)
  })

  it('members rename groups with a version check; structural columns and inserts are denied', async () => {
    const { trip, r, groupId } = await delhiTrip()
    const v = (await route(ALICE, trip)).groups[0]!.version
    const ok = await as(BOB, () => db.query("update public.location_groups set name = 'New Delhi' where id = $1 and version = $2", [groupId, v]))
    expect(ok.affectedRows).toBe(1)
    const stale = await as(ALICE, () => db.query("update public.location_groups set name = 'Old' where id = $1 and version = $2", [groupId, v]))
    expect(stale.affectedRows).toBe(0)
    await expect(as(BOB, () => db.query('update public.stops set group_id = null where id = $1', [byName(r, 'Hotel').id]))).rejects.toThrow(
      /permission denied/,
    )
    await expect(as(BOB, () => db.query("insert into public.location_groups (trip_id, name) values ($1, 'Sneaky')", [trip]))).rejects.toThrow(
      /permission denied/,
    )
    await expect(as(BOB, () => db.query('update public.location_groups set deleted_at = now() where id = $1', [groupId]))).rejects.toThrow(
      /permission denied/,
    )
    await expect(as(BOB, () => db.query('delete from public.location_groups where id = $1', [groupId]))).rejects.toThrow(/permission denied/)
  })

  it('outsiders see and change nothing; cross-trip groups and stops are refused', async () => {
    const { trip, r, rev, groupId } = await delhiTrip()
    const g = await as(EVE, () => db.query('select * from public.location_groups where trip_id = $1', [trip]))
    expect(g.rows).toHaveLength(0)
    const gl = await as(EVE, () => db.query('select * from public.group_layout where trip_id = $1', [trip]))
    expect(gl.rows).toHaveLength(0)
    const upd = await as(EVE, () => db.query("update public.location_groups set name = 'Mine' where id = $1", [groupId]))
    expect(upd.affectedRows).toBe(0)
    await expect(rpc(EVE, 'public.ungroup($1, $2, $3)', [trip, rev, groupId])).rejects.toThrow(/not_trip_member/)
    await expect(as(EVE, () => db.query('select public.set_group_position($1, $2, 1, 1)', [trip, groupId]))).rejects.toThrow(/not_trip_member/)

    // Cara's own trip cannot reference Alice's group or stops
    const other = await as(CARA, async () => (await db.query<{ t: string }>(`select public.create_trip('Other', 'A', 'B', '2026-12-01', '2026-12-02') as t`)).rows[0]!.t)
    await as(CARA, () => db.query('select public.ensure_route($1)', [other]))
    const o = await route(CARA, other)
    await expect(rpc(CARA, 'public.set_stop_group($1, $2, $3, $4)', [other, o.revision, o.stops[1]!.id, groupId])).rejects.toThrow(
      /group_not_found/,
    )
    await expect(rpc(CARA, 'public.create_group($1, $2, $3, $4)', [other, o.revision, 'Steal', byName(r, 'Hotel').id])).rejects.toThrow(
      /stop_not_found/,
    )
    await expect(
      db.query('update public.stops set group_id = $1 where id = $2', [groupId, o.stops[1]!.id]),
    ).rejects.toThrow(/foreign key|violates/)
  })

  it('route_assert_valid detects a split group (defence in depth)', async () => {
    const { trip, r } = await delhiTrip()
    await db.query('update public.stops set group_id = null where id = $1', [byName(r, 'Hotel').id])
    await expect(db.query('select public.route_assert_valid($1)', [trip])).rejects.toThrow(/group_not_contiguous/)
  })

  it('completed trips freeze group edits', async () => {
    const { trip, rev, groupId } = await delhiTrip()
    await as(ALICE, () => db.query("select public.set_trip_status($1, 'ongoing')", [trip]))
    await as(ALICE, () => db.query("select public.close_trip($1, public.trip_ledger_fingerprint($1))", [trip]))
    await expect(rpc(ALICE, 'public.ungroup($1, $2, $3)', [trip, rev, groupId])).rejects.toThrow(/trip_completed/)
    const upd = await as(BOB, () => db.query("update public.location_groups set name = 'Frozen' where id = $1", [groupId]))
    expect(upd.affectedRows).toBe(0)
  })

  it('a long mixed itinerary (35+ stops, several groups) stays valid through many operations', async () => {
    const trip = await newTrip()
    let r = await route(ALICE, trip)
    let rev = r.revision
    let after = r.stops[0]!.id
    const groups: string[] = []
    for (let g = 0; g < 6; g++) {
      const first = await insert(ALICE, trip, rev, `G${g}-0`, { after, newGroup: `City ${g}`, section: g < 3 ? 'departure' : undefined })
      rev = first.revision
      groups.push(first.group_id!)
      after = first.stop_id
      for (let i = 1; i < 5; i++) {
        const s = await insert(ALICE, trip, rev, `G${g}-${i}`, { after, groupId: first.group_id })
        rev = s.revision
        after = s.stop_id
      }
      const solo = await insert(ALICE, trip, rev, `Solo ${g}`, { after })
      rev = solo.revision
      after = solo.stop_id
    }
    r = await route(ALICE, trip)
    expect(r.stops.length).toBeGreaterThanOrEqual(36)
    expectValidChain(r)
    rev = (await rpc(ALICE, "public.move_group($1, $2, $3, 'later')", [trip, rev, groups[1]])).revision
    rev = (await rpc(ALICE, "public.move_group($1, $2, $3, 'earlier')", [trip, rev, groups[4]])).revision
    rev = (await rpc(ALICE, 'public.ungroup($1, $2, $3)', [trip, rev, groups[2]])).revision
    r = await route(ALICE, trip)
    const final = await rpc(ALICE, 'public.delete_stop($1, $2, $3)', [trip, rev, byName(r, 'G0-2').id])
    r = await route(ALICE, trip)
    expect(r.revision).toBe(final.revision)
    expect(r.groups).toHaveLength(5)
    expectValidChain(r)
    await db.query('select public.route_assert_valid($1)', [trip])
  })
})
