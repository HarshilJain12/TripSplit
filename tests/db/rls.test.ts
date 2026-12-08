/**
 * Database foundation + security tests.
 *
 * These run the REAL migration files against a real Postgres engine (PGlite,
 * in-process) with the Supabase roles (anon / authenticated) and auth.uid()
 * emulated by tests/db/supabase-shim.sql. Requests are issued as the
 * `authenticated` / `anon` database roles, so Row-Level Security and column
 * privileges are genuinely enforced (a superuser connection would bypass them).
 *
 * This is NOT a substitute for the same checks against the hosted Supabase
 * project (see PROGRESS.md "unverified").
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

type Role = 'authenticated' | 'anon'

/** Run `fn` as a database role with the given JWT subject (null = no subject). */
async function as<T>(userId: string | null, fn: () => Promise<T>, role: Role = 'authenticated'): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${userId ?? ''}', false); set role ${role};`)
  try {
    return await fn()
  } finally {
    await db.exec('reset role;')
  }
}

async function createTrip(userId: string, name = 'Rajasthan Trip'): Promise<string> {
  return as(userId, async () => {
    const r = await db.query<{ create_trip: string }>(
      `select public.create_trip($1, 'Delhi', 'Udaipur', '2026-12-01', '2026-12-06') as create_trip`,
      [name],
    )
    return r.rows[0]!.create_trip
  })
}

async function codeOf(tripId: string): Promise<string> {
  const r = await db.query<{ join_code: string }>('select join_code from public.trips where id = $1', [tripId])
  return r.rows[0]!.join_code
}

