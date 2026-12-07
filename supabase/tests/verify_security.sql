-- =============================================================================
-- verify_security.sql — run this in the Supabase SQL editor AFTER applying
-- migration 0001 to confirm Row-Level Security really holds on YOUR project.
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
  assert (select joined_at is not null and participates_from = joined_at from public.trip_members where id = bob_member),
    'CHECK 17 failed: join time not recorded';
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

rollback;

select 'ALL SECURITY CHECKS PASSED (all test data was rolled back)' as result;
