/**
 * Phase 6 (migration 0006): physical participation windows, stop / journey
 * participants, trip start, and field-level conflict detection.
 * Runs the REAL migrations in PGlite with the Supabase roles emulated, so RLS,
 * grants and SECURITY DEFINER checks are genuinely enforced.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const ALICE = '11111111-1111-4111-8111-111111111111' // admin
const BOB = '22222222-2222-4222-8222-222222222222' // member
const CARA = '33333333-3333-4333-8333-333333333333' // member, joins later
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

type Stop = { id: string; name: string; arrival_at: string | null; participant_mode: string; participant_ids: string[] }
type Leg = { id: string; mode: string; participant_mode: string; participant_ids: string[] }

async function newTrip(name = 'Manali Diaries'): Promise<{ trip: string; code: string; alice: string; bob: string }> {
  const trip = await as(ALICE, async () => {
    const r = await db.query<{ t: string }>(`select public.create_trip($1, 'IIT Patna', 'Manali', '2026-12-15', '2026-12-20') as t`, [name])
    return r.rows[0]!.t
  })
  const code = (await db.query<{ c: string }>('select join_code as c from public.trips where id = $1', [trip])).rows[0]!.c
  await as(BOB, () => db.query('select public.join_trip($1)', [code]))
  await as(ALICE, () => db.query('select public.ensure_route($1)', [trip]))
  return { trip, code, alice: await memberId(trip, ALICE), bob: await memberId(trip, BOB) }
}

async function memberId(trip: string, user: string): Promise<string> {
  return (await db.query<{ id: string }>('select id from public.trip_members where trip_id = $1 and user_id = $2', [trip, user])).rows[0]!.id
}
async function member(id: string) {
  return (
    await db.query<{ participates_from: string; participates_until: string | null; role: string; status: string; join_stop_id: string | null; participation_set_by: string | null }>(
      'select participates_from, participates_until, role, status::text, join_stop_id, participation_set_by from public.trip_members where id = $1',
      [id],
    )
  ).rows[0]!
}
async function stops(trip: string): Promise<Stop[]> {
  return (await db.query<Stop>('select * from public.stops where trip_id = $1 and deleted_at is null order by order_key', [trip])).rows
}
async function legs(trip: string): Promise<Leg[]> {
  return (await db.query<Leg>('select * from public.legs where trip_id = $1 and deleted_at is null order by created_at, id', [trip])).rows
}
async function stopRow(id: string): Promise<Stop & Record<string, unknown>> {
  return (await db.query<Stop & Record<string, unknown>>('select * from public.stops where id = $1', [id])).rows[0]!
}
const iso = (s: string) => new Date(s).toISOString()

beforeAll(async () => {
  db = new PGlite()
  await db.exec(readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), 'supabase-shim.sql'), 'utf8'))
  const dir = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'))
  }
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ALICE}', 'alice@example.com', '{"display_name":"Aman"}'),
      ('${BOB}',   'bob@example.com',   '{"display_name":"Riya"}'),
      ('${CARA}',  'cara@example.com',  '{"display_name":"Karan"}'),
      ('${EVE}',   'eve@example.com',   '{"display_name":"Eve"}');
  `)
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('REST API shape', () => {
  // Regression (0007): a second trip_members -> profiles foreign key made the
  // client's `profiles(display_name)` embed ambiguous in PostgREST (PGRST201).
  it('trip_members has exactly one foreign key to profiles (user_id)', async () => {
    const fks = (
      await db.query<{ cols: string }>(`
        select string_agg(a.attname, ',') as cols
        from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.contype = 'f' and c.conrelid = 'public.trip_members'::regclass and c.confrelid = 'public.profiles'::regclass
        group by c.oid`)
    ).rows.map((r) => r.cols)
    expect(fks).toEqual(['user_id'])
  })
})

describe('default participation and the official window', () => {
  it('planning joiners start at the planned trip start; ongoing joiners at their joining moment', async () => {
    const { trip, code, alice, bob } = await newTrip()
    const start = iso('2026-12-15T00:00:00+05:30')
    expect(iso((await member(alice)).participates_from)).toBe(start)
    expect(iso((await member(bob)).participates_from)).toBe(start)

    const started = await call<{ s: string }>(ALICE, 'select public.start_trip($1) as s', [trip])
    expect(typeof started).toBe('object')
    await as(CARA, () => db.query('select public.join_trip($1)', [code]))
    const cara = await member(await memberId(trip, CARA))
    const joined = (await db.query<{ j: string }>('select joined_at as j from public.trip_members where trip_id = $1 and user_id = $2', [trip, CARA])).rows[0]!.j
    expect(iso(cara.participates_from)).toBe(iso(joined)) // not backdated
    // Starting the trip did not touch anyone's window.
    expect(iso((await member(bob)).participates_from)).toBe(start)
  })

  it('only an admin sets a window; the expected window guards against a concurrent admin edit', async () => {
    const { trip, bob } = await newTrip()
    const delhi = (await stops(trip))[1]!.id // destination anchor stands in for "Delhi"
    const cur = await member(bob)
    const sql = 'select public.set_participation($1, $2, $3, $4, null, $5, $6)'
    const from = '2026-12-16T10:00:00+05:30'

    expect(await call(BOB, sql, [bob, from, null, delhi, cur.participates_from, null])).toMatch(/not_trip_admin/)
    expect(await call(EVE, sql, [bob, from, null, delhi, cur.participates_from, null])).toMatch(/not_trip_admin/)
    expect(await call(ALICE, sql, [bob, from, '2026-12-16T09:00:00+05:30', delhi, cur.participates_from, null])).toMatch(/invalid_participation/)
    expect(await call(ALICE, sql, [bob, from, from, delhi, cur.participates_from, null])).toMatch(/invalid_participation/)

    expect(typeof (await call(ALICE, sql, [bob, from, null, delhi, cur.participates_from, null]))).toBe('object')
    const after = await member(bob)
    expect(iso(after.participates_from)).toBe(iso(from))
    expect(after.join_stop_id).toBe(delhi)
    expect(after.participation_set_by).toBe(ALICE)
    expect(after.role).toBe('member')
    expect(after.status).toBe('active')

    // A second admin screen still showing the old window is refused.
    expect(await call(ALICE, sql, [bob, '2026-12-17T10:00:00+05:30', null, null, cur.participates_from, null])).toMatch(/participation_conflict/)
  })

  it('an early leaver keeps the workspace, their role and read access', async () => {
    const { trip, alice, bob } = await newTrip()
    const cur = await member(bob)
    await as(ALICE, () =>
      db.query('select public.set_participation($1, $2, $3, null, null, $4, null)', [bob, cur.participates_from, '2026-12-19T10:00:00+05:30', cur.participates_from]),
    )
    const m = await member(bob)
    expect(m.status).toBe('active')
    expect(iso(m.participates_until!)).toBe(iso('2026-12-19T10:00:00+05:30'))
    const seen = await as(BOB, async () => (await db.query('select id from public.trips where id = $1', [trip])).rows.length)
    expect(seen).toBe(1)
    // The admin can leave physically too, without losing admin rights.
    const a = await member(alice)
    await as(ALICE, () => db.query('select public.set_participation($1, $2, $3, null, null, $2, null)', [alice, a.participates_from, '2026-12-19T12:00:00+05:30']))
    expect(typeof (await call(ALICE, 'select public.rotate_join_code($1)', [trip]))).toBe('object')
  })

  it('a stop of another trip cannot be the joining stop', async () => {
    const one = await newTrip('One')
    const two = await newTrip('Two')
    const foreign = (await stops(two.trip))[1]!.id
    const cur = await member(one.bob)
    expect(
      await call(ALICE, 'select public.set_participation($1, $2, null, $3, null, $2, null)', [one.bob, cur.participates_from, foreign]),
    ).toMatch(/stop_not_found/)
  })

  it('members cannot write participation, role, status or started_at directly', async () => {
    const { trip, bob } = await newTrip()
    for (const sql of [
      "update public.trip_members set participates_from = now() where id = $1",
      "update public.trip_members set join_stop_id = null where id = $1",
      "update public.trip_members set role = 'admin' where id = $1",
    ]) {
      expect(await call(BOB, sql, [bob])).toMatch(/permission denied/)
    }
    expect(await call(ALICE, "update public.trips set started_at = now() where id = $1", [trip])).toMatch(/permission denied/)
    expect(await call(BOB, "select public.set_member_role($1, 'admin')", [bob])).toMatch(/not_trip_admin/)
  })
})

describe('trip lifecycle', () => {
  it('only an admin starts a planning trip; started_at is recorded once', async () => {
    const { trip } = await newTrip()
    expect(await call(BOB, 'select public.start_trip($1)', [trip])).toMatch(/not_trip_admin/)
    expect(await call(EVE, 'select public.start_trip($1)', [trip])).toMatch(/not_trip_admin/)
    await as(ALICE, () => db.query('select public.start_trip($1)', [trip]))
    const t = (await db.query<{ status: string; started_at: string }>('select status::text, started_at from public.trips where id = $1', [trip])).rows[0]!
    expect(t.status).toBe('ongoing')
    expect(t.started_at).not.toBeNull()
    expect(await call(ALICE, 'select public.start_trip($1)', [trip])).toMatch(/invalid_status_transition/)
    // Close + reopen keep the original start moment.
    await as(ALICE, () => db.query("select public.close_trip($1, public.trip_ledger_fingerprint($1))", [trip]))
    await as(ALICE, () => db.query("select public.reopen_trip($1)", [trip]))
    const again = (await db.query<{ started_at: string }>('select started_at from public.trips where id = $1', [trip])).rows[0]!
    expect(iso(again.started_at)).toBe(iso(t.started_at))
  })
})

describe('stop and journey participants', () => {
  it('members edit participants collaboratively; concurrent ticks merge', async () => {
    const { trip, alice, bob } = await newTrip()
    const s = (await stops(trip))[1]!
    const sql = "select public.set_participants('stop', $1, 'selected', $2, $3) as r"
    await as(BOB, () => db.query(sql, [s.id, [alice], []]))
    await as(ALICE, () => db.query(sql, [s.id, [bob], []]))
    expect((await stopRow(s.id)).participant_ids.sort()).toEqual([alice, bob].sort())
    await as(BOB, () => db.query(sql, [s.id, [], [bob]]))
    expect((await stopRow(s.id)).participant_ids).toEqual([alice])
    expect((await stopRow(s.id)).participant_mode).toBe('selected')
    // Back to everyone eligible: the explicit list is cleared.
    await as(BOB, () => db.query("select public.set_participants('stop', $1, 'all')", [s.id]))
    expect(await stopRow(s.id)).toMatchObject({ participant_mode: 'all', participant_ids: [] })
  })

  it('an explicit selection does not change when someone new joins', async () => {
    const { trip, code, alice } = await newTrip()
    const s = (await stops(trip))[1]!
    await as(ALICE, () => db.query("select public.set_participants('stop', $1, 'selected', $2)", [s.id, [alice]]))
    await as(CARA, () => db.query('select public.join_trip($1)', [code]))
    expect((await stopRow(s.id)).participant_ids).toEqual([alice])
  })

  it('journeys have their own participants', async () => {
    const { trip, alice, bob } = await newTrip()
    const l = (await legs(trip))[0]!
    await as(BOB, () => db.query("select public.set_participants('leg', $1, 'selected', $2)", [l.id, [alice, bob]]))
    const after = (await legs(trip))[0]!
    expect(after.participant_mode).toBe('selected')
    expect(after.participant_ids.sort()).toEqual([alice, bob].sort())
    expect((await legs(trip))[1]!.participant_mode).toBe('all')
  })

  it('participants from another trip are rejected', async () => {
    const one = await newTrip('One')
    const two = await newTrip('Two')
    const s = (await stops(one.trip))[1]!
    expect(await call(ALICE, "select public.set_participants('stop', $1, 'selected', $2)", [s.id, [two.bob]])).toMatch(/invalid_participants/)
  })

  it('only admins may add someone whose travel dates do not overlap the stop', async () => {
    const { trip, alice, bob } = await newTrip()
    const s = (await stops(trip))[1]!
    // Paragliding-like stop on 18 Dec, 11:00.
    await as(ALICE, () => db.query("update public.stops set arrival_at = '2026-12-18T11:00:00+05:30' where id = $1", [s.id]))
    // Bob travels only from 19 Dec.
    const cur = await member(bob)
    await as(ALICE, () => db.query('select public.set_participation($1, $2, null, null, null, $3, null)', [bob, '2026-12-19T09:00:00+05:30', cur.participates_from]))
    const add = "select public.set_participants('stop', $1, 'selected', $2)"
    expect(typeof (await call(BOB, add, [s.id, [alice]]))).toBe('object')
    expect(await call(BOB, add, [s.id, [bob]])).toMatch(/participant_outside_dates/)
    expect(typeof (await call(ALICE, add, [s.id, [bob]]))).toBe('object') // admin override
    expect((await stopRow(s.id)).participant_ids.sort()).toEqual([alice, bob].sort())
    // Removing is always allowed.
    expect(typeof (await call(BOB, "select public.set_participants('stop', $1, 'selected', '{}', $2)", [s.id, [bob]]))).toBe('object')
  })

  it('outsiders, bad input and completed trips are refused', async () => {
    const { trip, alice } = await newTrip()
    const s = (await stops(trip))[1]!
    expect(await call(EVE, "select public.set_participants('stop', $1, 'all')", [s.id])).toMatch(/stop_not_found/)
    expect(await call(ALICE, "select public.set_participants('stop', $1, 'some')", [s.id])).toMatch(/invalid_participant_mode/)
    expect(await call(ALICE, "select public.set_participants('thing', $1, 'all')", [s.id])).toMatch(/invalid_kind/)
    expect(await call(BOB, 'update public.stops set participant_ids = $2 where id = $1', [s.id, [alice]])).toMatch(/permission denied/)
    await as(ALICE, () => db.query("select public.set_trip_status($1, 'ongoing')", [trip]))
    await as(ALICE, () => db.query("select public.close_trip($1, public.trip_ledger_fingerprint($1))", [trip]))
    expect(await call(ALICE, "select public.set_participants('stop', $1, 'all')", [s.id])).toMatch(/trip_completed/)
  })

  it('participant changes never touch the route order or revision', async () => {
    const { trip, alice } = await newTrip()
    const before = (await db.query<{ revision: number }>('select revision from public.trip_routes where trip_id = $1', [trip])).rows[0]!.revision
    const s = (await stops(trip))[1]!
    await as(ALICE, () => db.query("select public.set_participants('stop', $1, 'selected', $2)", [s.id, [alice]]))
    const after = (await db.query<{ revision: number }>('select revision from public.trip_routes where trip_id = $1', [trip])).rows[0]!.revision
    expect(after).toBe(before)
    expect((await stops(trip)).map((x) => x.id)).toEqual((await stops(trip)).map((x) => x.id))
  })
})

describe('field-level conflict detection', () => {
  it('independent fields both survive; the same field is reported as a conflict', async () => {
    const { trip } = await newTrip()
    const s = (await stops(trip))[1]!
    const fn = 'select public.update_stop_fields($1, $2::jsonb, $3::jsonb) as r'
    // B changes the arrival time...
    const b = await call<{ r: { status: string } }>(BOB, fn, [s.id, JSON.stringify({ arrival_at: '2026-12-16T11:00:00+05:30' }), JSON.stringify({ arrival_at: null })])
    expect(b).toEqual({ r: { status: 'saved' } })
    // ...while A, who opened the stop earlier, renames it: both changes survive.
    const a = await call<{ r: { status: string } }>(ALICE, fn, [s.id, JSON.stringify({ name: 'Delhi' }), JSON.stringify({ name: s.name })])
    expect(a).toEqual({ r: { status: 'saved' } })
    const row = await stopRow(s.id)
    expect(row.name).toBe('Delhi')
    expect(iso(row.arrival_at!)).toBe(iso('2026-12-16T11:00:00+05:30'))

    // A still believes the arrival is empty and sets it: conflict, nothing written.
    const c = await call<{ r: { status: string; fields: string[] } }>(ALICE, fn, [
      s.id,
      JSON.stringify({ arrival_at: '2026-12-16T12:00:00+05:30', notes: 'mine' }),
      JSON.stringify({ arrival_at: null, notes: null }),
    ])
    expect(c).toEqual({ r: { status: 'conflict', fields: ['arrival_at'] } })
    expect((await stopRow(s.id)).notes).toBeNull()
    expect(iso((await stopRow(s.id)).arrival_at!)).toBe(iso('2026-12-16T11:00:00+05:30'))
  })

  it('equal instants in another format are not a conflict; unknown fields are refused', async () => {
    const { trip } = await newTrip()
    const s = (await stops(trip))[1]!
    await as(ALICE, () => db.query("update public.stops set arrival_at = '2026-12-16T05:30:00Z' where id = $1", [s.id]))
    const fn = 'select public.update_stop_fields($1, $2::jsonb, $3::jsonb) as r'
    expect(
      await call(BOB, fn, [s.id, JSON.stringify({ arrival_at: '2026-12-16T12:00:00+05:30' }), JSON.stringify({ arrival_at: '2026-12-16T11:00:00+05:30' })]),
    ).toEqual({ r: { status: 'saved' } })
    expect(await call(BOB, fn, [s.id, JSON.stringify({ order_key: 'a' }), JSON.stringify({ order_key: 'V' })])).toMatch(/invalid_fields/)
    expect(await call(BOB, fn, [s.id, JSON.stringify({ name: 'x' }), JSON.stringify({})])).toMatch(/invalid_fields/)
    // The interval trigger still applies to this path.
    expect(
      await call(BOB, fn, [s.id, JSON.stringify({ departure_at: '2026-12-16T08:00:00+05:30' }), JSON.stringify({ departure_at: null })]),
    ).toMatch(/invalid_stop_times/)
  })

  it('journeys work the same way, and outsiders are refused', async () => {
    const { trip } = await newTrip()
    const l = (await legs(trip))[0]!
    const fn = 'select public.update_leg_fields($1, $2::jsonb, $3::jsonb) as r'
    expect(await call(BOB, fn, [l.id, JSON.stringify({ mode: 'train' }), JSON.stringify({ mode: 'unspecified' })])).toEqual({ r: { status: 'saved' } })
    expect(await call(ALICE, fn, [l.id, JSON.stringify({ notes: 'coach B4' }), JSON.stringify({ notes: null })])).toEqual({ r: { status: 'saved' } })
    expect(await call(ALICE, fn, [l.id, JSON.stringify({ mode: 'bus' }), JSON.stringify({ mode: 'unspecified' })])).toEqual({
      r: { status: 'conflict', fields: ['mode'] },
    })
    expect((await legs(trip))[0]).toMatchObject({ mode: 'train' })
    expect(await call(EVE, fn, [l.id, JSON.stringify({ mode: 'bus' }), JSON.stringify({ mode: 'train' })])).toMatch(/leg_not_found/)
  })
})
