-- =============================================================================
-- TripSplit — Phase 8: closing and reopening a trip
-- Migration 0010 (forward-only). Apply after 0001–0009, then re-run
-- supabase/tests/verify_security.sql.
--
--   * trip_ledger_fingerprint(trip)  a short hash of the live ledger state
--                                    (every expense id + version + deleted_at).
--                                    Any member may read it.
--   * close_trip(trip, fingerprint)  ADMIN only. Locks the trip row, re-computes
--                                    the fingerprint and refuses with
--                                    'ledger_changed' if any expense was added,
--                                    edited or deleted since the admin's
--                                    confirmation screen loaded. Then
--                                    planning/ongoing -> completed.
--   * reopen_trip(trip)              ADMIN only. completed -> ongoing.
--   * set_trip_status                keeps planning <-> ongoing only; closing
--                                    and reopening go through the two RPCs.
--   * expense write guard            a BEFORE trigger on expenses and
--                                    expense_allocations takes a FOR SHARE lock
--                                    on the trip row and rejects writes to a
--                                    completed trip.
--
-- Race safety: the expense RPCs check the trip status WITHOUT a lock, so on
-- their own a write could interleave with a close. The guard trigger closes
-- that gap. FOR SHARE conflicts with close_trip's FOR UPDATE:
--   * close first  -> the expense write waits, then re-reads the row, sees
--                     'completed' and fails with trip_completed;
--   * write first  -> close_trip waits for the write to commit, then its
--                     fingerprint (a new statement, a fresh snapshot) differs
--                     and it fails with ledger_changed.
-- So a closed trip's ledger is exactly the one the admin confirmed.
--
-- The report and settlement are derived live from that ledger, which a
-- completed trip freezes. No snapshot table is needed. Reopening and editing
-- changes the report, as it should.
-- =============================================================================

-- ----------------------------------------------------------------- columns ---
-- closed_by: trip_members.id of the admin who closed it. NO foreign key:
-- trips ↔ trip_members already has one relationship the client embeds, and a
-- second would make PostgREST embeds ambiguous (see 0007).
alter table public.trips
  add column closed_by   uuid,
  add column reopened_at timestamptz;

comment on column public.trips.closed_by is
  'trip_members.id of the admin who closed the trip (written only by close_trip; no FK, see 0007).';
comment on column public.trips.reopened_at is
  'Last time an admin reopened the completed trip (written only by reopen_trip).';

-- ------------------------------------------------------ expense write guard ---
-- SECURITY DEFINER: the RPC that fires it already runs as definer, but a
-- trigger function must never depend on the caller's privileges (see 0009).
create function public.expense_guard_trip_open()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip   uuid := case when tg_op = 'DELETE' then old.trip_id else new.trip_id end;
  v_status public.trip_status;
begin
  select status into v_status from public.trips where id = v_trip for share;
  if v_status = 'completed' then
    raise exception 'trip_completed' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger expenses_guard_trip_open
  before insert or update on public.expenses
  for each row execute function public.expense_guard_trip_open();
create trigger expense_allocations_guard_trip_open
  before insert or update or delete on public.expense_allocations
  for each row execute function public.expense_guard_trip_open();

-- ------------------------------------------------------- ledger fingerprint ---
create function public.trip_ledger_fingerprint(p_trip_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_trip_id is null or not exists (
       select 1 from public.trip_members m
       where m.trip_id = p_trip_id and m.user_id = auth.uid() and m.status = 'active') then
    raise exception 'not_trip_member' using errcode = '42501';
  end if;
  return public.ledger_fingerprint_unchecked(p_trip_id);
end;
$$;

-- Internal: no auth checks. Never granted to clients.
create function public.ledger_fingerprint_unchecked(p_trip_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select md5(coalesce(string_agg(e.id::text || ':' || e.version::text || ':' || coalesce(e.deleted_at::text, ''),
                                 ',' order by e.id), ''))
  from public.expenses e
  where e.trip_id = p_trip_id;
$$;

-- --------------------------------------------------------------- close_trip ---
create function public.close_trip(p_trip_id uuid, p_expected_fingerprint text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.trip_status;
  v_admin  uuid;
  v_closed timestamptz;
begin
  perform public.assert_trip_admin(p_trip_id, false);

  -- The lock: expense writes (guard trigger, FOR SHARE) queue behind this.
  select status into v_status from public.trips where id = p_trip_id for update;
  if v_status = 'completed' then
    raise exception 'trip_already_completed' using errcode = 'P0001';
  end if;
  if p_expected_fingerprint is null
     or p_expected_fingerprint is distinct from public.ledger_fingerprint_unchecked(p_trip_id) then
    raise exception 'ledger_changed' using errcode = 'P0001';
  end if;

  select m.id into v_admin
  from public.trip_members m
  where m.trip_id = p_trip_id and m.user_id = auth.uid() and m.status = 'active';

  update public.trips
  set status     = 'completed',
      closed_at  = now(),
      closed_by  = v_admin,
      started_at = coalesce(started_at, now())
  where id = p_trip_id
  returning closed_at into v_closed;

  return jsonb_build_object('status', 'completed', 'closed_at', v_closed);
end;
$$;

-- -------------------------------------------------------------- reopen_trip ---
create function public.reopen_trip(p_trip_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.trip_status;
begin
  perform public.assert_trip_admin(p_trip_id, false);
  select status into v_status from public.trips where id = p_trip_id for update;
  if v_status is distinct from 'completed' then
    raise exception 'trip_not_completed' using errcode = 'P0001';
  end if;
  update public.trips
  set status      = 'ongoing',
      closed_at   = null,
      closed_by   = null,
      reopened_at = now()
  where id = p_trip_id;
  return jsonb_build_object('status', 'ongoing');
end;
$$;

-- -------------------------------------------- set_trip_status: open states ---
-- Closing needs the confirmed ledger fingerprint; reopening has its own RPC.
create or replace function public.set_trip_status(p_trip_id uuid, p_status public.trip_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current public.trip_status;
begin
  perform public.assert_trip_admin(p_trip_id, false);

  select status into v_current from public.trips where id = p_trip_id for update;
  if p_status = 'completed' then
    raise exception 'use_close_trip' using errcode = 'P0001';
  end if;
  if v_current = 'completed' then
    raise exception 'use_reopen_trip' using errcode = 'P0001';
  end if;
  if v_current = p_status then
    raise exception 'status_unchanged' using errcode = 'P0001';
  end if;

  update public.trips
  set status     = p_status,
      started_at = case when p_status = 'ongoing' then coalesce(started_at, now()) else started_at end
  where id = p_trip_id;
end;
$$;

-- ------------------------------------------------------------------ grants ---
revoke all on function public.expense_guard_trip_open()               from public, anon, authenticated;
revoke all on function public.ledger_fingerprint_unchecked(uuid)      from public, anon, authenticated;
revoke all on function public.trip_ledger_fingerprint(uuid)           from public, anon, authenticated;
revoke all on function public.close_trip(uuid, text)                  from public, anon, authenticated;
revoke all on function public.reopen_trip(uuid)                       from public, anon, authenticated;

grant execute on function public.trip_ledger_fingerprint(uuid) to authenticated;
grant execute on function public.close_trip(uuid, text)        to authenticated;
grant execute on function public.reopen_trip(uuid)             to authenticated;
