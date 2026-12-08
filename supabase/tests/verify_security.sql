-- =============================================================================
-- verify_security.sql — run this in the Supabase SQL editor AFTER applying
-- ALL migrations (0001–0011) to confirm Row-Level Security really holds on YOUR project.
--
-- It creates throw-away users/trips, issues requests as the `anon` and
-- `authenticated` database roles (exactly what the public API uses), asserts the
-- expected allow/deny results, then ROLLS EVERYTHING BACK. No data is kept.
--
-- Expected result: the final query returns  "ALL SECURITY CHECKS PASSED".
-- Any failed assertion stops the script with a message naming the check.
-- The same script is also executed by tests/db/rls.test.ts against PGlite.
-- =============================================================================
begin;

-- Run one statement as a given user (NULL = anon). Returns rows touched / error text.
create function pg_temp.run_as(uid uuid, stmt text, out affected bigint, out err text)
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  execute 'set local role ' || case when uid is null then 'anon' else 'authenticated' end;
  begin
    execute stmt;
    get diagnostics affected = row_count;
  exception when others then
    err := sqlerrm;
    affected := null;
  end;
  execute 'reset role';
end;
$$;

do $$
declare
  alice uuid := gen_random_uuid();
  bob   uuid := gen_random_uuid();
  eve   uuid := gen_random_uuid();
  trip  uuid;
  code  text;
  bob_member uuid;
  r record;
begin
  insert into auth.users (id, email) values
    (alice, 'verify-alice@example.invalid'),
    (bob,   'verify-bob@example.invalid'),
    (eve,   'verify-eve@example.invalid');

  -- profiles are created by trigger
  assert (select count(*) from public.profiles where id in (alice, bob, eve)) = 3,
    'CHECK 1 failed: profiles were not auto-created for new auth users';

  -- anon cannot read private tables or call RPCs
  assert (select err from pg_temp.run_as(null, 'select * from public.trips')) ilike '%permission denied%',
    'CHECK 2 failed: anon can read trips';
  assert (select err from pg_temp.run_as(null, 'select * from public.trip_members')) ilike '%permission denied%',
    'CHECK 3 failed: anon can read trip_members';
  assert (select err from pg_temp.run_as(null, 'select * from public.profiles')) ilike '%permission denied%',
    'CHECK 4 failed: anon can read profiles';
  assert (select err from pg_temp.run_as(null, 'select public.join_trip(''ABCDEFGH'')')) ilike '%permission denied%',
    'CHECK 5 failed: anon can call join_trip';

  -- Alice creates a trip through the trusted RPC
  assert (select err from pg_temp.run_as(alice,
      'select public.create_trip(''__verify__'', ''A'', ''B'', ''2026-12-01'', ''2026-12-05'')')) is null,
    'CHECK 6 failed: create_trip errored for a signed-in user';
  select id, join_code into trip, code from public.trips where name = '__verify__';
  assert trip is not null, 'CHECK 6 failed: trip row missing';
  assert (select role::text from public.trip_members where trip_id = trip and user_id = alice) = 'admin',
    'CHECK 7 failed: creator is not an admin';

  -- Eve (not a member) sees and changes nothing
  assert (select affected from pg_temp.run_as(eve, 'select * from public.trips')) = 0,
    'CHECK 8 failed: a non-member can see trips';
  assert (select affected from pg_temp.run_as(eve, 'select * from public.trip_members')) = 0,
    'CHECK 9 failed: a non-member can see trip_members';
  assert (select affected from pg_temp.run_as(eve, format('update public.trips set name = ''pwn'' where id = %L', trip))) = 0,
    'CHECK 10 failed: a non-member can update a trip';
  assert (select err from pg_temp.run_as(eve,
      format('insert into public.trip_members (trip_id, user_id, role) values (%L, %L, ''admin'')', trip, eve))) ilike '%permission denied%',
    'CHECK 11 failed: a non-member can insert a membership';
  assert (select affected from pg_temp.run_as(eve, format('select * from public.profiles where id = %L', alice))) = 0,
    'CHECK 12 failed: a stranger can read another user''s profile';

  -- Join code flow: knowing the code grants nothing until join_trip succeeds
  assert (select err from pg_temp.run_as(bob, 'select public.join_trip(''ZZZZZZZZ'')')) ilike '%invalid_join_code%',
    'CHECK 13 failed: an invalid join code was accepted';
  assert (select affected from pg_temp.run_as(bob, format('select * from public.trips where id = %L', trip))) = 0,
    'CHECK 14 failed: holding a code leaked trip data before joining';
  assert (select err from pg_temp.run_as(bob, format('select public.join_trip(%L)', code))) is null,
    'CHECK 15 failed: joining with a valid code failed';
  select id into bob_member from public.trip_members where trip_id = trip and user_id = bob;
  assert (select role::text from public.trip_members where id = bob_member) = 'member',
    'CHECK 16 failed: joiner did not become a plain member';
  -- Phase 6: in a planning trip the default physical start is the planned trip start.
  assert (select joined_at is not null
                 and participates_from = (t.start_date::timestamp at time zone t.timezone)
          from public.trip_members m join public.trips t on t.id = m.trip_id where m.id = bob_member),
    'CHECK 17 failed: join time not recorded or participation default wrong';
  assert (select affected from pg_temp.run_as(bob, format('select * from public.trips where id = %L', trip))) = 1,
    'CHECK 18 failed: a member cannot read their trip';

  -- A member cannot elevate themselves by any client path
  assert (select err from pg_temp.run_as(bob,
      format('update public.trip_members set role = ''admin'' where id = %L', bob_member))) ilike '%permission denied%',
    'CHECK 19 failed: member could UPDATE own role';
  assert (select err from pg_temp.run_as(bob,
      format('select public.set_member_role(%L, ''admin'')', bob_member))) ilike '%not_trip_admin%',
    'CHECK 20 failed: member could call set_member_role';
  assert (select err from pg_temp.run_as(bob,
      format('insert into public.trip_members (trip_id, user_id, role) values (%L, %L, ''admin'')', trip, bob))) ilike '%permission denied%',
    'CHECK 21 failed: member could insert a second admin row';
  assert (select err from pg_temp.run_as(bob, format('update public.trips set status = ''completed'' where id = %L', trip))) ilike '%permission denied%',
    'CHECK 22 failed: member could change the trip status column';
  assert (select err from pg_temp.run_as(bob, format('select public.rotate_join_code(%L)', trip))) ilike '%not_trip_admin%',
    'CHECK 23 failed: member could rotate the join code';
  assert (select role::text from public.trip_members where id = bob_member) = 'member',
    'CHECK 24 failed: role changed despite denials';

  -- Admin powers + last-admin protection
  assert (select err from pg_temp.run_as(alice, format('select public.set_member_role(%L, ''admin'')', bob_member))) is null,
    'CHECK 25 failed: admin could not promote a member';
  assert (select err from pg_temp.run_as(alice,
      format('select public.set_member_role(%L, ''member'')',
             (select id from public.trip_members where trip_id = trip and user_id = alice)))) is null,
    'CHECK 26 failed: admin could not step down while another admin exists';
  assert (select err from pg_temp.run_as(bob,
      format('select public.set_member_role(%L, ''member'')', bob_member))) ilike '%last_admin%',
    'CHECK 27 failed: the last active admin could be demoted';

  -- Profile privacy between co-members vs strangers
  assert (select affected from pg_temp.run_as(bob, format('select * from public.profiles where id = %L', alice))) = 1,
    'CHECK 28 failed: co-members cannot read each other''s profile';
  assert (select affected from pg_temp.run_as(bob, format('select * from public.profiles where id = %L', eve))) = 0,
    'CHECK 29 failed: a member can read a stranger''s profile';

  -- Historical safety
  begin
    delete from public.trips where id = trip;
    raise exception 'CHECK 30 failed: a referenced trip could be hard-deleted';
  exception when restrict_violation or foreign_key_violation then
    null; -- expected: ON DELETE RESTRICT protects historical data
  end;