async function memberId(tripId: string, userId: string): Promise<string> {
  const r = await db.query<{ id: string }>(
    'select id from public.trip_members where trip_id = $1 and user_id = $2',
    [tripId, userId],
  )
  return r.rows[0]!.id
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
      ('${ALICE}', 'alice@example.com', '{"display_name":"Alice Admin"}'),
      ('${BOB}',   'bob@example.com',   '{}'),
      ('${CARA}',  'cara@example.com',  '{}'),
      ('${EVE}',   'eve@example.com',   '{}');
  `)
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('profiles', () => {
  it('are created automatically for new auth users', async () => {
    const r = await db.query<{ id: string; display_name: string }>('select id, display_name from public.profiles order by id')
    expect(r.rows).toHaveLength(4)
  })

  it('use display_name metadata, falling back to the email local part', async () => {
    const r = await db.query<{ id: string; display_name: string }>('select id, display_name from public.profiles')
    const byId = new Map(r.rows.map((x) => [x.id, x.display_name]))
    expect(byId.get(ALICE)).toBe('Alice Admin')
    expect(byId.get(BOB)).toBe('bob')
  })

  it('a user can read and rename only their own profile', async () => {
    await as(BOB, async () => {
      const own = await db.query("update public.profiles set display_name = 'Bobby' where id = $1", [BOB])
      expect(own.affectedRows).toBe(1)
      const other = await db.query("update public.profiles set display_name = 'Hacked' where id = $1", [ALICE])
      expect(other.affectedRows).toBe(0)
    })
  })

  it('cannot insert, delete or retarget profiles from the client', async () => {
    await as(BOB, async () => {
      await expect(db.query("insert into public.profiles (id, display_name) values (gen_random_uuid(), 'x')")).rejects.toThrow(/permission denied/)
    })
    await as(BOB, async () => {
      await expect(db.query('delete from public.profiles where id = $1', [BOB])).rejects.toThrow(/permission denied/)
    })
    await as(BOB, async () => {
      await expect(db.query('update public.profiles set id = gen_random_uuid() where id = $1', [BOB])).rejects.toThrow(/permission denied/)
    })
  })
})

describe('unauthenticated access', () => {
  it('anon cannot read any table', async () => {
    for (const t of ['profiles', 'trips', 'trip_members']) {
      await as(null, async () => {
        await expect(db.query(`select * from public.${t}`)).rejects.toThrow(/permission denied/)
      }, 'anon')
    }
  })

  it('anon cannot call any RPC', async () => {
    await as(null, async () => {
      await expect(db.query("select public.join_trip('ABCDEFGH')")).rejects.toThrow(/permission denied/)
    }, 'anon')
    await as(null, async () => {
      await expect(db.query("select * from public.preview_trip('ABCDEFGH')")).rejects.toThrow(/permission denied/)
    }, 'anon')
    await as(null, async () => {
      await expect(
        db.query("select public.create_trip('x','a','b','2026-12-01','2026-12-02')"),
      ).rejects.toThrow(/permission denied/)
    }, 'anon')
  })

  it('an authenticated role without a subject cannot create trips', async () => {
    await as(null, async () => {
      await expect(
        db.query("select public.create_trip('x','a','b','2026-12-01','2026-12-02')"),
      ).rejects.toThrow(/not_authenticated/)
    })
  })

  it('clients cannot call internal helper or trigger functions', async () => {
    for (const fn of [
      "public.assert_trip_admin('00000000-0000-0000-0000-000000000000')",
      "public.assert_active_admin_exists('00000000-0000-0000-0000-000000000000')",
      'public.generate_join_code()',
    ]) {
      await as(ALICE, async () => {
        await expect(db.query(`select ${fn}`)).rejects.toThrow(/permission denied/)
      })
    }
  })
})

describe('trip creation and tenant isolation', () => {
  let tripId: string

  beforeAll(async () => {
    tripId = await createTrip(ALICE)
  })

  it('creates the trip and makes the creator an active admin', async () => {
    const r = await db.query<{ role: string; status: string; user_id: string }>(
      'select role, status, user_id from public.trip_members where trip_id = $1',
      [tripId],
    )
    expect(r.rows).toEqual([{ role: 'admin', status: 'active', user_id: ALICE }])
  })

  it('generates an unambiguous 8-character join code', async () => {
    expect(await codeOf(tripId)).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$/)
  })

  it('records the online join time; a planning trip defaults participation to the planned start', async () => {
    // Phase 6: joining the workspace is not travelling. In a planning trip the
    // default physical start is the trip's start date (local midnight, trip timezone).
    const r = await db.query<{ joined: boolean; from: string; open: boolean }>(
      `select (joined_at is not null) as joined,
              to_char(participates_from at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as from,
              (participates_until is null) as open
       from public.trip_members where trip_id = $1`,
      [tripId],
    )
    expect(r.rows[0]).toEqual({ joined: true, from: '2026-12-01 00:00', open: true })
  })

  it('members can read their trip, members and fellow profiles', async () => {
    await as(ALICE, async () => {
      expect((await db.query('select id from public.trips')).rows).toHaveLength(1)
      expect((await db.query('select id from public.trip_members')).rows).toHaveLength(1)
    })
  })

  it('an unrelated authenticated user sees nothing of the trip', async () => {
    await as(EVE, async () => {
      expect((await db.query('select id from public.trips')).rows).toHaveLength(0)
      expect((await db.query('select id from public.trip_members')).rows).toHaveLength(0)
      expect((await db.query('select id from public.trips where id = $1', [tripId])).rows).toHaveLength(0)
      // Cannot even see the admin's profile without a shared trip.
      const p = await db.query<{ id: string }>('select id from public.profiles')
      expect(p.rows.map((x) => x.id)).toEqual([EVE])
    })
  })

  it('an unrelated user cannot modify the trip or its members', async () => {
    await as(EVE, async () => {
      const upd = await db.query("update public.trips set name = 'pwned' where id = $1", [tripId])
      expect(upd.affectedRows).toBe(0)
    })
    await as(EVE, async () => {
      await expect(
        db.query('insert into public.trip_members (trip_id, user_id, role) values ($1, $2, $3)', [tripId, EVE, 'admin']),
      ).rejects.toThrow(/permission denied/)
    })
    await as(EVE, async () => {
      await expect(db.query('delete from public.trips where id = $1', [tripId])).rejects.toThrow(/permission denied/)
    })
    const r = await db.query<{ name: string }>('select name from public.trips where id = $1', [tripId])
    expect(r.rows[0]!.name).toBe('Rajasthan Trip')
  })

  it('clients cannot insert trips directly (only via create_trip)', async () => {
    await as(EVE, async () => {
      await expect(
        db.query(
          `insert into public.trips (name, origin_label, destination_label, start_date, end_date, join_code, created_by)
           values ('t','a','b','2026-12-01','2026-12-02','ABCDEFGH',$1)`,
          [EVE],
        ),
      ).rejects.toThrow(/permission denied/)
    })
  })

  it('validates trip input at the database level', async () => {
    await as(ALICE, async () => {
      await expect(
        db.query("select public.create_trip('x','a','b','2026-12-06','2026-12-01')"),
      ).rejects.toThrow(/invalid_dates/)
    })
    await as(ALICE, async () => {
      await expect(
        db.query("select public.create_trip('x','a','b','2026-12-01','2026-12-02','rupee')"),
      ).rejects.toThrow(/unsupported_currency/)
    })
    await as(ALICE, async () => {
      await expect(
        db.query("select public.create_trip('   ','a','b','2026-12-01','2026-12-02')"),
      ).rejects.toThrow(/check constraint/)
    })
    await as(ALICE, async () => {
      await expect(
        db.query("select public.create_trip('x','a','b','2026-12-01','2026-12-02','INR','Mars/Olympus')"),
      ).rejects.toThrow()
    })
  })
})

describe('invitation flow', () => {
  let tripId: string
  let code: string

  beforeAll(async () => {
    tripId = await createTrip(ALICE, 'Invite Trip')
    code = await codeOf(tripId)
  })

  it('preview exposes only minimal trip info and no row for a bad code', async () => {
    await as(BOB, async () => {
      const ok = await db.query<Record<string, unknown>>('select * from public.preview_trip($1)', [code.toLowerCase()])
      expect(ok.rows).toHaveLength(1)
      expect(Object.keys(ok.rows[0]!).sort()).toEqual(
        ['active_members', 'already_member', 'destination', 'end_date', 'host_name', 'origin', 'start_date', 'trip_id', 'trip_name', 'trip_status'].sort(),
      )
      expect(ok.rows[0]!.already_member).toBe(false)
      const bad = await db.query('select * from public.preview_trip($1)', ['ZZZZZZZZ'])
      expect(bad.rows).toHaveLength(0)
    })
  })

  it('knowing the code does not grant read access before joining', async () => {
    await as(BOB, async () => {
      expect((await db.query('select id from public.trips where id = $1', [tripId])).rows).toHaveLength(0)
    })
  })

  it('an invalid code is rejected', async () => {
    await as(BOB, async () => {
      await expect(db.query("select public.join_trip('ZZZZZZZZ')")).rejects.toThrow(/invalid_join_code/)
    })
  })

  it('joining makes the user a plain member with a recorded join time', async () => {
    await as(BOB, async () => {
      const r = await db.query<{ join_trip: string }>('select public.join_trip($1) as join_trip', [code])
      expect(r.rows[0]!.join_trip).toBe(tripId)
    })
    const m = await db.query<{ role: string; status: string; ok: boolean }>(
      `select role, status, (joined_at is not null and participates_from = '2026-12-01 00:00+05:30'::timestamptz) as ok
       from public.trip_members where trip_id = $1 and user_id = $2`,
      [tripId, BOB],
    )
    expect(m.rows[0]).toEqual({ role: 'member', status: 'active', ok: true })
  })

  it('joining twice is idempotent', async () => {
    await as(BOB, async () => {
      await db.query('select public.join_trip($1)', [code])
    })
    const r = await db.query('select 1 from public.trip_members where trip_id = $1 and user_id = $2', [tripId, BOB])
    expect(r.rows).toHaveLength(1)
  })

  it('co-members can read each other and each other\'s profile; strangers cannot', async () => {
    await as(BOB, async () => {
      expect((await db.query('select id from public.trip_members where trip_id = $1', [tripId])).rows).toHaveLength(2)
      const ids = (await db.query<{ id: string }>('select id from public.profiles')).rows.map((r) => r.id)
      expect(ids).toContain(ALICE)
      expect(ids).not.toContain(EVE)
    })
  })

  it('rotating the code invalidates the old one; disabling blocks joins', async () => {
    const fresh = await as(ALICE, async () => {
      const r = await db.query<{ rotate_join_code: string }>('select public.rotate_join_code($1) as rotate_join_code', [tripId])
      return r.rows[0]!.rotate_join_code
    })
    expect(fresh).not.toBe(code)
    await as(CARA, async () => {
      await expect(db.query('select public.join_trip($1)', [code])).rejects.toThrow(/invalid_join_code/)
    })
    await as(ALICE, async () => {
      await db.query('select public.set_join_enabled($1, false)', [tripId])
    })
    await as(CARA, async () => {
      await expect(db.query('select public.join_trip($1)', [fresh])).rejects.toThrow(/invalid_join_code/)
      expect((await db.query('select * from public.preview_trip($1)', [fresh])).rows).toHaveLength(0)
    })
  })

  it('a regular member cannot rotate or disable the code', async () => {
    await as(BOB, async () => {
      await expect(db.query('select public.rotate_join_code($1)', [tripId])).rejects.toThrow(/not_trip_admin/)
    })
    await as(BOB, async () => {
      await expect(db.query('select public.set_join_enabled($1, false)', [tripId])).rejects.toThrow(/not_trip_admin/)
    })
  })
})

describe('role and participation security', () => {
  let tripId: string
  let bobMember: string
  let aliceMember: string

  beforeAll(async () => {
    tripId = await createTrip(ALICE, 'Roles Trip')
    const code = await codeOf(tripId)
    await as(BOB, () => db.query('select public.join_trip($1)', [code]))
    bobMember = await memberId(tripId, BOB)
    aliceMember = await memberId(tripId, ALICE)
  })

  it('a member cannot elevate their own role through any client path', async () => {
    // 1. direct UPDATE of the role column
    await as(BOB, async () => {
      await expect(
        db.query("update public.trip_members set role = 'admin' where id = $1", [bobMember]),
      ).rejects.toThrow(/permission denied/)
    })
    // 2. the admin-only RPC
    await as(BOB, async () => {
      await expect(
        db.query("select public.set_member_role($1, 'admin')", [bobMember]),
      ).rejects.toThrow(/not_trip_admin/)
    })
    // 3. insert a second, privileged membership row
    await as(BOB, async () => {
      await expect(
        db.query("insert into public.trip_members (trip_id, user_id, role) values ($1, $2, 'admin')", [tripId, BOB]),
      ).rejects.toThrow(/permission denied/)
    })
    const r = await db.query<{ role: string }>('select role from public.trip_members where id = $1', [bobMember])
    expect(r.rows[0]!.role).toBe('member')
  })

  it('a member cannot edit trip settings, lifecycle or join code columns', async () => {
    await as(BOB, async () => {
      const upd = await db.query("update public.trips set name = 'Bob was here' where id = $1", [tripId])
      expect(upd.affectedRows).toBe(0)
    })
    for (const col of ["status = 'completed'", "join_code = 'AAAAAAAA'", "currency_code = 'USD'", 'version = 99']) {
      await as(BOB, async () => {
        await expect(db.query(`update public.trips set ${col} where id = $1`, [tripId])).rejects.toThrow(/permission denied/)
      })
    }
  })

  it('a member cannot change anyone\'s participation or the trip status', async () => {
    await as(BOB, async () => {
      await expect(
        db.query("select public.set_member_participation($1, null, now(), 'left')", [aliceMember]),
      ).rejects.toThrow(/not_trip_admin/)
    })
    await as(BOB, async () => {
      await expect(db.query("select public.set_trip_status($1, 'ongoing')", [tripId])).rejects.toThrow(/not_trip_admin/)
    })
  })

  it('a stranger probing an unknown or foreign member id gets the same error', async () => {
    await as(EVE, async () => {
      await expect(db.query("select public.set_member_role($1, 'admin')", [bobMember])).rejects.toThrow(/not_trip_admin/)
    })
    await as(EVE, async () => {
      await expect(
        db.query("select public.set_member_role('00000000-0000-4000-8000-000000000000', 'admin')"),
      ).rejects.toThrow(/not_trip_admin/)
    })
  })

  it('an admin can promote and demote, but never remove the last active admin', async () => {
    await as(ALICE, () => db.query("select public.set_member_role($1, 'admin')", [bobMember]))
    // Bob is now an admin and may demote Alice...
    await as(BOB, () => db.query("select public.set_member_role($1, 'member')", [aliceMember]))
    // ...but then Bob is the only admin and cannot demote himself.
    await as(BOB, async () => {
      await expect(db.query("select public.set_member_role($1, 'member')", [bobMember])).rejects.toThrow(/last_admin/)
    })
    const r = await db.query<{ role: string }>('select role from public.trip_members where id = $1', [bobMember])
    expect(r.rows[0]!.role).toBe('admin')
    // restore for later tests
    await as(BOB, () => db.query("select public.set_member_role($1, 'admin')", [aliceMember]))
  })

  it('an admin cannot mark the last active admin as left', async () => {
    await as(ALICE, () => db.query("select public.set_member_role($1, 'member')", [bobMember]))
    await as(ALICE, async () => {
      await expect(
        db.query("select public.set_member_participation($1, null, null, 'left')", [aliceMember]),
      ).rejects.toThrow(/last_admin/)
    })
  })

  it('admins can mark a member as left; the window is stored and enforced', async () => {
    await as(ALICE, () =>
      db.query(
        "select public.set_member_participation($1, '2026-12-02 00:00+00', '2026-12-04 10:00+00', 'left')",
        [bobMember],
      ),
    )
    const r = await db.query<{ status: string; until: string }>(
      "select status, to_char(participates_until at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as until from public.trip_members where id = $1",
      [bobMember],
    )
    expect(r.rows[0]).toEqual({ status: 'left', until: '2026-12-04 10:00' })

    // 'left' without an explicit time defaults to now()
    await as(ALICE, () => db.query("select public.set_member_participation($1, null, null, 'active')", [bobMember]))
    await as(ALICE, () => db.query("select public.set_member_participation($1, null, null, 'left')", [bobMember]))
    const r2 = await db.query<{ has_end: boolean }>(
      'select (participates_until is not null) as has_end from public.trip_members where id = $1',
      [bobMember],
    )
    expect(r2.rows[0]!.has_end).toBe(true)
  })

  it('a left member keeps read access (needed for final settlement) but loses admin', async () => {
    await as(BOB, async () => {
      expect((await db.query('select id from public.trips where id = $1', [tripId])).rows).toHaveLength(1)
      await expect(db.query("select public.rotate_join_code($1)", [tripId])).rejects.toThrow(/not_trip_admin/)
    })
  })

  it('identity columns of a membership can never change, even for privileged code', async () => {
    await expect(
      db.query("update public.trip_members set joined_at = now() + interval '1 day' where id = $1", [bobMember]),
    ).rejects.toThrow(/immutable/)
    await expect(
      db.query('update public.trip_members set user_id = $1 where id = $2', [EVE, bobMember]),
    ).rejects.toThrow(/immutable/)
  })

  it('enforces a sane participation window', async () => {
    await expect(
      db.query(
        "update public.trip_members set participates_from = '2026-12-05', participates_until = '2026-12-01' where id = $1",
        [bobMember],
      ),
    ).rejects.toThrow(/trip_members_window_ordered/)
  })
})

describe('trip lifecycle', () => {
  let tripId: string
  let code: string

  beforeAll(async () => {
    tripId = await createTrip(ALICE, 'Lifecycle Trip')
    code = await codeOf(tripId)
    await as(BOB, () => db.query('select public.join_trip($1)', [code]))
  })

  it('supports planning -> ongoing -> completed -> ongoing and sets closed_at', async () => {
    await as(ALICE, () => db.query("select public.set_trip_status($1, 'ongoing')", [tripId]))
    await as(ALICE, () => db.query("select public.close_trip($1, public.trip_ledger_fingerprint($1))", [tripId]))
    let r = await db.query<{ status: string; closed: boolean }>(
      'select status, (closed_at is not null) as closed from public.trips where id = $1',
      [tripId],
    )
    expect(r.rows[0]).toEqual({ status: 'completed', closed: true })

    await as(ALICE, () => db.query("select public.reopen_trip($1)", [tripId]))
    r = await db.query('select status, (closed_at is not null) as closed from public.trips where id = $1', [tripId])
    expect(r.rows[0]).toEqual({ status: 'ongoing', closed: false })
  })

  it('rejects no-op and invalid transitions', async () => {
    await as(ALICE, async () => {
      await expect(db.query("select public.set_trip_status($1, 'ongoing')", [tripId])).rejects.toThrow(/status_unchanged/)
    })
    await as(ALICE, () => db.query("select public.close_trip($1, public.trip_ledger_fingerprint($1))", [tripId]))
    await as(ALICE, async () => {
      await expect(db.query("select public.set_trip_status($1, 'planning')", [tripId])).rejects.toThrow(/use_reopen_trip/)
    })
  })

  it('a completed trip is frozen: settings, membership and new joins are rejected', async () => {
    await as(ALICE, async () => {
      const upd = await db.query("update public.trips set name = 'late edit' where id = $1", [tripId])
      expect(upd.affectedRows).toBe(0)
    })
    await as(ALICE, async () => {
      await expect(db.query('select public.rotate_join_code($1)', [tripId])).rejects.toThrow(/trip_completed/)
    })
    const bob = await memberId(tripId, BOB)
    await as(ALICE, async () => {
      await expect(db.query("select public.set_member_role($1, 'admin')", [bob])).rejects.toThrow(/trip_completed/)
    })
    await as(CARA, async () => {
      await expect(db.query('select public.join_trip($1)', [code])).rejects.toThrow(/trip_completed/)
    })
  })

  it('a member cannot reopen or close the trip', async () => {
    await as(BOB, async () => {
      await expect(db.query("select public.set_trip_status($1, 'ongoing')", [tripId])).rejects.toThrow(/not_trip_admin/)
    })
  })

  it('the status/closed_at pairing is enforced by a table constraint', async () => {
    await expect(
      db.query("update public.trips set status = 'completed', closed_at = null where id = $1", [tripId]),
    ).rejects.toThrow(/trips_closed_matches_status/)
  })
})

// ---------------------------------------------------------------- Phase 2 ----
describe('phase 2: trip creation with a return destination', () => {
  async function create(userId: string, sql: string): Promise<string> {
    return as(userId, async () => (await db.query<{ id: string }>(`select ${sql} as id`)).rows[0]!.id)
  }

  it('stores the return destination, planning status and admin membership atomically', async () => {
    const id = await create(
      ALICE,
      `public.create_trip('Manali Diaries','IIT Patna','Manali','2026-12-15','2026-12-22','INR','Asia/Kolkata','IIT Patna Hostel')`,
    )
    const t = await db.query<Record<string, unknown>>(
      'select name, origin_label, destination_label, return_label, currency_code, status, created_by from public.trips where id = $1',
      [id],
    )
    expect(t.rows[0]).toEqual({
      name: 'Manali Diaries',
      origin_label: 'IIT Patna',
      destination_label: 'Manali',
      return_label: 'IIT Patna Hostel',
      currency_code: 'INR',
      status: 'planning',
      created_by: ALICE,
    })
    const m = await db.query('select role from public.trip_members where trip_id = $1', [id])
    expect(m.rows).toEqual([{ role: 'admin' }])
  })

  it('blank return destination means "return to the starting location" (NULL)', async () => {
    const id = await create(ALICE, `public.create_trip('A','Patna','Goa','2026-12-15','2026-12-22','INR','Asia/Kolkata','   ')`)
    const t = await db.query<{ return_label: string | null }>('select return_label from public.trips where id = $1', [id])
    expect(t.rows[0]!.return_label).toBeNull()
  })

  it('five-argument calls from Phase 1 still work and default to INR', async () => {
    const id = await create(ALICE, `public.create_trip('B','Patna','Goa','2026-12-15','2026-12-22')`)
    const t = await db.query<{ currency_code: string }>('select currency_code from public.trips where id = $1', [id])
    expect(t.rows[0]!.currency_code).toBe('INR')
  })

  it('rejects unsupported currencies, bad dates and unauthenticated callers, creating nothing', async () => {
    const before = await db.query<{ n: number }>('select count(*)::int as n from public.trips')
    await as(ALICE, async () => {
      await expect(db.query("select public.create_trip('x','a','b','2026-12-01','2026-12-02','XYZ')")).rejects.toThrow(/unsupported_currency/)
    })
    await as(ALICE, async () => {
      await expect(db.query("select public.create_trip('x','a','b','2026-12-02','2026-12-01')")).rejects.toThrow(/invalid_dates/)
    })
    await as(ALICE, async () => {
      await expect(db.query("select public.create_trip('x','a','b',null,'2026-12-01')")).rejects.toThrow(/invalid_dates/)
    })
    await as(ALICE, async () => {
      await expect(db.query("select public.create_trip('', 'a','b','2026-12-01','2026-12-02')")).rejects.toThrow(/check constraint/)
    })
    await as(null, async () => {
      await expect(db.query("select public.create_trip('x','a','b','2026-12-01','2026-12-02')")).rejects.toThrow(/permission denied/)
    }, 'anon')
    const after = await db.query<{ n: number }>('select count(*)::int as n from public.trips')
    expect(after.rows[0]!.n).toBe(before.rows[0]!.n)
  })

  it('a same-day trip is allowed; a currency lower-case is normalised', async () => {
    const id = await create(ALICE, `public.create_trip('S','a','b','2026-12-01','2026-12-01',' usd ')`)
    const t = await db.query<{ currency_code: string }>('select currency_code from public.trips where id = $1', [id])
    expect(t.rows[0]!.currency_code).toBe('USD')
  })

  it('the currency column cannot be rewritten by a client, and the list is enforced on the table', async () => {
    const id = await create(ALICE, `public.create_trip('C','a','b','2026-12-01','2026-12-02')`)
    await as(ALICE, async () => {
      await expect(db.query("update public.trips set currency_code = 'USD' where id = $1", [id])).rejects.toThrow(/permission denied/)
    })
    await expect(db.query("update public.trips set currency_code = 'ZZZ' where id = $1", [id])).rejects.toThrow(/trips_currency_supported/)
  })
})

describe('phase 2: admin-only trip settings', () => {
  let tripId: string
  let code: string

  beforeAll(async () => {
    tripId = await createTrip(ALICE, 'Settings Trip')
    code = await codeOf(tripId)
    await as(BOB, async () => {
      await db.query('select public.join_trip($1)', [code])
    })
  })

  it('an admin can edit only settings columns, and the version increments', async () => {
    await as(ALICE, async () => {
      const r = await db.query<{ version: number; return_label: string }>(
        `update public.trips
            set name = 'Renamed', destination_label = 'Jaipur', return_label = 'Patna', end_date = '2026-12-08'
          where id = $1 returning version, return_label`,
        [tripId],
      )
      expect(r.rows[0]).toEqual({ version: 2, return_label: 'Patna' })
    })
  })

  it('an admin cannot set an end date before the start date', async () => {
    await as(ALICE, async () => {
      await expect(db.query("update public.trips set end_date = '2026-11-01' where id = $1", [tripId])).rejects.toThrow(
        /trips_dates_ordered/,
      )
    })
  })

  it('a regular member changes nothing (RLS filters the row) and cannot touch protected columns', async () => {
    await as(BOB, async () => {
      const r = await db.query("update public.trips set name = 'Bob was here' where id = $1", [tripId])
      expect(r.affectedRows).toBe(0)
    })
    for (const col of ["join_code = 'AAAAAAAA'", "status = 'completed'", "currency_code = 'USD'", 'created_by = created_by', "join_enabled = false"]) {
      await as(BOB, async () => {
        await expect(db.query(`update public.trips set ${col} where id = $1`, [tripId])).rejects.toThrow(/permission denied/)
      })
    }
    const r = await db.query<{ name: string }>('select name from public.trips where id = $1', [tripId])
    expect(r.rows[0]!.name).toBe('Renamed')
  })

  it('a member cannot promote themselves by any client path', async () => {
    await as(BOB, async () => {
      await expect(
        db.query("update public.trip_members set role = 'admin' where trip_id = $1 and user_id = $2", [tripId, BOB]),
      ).rejects.toThrow(/permission denied/)
    })
    await as(BOB, async () => {
      await expect(
        db.query('select public.set_member_role((select id from public.trip_members where trip_id = $1 and user_id = $2), $3)', [tripId, BOB, 'admin']),
      ).rejects.toThrow(/not_trip_admin/)
    })
  })

  it('an unrelated user cannot read or edit it', async () => {
    await as(EVE, async () => {
      expect((await db.query('select id from public.trips where id = $1', [tripId])).rows).toHaveLength(0)
      expect((await db.query("update public.trips set name = 'x' where id = $1", [tripId])).affectedRows).toBe(0)
    })
  })

  it('members list shows names and roles to co-members only', async () => {
    await as(BOB, async () => {
      const r = await db.query<{ user_id: string; role: string; display_name: string }>(
        `select m.user_id, m.role, p.display_name
           from public.trip_members m join public.profiles p on p.id = m.user_id
          where m.trip_id = $1 order by m.joined_at, m.id`,
        [tripId],
      )
      expect(r.rows.map((x) => [x.user_id, x.role])).toEqual([
        [ALICE, 'admin'],
        [BOB, 'member'],
      ])
      expect(r.rows[0]!.display_name).toBe('Alice Admin')
    })
    await as(EVE, async () => {
      expect((await db.query('select id from public.trip_members where trip_id = $1', [tripId])).rows).toHaveLength(0)
    })
  })

  it('preview shows the host name and flags existing members; join stays idempotent', async () => {
    await as(BOB, async () => {
      const r = await db.query<{ host_name: string; already_member: boolean; active_members: number }>(
        'select host_name, already_member, active_members from public.preview_trip($1)',
        [code],
      )
      expect(r.rows[0]).toEqual({ host_name: 'Alice Admin', already_member: true, active_members: 2 })
      await db.query('select public.join_trip($1)', [code])
      await db.query('select public.join_trip($1)', [code])
    })
    const n = await db.query<{ n: number }>('select count(*)::int as n from public.trip_members where trip_id = $1 and user_id = $2', [tripId, BOB])
    expect(n.rows[0]!.n).toBe(1)
  })

  it('an invite never grants admin, and a completed trip refuses new members', async () => {
    await as(ALICE, async () => {
      await db.query("select public.set_trip_status($1, 'ongoing')", [tripId])
      await db.query("select public.close_trip($1, public.trip_ledger_fingerprint($1))", [tripId])
    })
    await as(CARA, async () => {
      await expect(db.query('select public.join_trip($1)', [code])).rejects.toThrow(/trip_completed/)
    })
    const c = await db.query('select 1 from public.trip_members where trip_id = $1 and user_id = $2', [tripId, CARA])
    expect(c.rows).toHaveLength(0)
    const roles = await db.query<{ role: string }>('select role from public.trip_members where trip_id = $1 and user_id = $2', [tripId, BOB])
    expect(roles.rows[0]!.role).toBe('member')
    // A completed trip is frozen even for its admin.
    await as(ALICE, async () => {
      expect((await db.query("update public.trips set name = 'late edit' where id = $1", [tripId])).affectedRows).toBe(0)
    })
  })
})

describe('hosted-project verification script', () => {
  it('supabase/tests/verify_security.sql passes (and leaves no data behind)', async () => {
    const before = await db.query<{ n: number }>('select count(*)::int as n from public.trips')
    const script = readFileSync(
      fileURLToPath(new URL('../../supabase/tests/verify_security.sql', import.meta.url)),
      'utf8',
    )
    await db.exec(script)
    const after = await db.query<{ n: number }>('select count(*)::int as n from public.trips')
    expect(after.rows[0]!.n).toBe(before.rows[0]!.n)
  })
})

describe('historical data protection', () => {
  it('memberships and trips cannot be hard-deleted while referenced', async () => {
    const tripId = await createTrip(ALICE, 'Delete Guard')
    await expect(db.query('delete from public.trips where id = $1', [tripId])).rejects.toThrow(/foreign key|violates/)
    await expect(db.query('delete from public.profiles where id = $1', [ALICE])).rejects.toThrow(/foreign key|violates/)
  })
})