end;
$$;

-- ----------------------------------------------------- Phase 3: itinerary ----
-- Requires migration 0003. Same pattern: throw-away users, real roles, rolled back.
do $$
declare
  alice uuid := gen_random_uuid();
  bob   uuid := gen_random_uuid();
  eve   uuid := gen_random_uuid();
  trip  uuid;
  code  text;
  rev   bigint;
  origin_id uuid;
  dest_id   uuid;
begin
  insert into auth.users (id, email) values
    (alice, 'verify3-alice@example.invalid'),
    (bob,   'verify3-bob@example.invalid'),
    (eve,   'verify3-eve@example.invalid');

  perform set_config('request.jwt.claim.sub', alice::text, true);
  set local role authenticated;
  trip := public.create_trip('__verify_route__', 'Patna', 'Manali', '2026-12-01', '2026-12-05');
  reset role;
  select join_code into code from public.trips where id = trip;
  perform set_config('request.jwt.claim.sub', bob::text, true);
  set local role authenticated;
  perform public.join_trip(code);
  reset role;

  assert (select err from pg_temp.run_as(eve, format('select public.ensure_route(%L)', trip))) ilike '%not_trip_member%',
    'CHECK 31 failed: a non-member could initialise a route';
  assert (select err from pg_temp.run_as(null, format('select public.get_route(%L)', trip))) ilike '%permission denied%',
    'CHECK 32 failed: anon can call get_route';
  assert (select err from pg_temp.run_as(bob, format('select public.ensure_route(%L)', trip))) is null,
    'CHECK 33 failed: a member could not initialise the route';
  assert (select err from pg_temp.run_as(alice, format('select public.ensure_route(%L)', trip))) is null,
    'CHECK 34 failed: ensure_route is not idempotent';
  assert (select count(*) from public.stops where trip_id = trip) = 3
     and (select count(*) from public.legs where trip_id = trip) = 2,
    'CHECK 35 failed: initial itinerary is not exactly 3 stops and 2 legs';

  assert (select affected from pg_temp.run_as(eve, 'select * from public.stops')) = 0
     and (select affected from pg_temp.run_as(eve, 'select * from public.legs')) = 0
     and (select affected from pg_temp.run_as(eve, 'select * from public.stop_layout')) = 0
     and (select affected from pg_temp.run_as(eve, 'select * from public.trip_routes')) = 0,
    'CHECK 36 failed: a non-member can read route tables';
  assert (select affected from pg_temp.run_as(bob, 'select * from public.stops')) = 3,
    'CHECK 37 failed: a member cannot read the route';

  select revision into rev from public.trip_routes where trip_id = trip;
  select id into origin_id from public.stops where trip_id = trip and anchor = 'origin';
  select id into dest_id from public.stops where trip_id = trip and anchor = 'destination';

  assert (select err from pg_temp.run_as(eve,
      format('select public.insert_stop(%L, %s, ''x'', ''activity'', null, ''exploration'')', trip, rev))) ilike '%not_trip_member%',
    'CHECK 38 failed: a non-member could insert a stop';
  assert (select err from pg_temp.run_as(bob,
      format('select public.insert_stop(%L, %s, ''Delhi'', ''transit'', null, null, %L)', trip, rev, origin_id))) is null,
    'CHECK 39 failed: a member could not insert a stop';
  assert (select err from pg_temp.run_as(alice,
      format('select public.insert_stop(%L, %s, ''Stale'', ''activity'', null, ''exploration'')', trip, rev))) ilike '%route_conflict%',
    'CHECK 40 failed: a stale revision was accepted';
  assert (select count(*) from public.stops where trip_id = trip and deleted_at is null) = 4
     and (select count(*) from public.legs where trip_id = trip and deleted_at is null) = 3,
    'CHECK 41 failed: insert did not produce exactly one new stop and one new leg';

  assert (select err from pg_temp.run_as(bob, format('update public.stops set section = ''return'' where id = %L', dest_id))) ilike '%permission denied%',
    'CHECK 42 failed: a client could UPDATE a structural column';
  assert (select err from pg_temp.run_as(bob, format('delete from public.stops where id = %L', dest_id))) ilike '%permission denied%',
    'CHECK 43 failed: a client could hard-delete a stop';
  assert (select err from pg_temp.run_as(bob, format('insert into public.legs (trip_id, from_stop_id, to_stop_id) values (%L, %L, %L)', trip, origin_id, dest_id))) ilike '%permission denied%',
    'CHECK 44 failed: a client could insert a leg';
  assert (select err from pg_temp.run_as(alice,
      format('select public.delete_stop(%L, %s, %L)', trip, (select revision from public.trip_routes where trip_id = trip), dest_id))) ilike '%anchor_protected%',
    'CHECK 45 failed: the destination endpoint could be deleted';
  assert (select affected from pg_temp.run_as(eve, format('update public.legs set mode = ''car'' where trip_id = %L', trip))) = 0,
    'CHECK 46 failed: a non-member could change a leg';
  assert (select affected from pg_temp.run_as(bob, format('update public.legs set mode = ''train'' where trip_id = %L', trip))) = 3,
    'CHECK 47 failed: a member could not change leg modes';

  perform public.route_assert_valid(trip); -- raises route_corrupt if the chain is broken
end;
$$;

-- ------------------------------------------------- Phase 4: location groups ----
-- Requires migration 0004. Same pattern: throw-away users, real roles, rolled back.
do $$
declare
  alice uuid := gen_random_uuid();
  bob   uuid := gen_random_uuid();
  eve   uuid := gen_random_uuid();
  trip  uuid;
  code  text;
  rev   bigint;
  origin_id uuid;
  grp   uuid;
  res   jsonb;
begin
  insert into auth.users (id, email) values
    (alice, 'verify4-alice@example.invalid'),
    (bob,   'verify4-bob@example.invalid'),
    (eve,   'verify4-eve@example.invalid');

  perform set_config('request.jwt.claim.sub', alice::text, true);
  set local role authenticated;
  trip := public.create_trip('__verify_groups__', 'Patna', 'Manali', '2026-12-01', '2026-12-05');
  perform public.ensure_route(trip);
  reset role;
  select join_code into code from public.trips where id = trip;
  perform set_config('request.jwt.claim.sub', bob::text, true);
  set local role authenticated;
  perform public.join_trip(code);
  reset role;

  select revision into rev from public.trip_routes where trip_id = trip;
  select id into origin_id from public.stops where trip_id = trip and anchor = 'origin';

  assert (select err from pg_temp.run_as(eve,
      format('select public.insert_stop(%L, %s, ''Station'', ''transit'', null, null, %L, ''first'', null, ''Delhi'')', trip, rev, origin_id))) ilike '%not_trip_member%',
    'CHECK 48 failed: a non-member could create a location group';
  assert (select err from pg_temp.run_as(bob,
      format('select public.insert_stop(%L, %s, ''Station'', ''transit'', null, null, %L, ''first'', null, ''Delhi'')', trip, rev, origin_id))) is null,
    'CHECK 49 failed: a member could not create a location group with its first stop';
  select id into grp from public.location_groups where trip_id = trip and deleted_at is null;
  assert grp is not null
     and (select count(*) from public.stops where trip_id = trip and group_id = grp and deleted_at is null) = 1,
    'CHECK 50 failed: the new group does not contain exactly its first stop';

  assert (select affected from pg_temp.run_as(eve, 'select * from public.location_groups')) = 0
     and (select affected from pg_temp.run_as(eve, 'select * from public.group_layout')) = 0,
    'CHECK 51 failed: a non-member can read location groups';
  assert (select affected from pg_temp.run_as(bob, 'select * from public.location_groups')) = 1,
    'CHECK 52 failed: a member cannot read the location group';

  assert (select err from pg_temp.run_as(bob, format('update public.stops set group_id = null where trip_id = %L', trip))) ilike '%permission denied%',
    'CHECK 53 failed: a client could change group membership directly';
  assert (select err from pg_temp.run_as(bob, format('insert into public.location_groups (trip_id, name) values (%L, ''x'')', trip))) ilike '%permission denied%',
    'CHECK 54 failed: a client could insert a location group directly';
  assert (select affected from pg_temp.run_as(eve, format('update public.location_groups set name = ''x'' where id = %L', grp))) = 0,
    'CHECK 55 failed: a non-member could rename a group';
  assert (select affected from pg_temp.run_as(bob, format('update public.location_groups set name = ''New Delhi'' where id = %L', grp))) = 1,
    'CHECK 56 failed: a member could not rename a group';

  assert (select err from pg_temp.run_as(alice, format('select public.ungroup(%L, %s, %L)', trip, rev, grp))) ilike '%route_conflict%',
    'CHECK 57 failed: a stale revision was accepted by ungroup';
  assert (select err from pg_temp.run_as(eve, format('select public.set_group_position(%L, %L, 10, 10)', trip, grp))) ilike '%not_trip_member%',
    'CHECK 58 failed: a non-member could move a group on the canvas';
  assert (select err from pg_temp.run_as(alice,
      format('select public.ungroup(%L, %s, %L)', trip, (select revision from public.trip_routes where trip_id = trip), grp))) is null,
    'CHECK 59 failed: a member could not ungroup';
  assert (select count(*) from public.stops where trip_id = trip and deleted_at is null) = 4
     and (select count(*) from public.legs where trip_id = trip and deleted_at is null) = 3,
    'CHECK 60 failed: ungroup changed the stops or legs';

  perform public.route_assert_valid(trip);
end;
$$;

-- ------------------------------------------------------ Phase 5: timing ----
-- Requires migration 0005. Same pattern: throw-away users, real roles, rolled back.
do $$
declare
  alice uuid := gen_random_uuid();
  bob   uuid := gen_random_uuid();
  eve   uuid := gen_random_uuid();
  trip  uuid;
  code  text;
  dest  uuid;
  leg1  uuid;
begin
  insert into auth.users (id, email) values
    (alice, 'verify5-alice@example.invalid'),
    (bob,   'verify5-bob@example.invalid'),
    (eve,   'verify5-eve@example.invalid');

  perform set_config('request.jwt.claim.sub', alice::text, true);
  set local role authenticated;
  trip := public.create_trip('__verify_timing__', 'Patna', 'Manali', '2026-12-15', '2026-12-20');
  perform public.ensure_route(trip);
  reset role;
  select join_code into code from public.trips where id = trip;
  perform set_config('request.jwt.claim.sub', bob::text, true);
  set local role authenticated;
  perform public.join_trip(code);
  reset role;

  select id into dest from public.stops where trip_id = trip and anchor = 'destination';
  select id into leg1 from public.legs where trip_id = trip and to_stop_id = dest;

  assert (select affected from pg_temp.run_as(eve, format(
      'update public.stops set arrival_at = ''2026-12-16T05:30:00Z'', schedule_tentative = true where id = %L', dest))) = 0,
    'CHECK 61 failed: a non-member could change a stop schedule';
  assert (select affected from pg_temp.run_as(bob, format(
      'update public.stops set arrival_at = ''2026-12-16T05:30:00Z'', departure_at = ''2026-12-15T18:30:00Z'', departure_time_tbd = true, schedule_tentative = true, status = ''in_progress'' where id = %L', dest))) = 1,
    'CHECK 62 failed: a member could not set a date-only departure, tentative flag and In progress status';
  assert (select err from pg_temp.run_as(bob, format(
      'update public.stops set departure_at = ''2026-12-16T03:30:00Z'', departure_time_tbd = false where id = %L', dest))) ilike '%invalid_stop_times%',
    'CHECK 63 failed: a stop departing before it arrives was accepted';
  assert (select err from pg_temp.run_as(bob, format(
      'update public.legs set departure_at = ''2026-12-16T16:30:00Z'', arrival_at = ''2026-12-16T05:30:00Z'' where id = %L', leg1))) ilike '%invalid_leg_times%',
    'CHECK 64 failed: a journey arriving before it departs was accepted';
  assert (select affected from pg_temp.run_as(bob, format(
      'update public.legs set departure_at = ''2026-12-16T16:30:00Z'', arrival_at = ''2026-12-17T05:30:00Z'' where id = %L', leg1))) = 1,
    'CHECK 65 failed: a member could not save an overnight journey';
  assert (select err from pg_temp.run_as(bob, format(
      'update public.stops set arrival_time_tbd = true, arrival_at = null where id = %L', dest))) ilike '%tbd_needs_value%',
    'CHECK 66 failed: a date-only flag was accepted without a date';
  assert (select err from pg_temp.run_as(bob, format(
      'select public.timing_in_order(%L, now(), false, now(), false)', trip))) ilike '%permission denied%',
    'CHECK 67 failed: clients can call the internal timing helper';
end;
$$;

-- -------------------------------------------- Phase 6: participation ----
-- Requires migration 0006.
do $$
declare
  alice uuid := gen_random_uuid();
  bob   uuid := gen_random_uuid();
  eve   uuid := gen_random_uuid();
  trip  uuid;
  trip2 uuid;
  code  text;
  dest  uuid;
  leg1  uuid;
  bob_m uuid;
  ali_m uuid;
  foreign_m uuid;
  v_from timestamptz;
begin
  insert into auth.users (id, email) values
    (alice, 'verify6-alice@example.invalid'),
    (bob,   'verify6-bob@example.invalid'),
    (eve,   'verify6-eve@example.invalid');

  perform set_config('request.jwt.claim.sub', alice::text, true);
  set local role authenticated;
  trip  := public.create_trip('__verify_participation__', 'Patna', 'Manali', '2026-12-15', '2026-12-20');
  trip2 := public.create_trip('__verify_participation_2__', 'Patna', 'Goa', '2026-12-15', '2026-12-20');
  perform public.ensure_route(trip);
  reset role;
  select join_code into code from public.trips where id = trip;
  perform set_config('request.jwt.claim.sub', bob::text, true);
  set local role authenticated;
  perform public.join_trip(code);
  reset role;

  select id into dest from public.stops where trip_id = trip and anchor = 'destination';
  select id into leg1 from public.legs where trip_id = trip and to_stop_id = dest;
  select id, participates_from into bob_m, v_from from public.trip_members where trip_id = trip and user_id = bob;
  select id into ali_m from public.trip_members where trip_id = trip and user_id = alice;
  select id into foreign_m from public.trip_members where trip_id = trip2 and user_id = alice;

  assert v_from = ('2026-12-15'::timestamp at time zone 'Asia/Kolkata'),
    'CHECK 68 failed: a planning-trip joiner does not default to the planned trip start';
  assert (select err from pg_temp.run_as(bob, format(
      'select public.set_participation(%L, now(), null, null, null, %L, null)', bob_m, v_from))) ilike '%not_trip_admin%',
    'CHECK 69 failed: a member changed their own official participation';
  assert (select err from pg_temp.run_as(bob, format(
      'update public.trip_members set participates_until = now() + interval ''1 day'' where id = %L', bob_m))) ilike '%permission denied%',
    'CHECK 70 failed: a member wrote participation columns directly';
  assert (select err from pg_temp.run_as(alice, format(
      'select public.set_participation(%L, %L, %L, %L, null, %L, null)',
      bob_m, '2026-12-16T10:00:00+05:30', '2026-12-16T09:00:00+05:30', dest, v_from))) ilike '%invalid_participation%',
    'CHECK 71 failed: a participation end before its start was accepted';
  assert (select err from pg_temp.run_as(alice, format(
      'select public.set_participation(%L, %L, %L, %L, null, %L, null)',
      bob_m, '2026-12-16T10:00:00+05:30', '2026-12-19T10:00:00+05:30', dest, v_from))) is null,
    'CHECK 72 failed: an admin could not set a late join + early leave';
  assert (select status = 'active' and role = 'member' from public.trip_members where id = bob_m),
    'CHECK 73 failed: physically leaving changed workspace status or role';
  assert (select affected from pg_temp.run_as(bob, format('select id from public.trips where id = %L', trip))) = 1,
    'CHECK 74 failed: an early leaver lost read access';
  assert (select err from pg_temp.run_as(alice, format(
      'select public.set_participants(''stop'', %L, ''selected'', array[%L]::uuid[])', dest, foreign_m))) ilike '%invalid_participants%',
    'CHECK 75 failed: a participant from another trip was accepted';
  assert (select err from pg_temp.run_as(bob, format(
      'select public.set_participants(''leg'', %L, ''selected'', array[%L, %L]::uuid[])', leg1, ali_m, bob_m))) is null,
    'CHECK 76 failed: a member could not choose journey participants';
  assert (select err from pg_temp.run_as(eve, format(
      'select public.set_participants(''stop'', %L, ''all'')', dest))) ilike '%stop_not_found%',
    'CHECK 77 failed: an outsider could edit stop participants';
  assert (select err from pg_temp.run_as(bob, format(
      'update public.stops set participant_ids = array[%L]::uuid[] where id = %L', bob_m, dest))) ilike '%permission denied%',
    'CHECK 78 failed: participants were writable without the RPC';
  assert (select err from pg_temp.run_as(bob, format('select public.start_trip(%L)', trip))) ilike '%not_trip_admin%',
    'CHECK 79 failed: a member could start the trip';
  assert (select err from pg_temp.run_as(alice, format('select public.start_trip(%L)', trip))) is null,
    'CHECK 80 failed: the admin could not start the trip';
  -- (a separate statement: a statement cannot see changes made by functions it calls)
  assert (select status = 'ongoing' and started_at is not null from public.trips where id = trip),
    'CHECK 80b failed: starting the trip did not record status / started_at';
  assert (select err from pg_temp.run_as(eve, format(
      'select public.update_stop_fields(%L, ''{"name":"x"}'', ''{"name":"Manali"}'')', dest))) ilike '%stop_not_found%',
    'CHECK 81 failed: an outsider could edit a stop through update_stop_fields';
  assert (select err from pg_temp.run_as(bob, format(
      'select public.update_stop_fields(%L, ''{"order_key":"a"}'', ''{"order_key":"V"}'')', dest))) ilike '%invalid_fields%',
    'CHECK 82 failed: update_stop_fields accepted a structural column';
  assert (select err from pg_temp.run_as(bob, format(
      'select public.fields_conflicting(''{}''::jsonb, ''{}''::jsonb, ''{}''::jsonb, ''{}'', ''{}'') from public.trips where id = %L', trip)))
      ilike '%permission denied%',
    'CHECK 83 failed: clients can call the internal conflict helper';

  -- 0007: exactly one trip_members -> profiles foreign key, or the client's
  -- profiles(display_name) embed is ambiguous in the REST API (PGRST201).
  assert (select count(*) from pg_constraint
          where contype = 'f' and conrelid = 'public.trip_members'::regclass
            and confrelid = 'public.profiles'::regclass) = 1,
    'CHECK 84 failed: trip_members has more than one foreign key to profiles (apply 0007)';
end;
$$;

-- ------------------------------------------------- Phase 7: expenses ----
-- Requires migration 0008.
do $$
declare
  alice uuid := gen_random_uuid();
  bob   uuid := gen_random_uuid();
  eve   uuid := gen_random_uuid();
  trip  uuid;
  trip2 uuid;
  code  text;
  dest  uuid;
  bob_m uuid;
  ali_m uuid;
  foreign_m uuid;
  v_from timestamptz;
  v_exp uuid;
  both_json text;
  create_sql text;
begin
  insert into auth.users (id, email) values
    (alice, 'verify7-alice@example.invalid'),
    (bob,   'verify7-bob@example.invalid'),
    (eve,   'verify7-eve@example.invalid');

  perform set_config('request.jwt.claim.sub', alice::text, true);
  set local role authenticated;
  trip  := public.create_trip('__verify_expenses__', 'Delhi', 'Jaipur', '2026-12-15', '2026-12-20');
  trip2 := public.create_trip('__verify_expenses_2__', 'Delhi', 'Goa', '2026-12-15', '2026-12-20');
  perform public.ensure_route(trip);
  reset role;
  select join_code into code from public.trips where id = trip;
  perform set_config('request.jwt.claim.sub', bob::text, true);
  set local role authenticated;
  perform public.join_trip(code);
  reset role;

  select id into dest from public.stops where trip_id = trip and anchor = 'destination';
  select id, participates_from into bob_m, v_from from public.trip_members where trip_id = trip and user_id = bob;
  select id into ali_m from public.trip_members where trip_id = trip and user_id = alice;
  select id into foreign_m from public.trip_members where trip_id = trip2 and user_id = alice;
  -- Bob travels from 16 Dec 10:00.
  perform set_config('request.jwt.claim.sub', alice::text, true);
  set local role authenticated;
  perform public.set_participation(bob_m, '2026-12-16T10:00:00+05:30', null, null, null, v_from, null);
  reset role;

  both_json := jsonb_build_array(jsonb_build_object('member_id', ali_m), jsonb_build_object('member_id', bob_m))::text;
  create_sql := 'select public.create_expense(p_trip_id => %L, p_title => %L, p_amount_minor => %s, '
             || 'p_category => ''food'', p_occurred_at => %L, p_paid_by => %L, p_split_method => %L, '
             || 'p_allocations => %L::jsonb, p_override => %L)';

  assert (select err from pg_temp.run_as(null, 'select * from public.expenses')) ilike '%permission denied%',
    'CHECK 85 failed: anon can read expenses';
  assert (select err from pg_temp.run_as(bob, format(create_sql, trip, '__v_exp__', 120000,
      '2026-12-17T12:00:00+05:30', bob_m, 'equal', both_json, false))) is null,
    'CHECK 86 failed: a member could not record an expense';
  select id into v_exp from public.expenses where trip_id = trip and title = '__v_exp__';
  assert (select sum(amount_minor) from public.expense_allocations where expense_id = v_exp) = 120000
     and (select count(*) from public.expense_allocations where expense_id = v_exp) = 2,
    'CHECK 87 failed: the equal split was not stored as allocation rows summing to the amount';
  assert (select affected from pg_temp.run_as(eve, format('select * from public.expenses where trip_id = %L', trip))) = 0
     and (select affected from pg_temp.run_as(eve, format('select * from public.expense_allocations where trip_id = %L', trip))) = 0,
    'CHECK 88 failed: a non-member can read expenses or allocations';
  assert (select err from pg_temp.run_as(eve, format(create_sql, trip, 'x', 100,
      '2026-12-17T12:00:00+05:30', bob_m, 'equal', both_json, false))) ilike '%not_trip_member%',
    'CHECK 89 failed: a non-member could record an expense';
  assert (select err from pg_temp.run_as(bob, format(
      'insert into public.expenses (trip_id, title, amount_minor, category, occurred_at, split_method, paid_by, recorded_by) '
      || 'values (%L, ''x'', 1, ''food'', now(), ''equal'', %L, %L)', trip, bob_m, bob_m))) ilike '%permission denied%',
    'CHECK 90 failed: expenses are writable without the RPC';
  assert (select err from pg_temp.run_as(bob, format(
      'update public.expense_allocations set amount_minor = 1 where expense_id = %L', v_exp))) ilike '%permission denied%',
    'CHECK 91 failed: allocations are writable without the RPC';
  assert (select err from pg_temp.run_as(bob, format(create_sql, trip, 'x', 120000, '2026-12-17T12:00:00+05:30', bob_m, 'exact',
      jsonb_build_array(jsonb_build_object('member_id', ali_m, 'amount_minor', 60000),
                        jsonb_build_object('member_id', bob_m, 'amount_minor', 59999))::text, false)))
      ilike '%allocation_sum_mismatch%',
    'CHECK 92 failed: an exact split that does not sum to the amount was accepted';
  assert (select err from pg_temp.run_as(bob, format(create_sql, trip, 'x', 120000,
      '2026-12-15T20:00:00+05:30', ali_m, 'equal', both_json, true))) ilike '%beneficiary_not_eligible%',
    'CHECK 93 failed: a member charged someone before they joined (or used the admin override)';
  assert (select err from pg_temp.run_as(alice, format(create_sql, trip, 'x', 120000,
      '2026-12-15T20:00:00+05:30', ali_m, 'equal', both_json, false))) ilike '%override_required%',
    'CHECK 94 failed: an admin included an ineligible member without an explicit override';
  assert (select err from pg_temp.run_as(alice, format(create_sql, trip, '__v_override__', 120000,
      '2026-12-15T20:00:00+05:30', ali_m, 'equal', both_json, true))) is null,
    'CHECK 95 failed: an admin override was not accepted';
  -- (a separate statement: a statement cannot see changes made by functions it calls)
  assert (select override_by = ali_m from public.expenses where trip_id = trip and title = '__v_override__'),
    'CHECK 95b failed: an admin override was not recorded on the expense';
  assert (select err from pg_temp.run_as(bob, format(create_sql, trip, 'x', 120000, '2026-12-17T12:00:00+05:30', bob_m, 'equal',
      jsonb_build_array(jsonb_build_object('member_id', foreign_m))::text, false))) ilike '%invalid_beneficiary%',
    'CHECK 96 failed: a member of another trip was accepted as a beneficiary';
  assert (select err from pg_temp.run_as(eve, format(
      'select public.delete_expense(%L, 1)', v_exp))) ilike '%expense_not_found%',
    'CHECK 97 failed: an outsider could delete an expense';
  assert (select err from pg_temp.run_as(bob, format(
      'select public.expense_build_allocations(%L, 100, ''equal'', ''[]''::jsonb)', trip))) ilike '%permission denied%',
    'CHECK 98 failed: clients can call an internal expense helper';
  assert exists (select 1 from pg_trigger where tgname = 'expense_allocations_balanced'
                 and tgrelid = 'public.expense_allocations'::regclass and tgdeferrable and tginitdeferred),
    'CHECK 99 failed: the deferred allocation-sum constraint trigger is missing';
  assert (select err from pg_temp.run_as(bob, format(
      'select public.update_stop_fields(%L, ''{"est_cost_minor":1500000}'', ''{"est_cost_minor":null}'')', dest))) is null,
    'CHECK 100 failed: a member could not set a stop estimate';
  assert (select est_cost_minor from public.stops where id = dest) = 1500000,
    'CHECK 100b failed: the stop estimate was not stored';
  assert (select sum(amount_minor) from public.expenses where trip_id = trip and deleted_at is null) = 240000,
    'CHECK 101 failed: an estimate changed the actual total';
  assert (select count(*) from pg_constraint where contype = 'f' and conrelid = 'public.expenses'::regclass
            and confrelid = 'public.trip_members'::regclass) = 2,
    'CHECK 102 failed: expenses must have exactly two foreign keys to trip_members (paid_by, recorded_by)';
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    assert exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                   and schemaname = 'public' and tablename = 'expenses'),
      'CHECK 103 failed: expenses is not in the realtime publication';
  end if;
  -- 0009: the deferred balance check fires at COMMIT as the caller; it must run as its owner.
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
            and proname in ('expense_assert_balanced', 'expenses_check_balanced', 'expense_allocations_check_balanced')) = 3,
    'CHECK 104 failed: migration 0009 not applied (balance check must be SECURITY DEFINER, else every expense save fails at commit)';

  -- 0010: closing / reopening. Admin only, confirmed against the ledger fingerprint; a closed trip rejects expense writes.
  assert (select err from pg_temp.run_as(null, format('select public.close_trip(%L, ''x'')', trip))) ilike '%permission denied%',
    'CHECK 105 failed: anon can call close_trip';
  assert (select err from pg_temp.run_as(eve, format('select public.trip_ledger_fingerprint(%L)', trip))) ilike '%not_trip_member%',
    'CHECK 106 failed: a non-member can read the ledger fingerprint';
  assert (select err from pg_temp.run_as(bob, format('select public.close_trip(%L, public.trip_ledger_fingerprint(%L))', trip, trip))) ilike '%not_trip_admin%',
    'CHECK 107 failed: a member could close the trip';
  assert (select err from pg_temp.run_as(alice, format('select public.close_trip(%L, ''stale'')', trip))) ilike '%ledger_changed%',
    'CHECK 108 failed: close_trip accepted a stale ledger confirmation';
  assert (select err from pg_temp.run_as(alice, format('select public.set_trip_status(%L, ''completed'')', trip))) ilike '%use_close_trip%',
    'CHECK 109 failed: set_trip_status can still close a trip without the confirmation';
  assert (select err from pg_temp.run_as(alice, format('select public.close_trip(%L, public.trip_ledger_fingerprint(%L))', trip, trip))) is null,
    'CHECK 110 failed: the admin could not close the trip with a fresh confirmation';
  assert (select status = 'completed' and closed_at is not null and closed_by = ali_m from public.trips where id = trip),
    'CHECK 110b failed: close_trip did not record status / closed_at / closed_by';
  assert (select err from pg_temp.run_as(bob, format(create_sql, trip, 'late', 100,
      '2026-12-17T12:00:00+05:30', bob_m, 'equal', both_json, false))) ilike '%trip_completed%',
    'CHECK 111 failed: an expense was recorded on a completed trip';
  assert (select count(*) from pg_trigger t join pg_proc p on p.oid = t.tgfoid
          where p.proname = 'expense_guard_trip_open' and p.prosecdef and p.prosrc ilike '%for share%'
            and t.tgrelid in ('public.expenses'::regclass, 'public.expense_allocations'::regclass)) = 2,
    'CHECK 112 failed: the completed-trip guard trigger (FOR SHARE on the trip row) is missing';
  assert (select err from pg_temp.run_as(bob, format('select public.reopen_trip(%L)', trip))) ilike '%not_trip_admin%',
    'CHECK 113 failed: a member could reopen the trip';
  assert (select err from pg_temp.run_as(alice, format('select public.reopen_trip(%L)', trip))) is null,
    'CHECK 114 failed: the admin could not reopen the trip';
  assert (select status = 'ongoing' and closed_at is null and reopened_at is not null from public.trips where id = trip),
    'CHECK 114b failed: reopen_trip did not restore the open state';

  -- 0011: per-user demo trip. Signed-in users only; the helper is internal; the copy is private.
  assert (select err from pg_temp.run_as(null, 'select public.create_demo_trip()')) ilike '%permission denied%',
    'CHECK 115 failed: anon can call create_demo_trip';
  assert (select err from pg_temp.run_as(alice, format(
      'select public.demo_stop(%L, ''x'', ''activity'', null, ''exploration'', gen_random_uuid())', trip))) ilike '%permission denied%',
    'CHECK 116 failed: clients can call the internal demo_stop helper';
  assert (select prosecdef and 'search_path=""' = any (proconfig) from pg_proc
          where pronamespace = 'public'::regnamespace and proname = 'create_demo_trip'),
    'CHECK 117 failed: create_demo_trip must be SECURITY DEFINER with an empty search_path';
  if (select count(*) from auth.users where email in
      ('demo-riya@tripsplit.invalid', 'demo-karan@tripsplit.invalid', 'demo-neha@tripsplit.invalid')) = 3 then
    assert (select err from pg_temp.run_as(eve, 'select public.create_demo_trip()')) is null,
      'CHECK 118 failed: a signed-in user could not create the demo trip';
    assert (select affected from pg_temp.run_as(alice, format(
        'select 1 from public.expenses e join public.trips t on t.id = e.trip_id where t.created_by = %L and t.name = ''Manali Diaries (demo)''', eve))) = 0,
      'CHECK 118b failed: another user can read someone else''s demo trip';
    assert (select affected from pg_temp.run_as(eve, format(
        'select 1 from public.expenses e join public.trips t on t.id = e.trip_id where t.created_by = %L and t.name = ''Manali Diaries (demo)''', eve))) = 13,
      'CHECK 118c failed: the demo trip does not hold its 13 expenses';
  else
    raise notice 'CHECK 118 skipped: demo companions not created yet (supabase/seed/demo_companions.sql)';
  end if;
end;
$$;

rollback;

select 'ALL SECURITY CHECKS PASSED (all test data was rolled back)' as result;
