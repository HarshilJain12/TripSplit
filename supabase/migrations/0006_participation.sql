-- =============================================================================
-- 0006 — Phase 6: member participation, stop/journey participants, trip start,
--        and field-level conflict detection for ordinary edits.
--
-- Concepts kept apart on purpose (PROJECT_PLAN §13):
--   * WORKSPACE membership  = the trip_members row itself (role, joined_at,
--     status). `status` stays the workspace-access flag: 'active' members edit,
--     'left' members keep read-only access. Physically leaving the journey does
--     NOT change it any more.
--   * PHYSICAL participation = [participates_from, participates_until) plus an
--     optional joining / leaving stop. Only admins change it (set_participation).
--
-- Eligibility convention (mirrored in src/domain/eligibility.ts):
--     participates_from <= t < participates_until   (until NULL = open-ended)
--
-- Forward-only. Safe to run once on a database that has 0001–0005.
-- =============================================================================

-- ------------------------------------------------------------- trip start ----
-- The moment an admin actually started the trip (separate from the planned
-- start_date). Not client-writable: no column grant.
alter table public.trips add column started_at timestamptz;

-- -------------------------------------------------- physical participation ----
alter table public.trip_members
  add constraint trip_members_trip_id_id_key unique (trip_id, id);

alter table public.trip_members
  add column join_stop_id  uuid,
  add column leave_stop_id uuid,
  -- Who last set the official window (NULL = still the system default).
  add column participation_set_by uuid references public.profiles (id) on delete restrict,
  add column participation_set_at timestamptz,
  -- Composite FKs: a member can only point at a stop of their own trip.
  add constraint trip_members_join_stop_fk foreign key (trip_id, join_stop_id)
    references public.stops (trip_id, id) on delete restrict,
  add constraint trip_members_leave_stop_fk foreign key (trip_id, leave_stop_id)
    references public.stops (trip_id, id) on delete restrict;

-- Default physical start for a NEW member (create_trip / join_trip insert with
-- participates_from = joined_at = now()):
--   * planning trip -> the planned trip start (local midnight, trip timezone);
--   * ongoing trip  -> the joining moment (never backdated).
-- Admins can change it afterwards; the UI marks an untouched default as such.
create function public.trip_members_default_participation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.trip_status;
  v_start  date;
  v_tz     text;
begin
  if new.participates_from = new.joined_at then
    select status, start_date, timezone into v_status, v_start, v_tz
    from public.trips where id = new.trip_id;
    if v_status = 'planning' then
      new.participates_from := (v_start::timestamp at time zone v_tz);
    end if;
  end if;
  return new;
end;
$$;

create trigger trip_members_default_participation
  before insert on public.trip_members
  for each row execute function public.trip_members_default_participation();

-- Existing members of planning trips whose window is still the old default
-- (= their workspace join time) move to the planned trip start.
update public.trip_members m
set participates_from = (t.start_date::timestamp at time zone t.timezone)
from public.trips t
where t.id = m.trip_id
  and t.status = 'planning'
  and m.participates_from = m.joined_at
  and m.participates_until is null
  and m.participation_set_by is null;

-- ------------------------------------------------- stop / leg participants ----
-- 'all'      = everyone eligible at the item's time (derived, follows changes);
-- 'selected' = exactly participant_ids (explicit; never changes when someone joins).
alter table public.stops
  add column participant_mode text not null default 'all'
    check (participant_mode in ('all', 'selected')),
  add column participant_ids uuid[] not null default '{}',
  add constraint stops_participants_only_when_selected
    check (participant_mode = 'selected' or cardinality(participant_ids) = 0);

alter table public.legs
  add column participant_mode text not null default 'all'
    check (participant_mode in ('all', 'selected')),
  add column participant_ids uuid[] not null default '{}',
  add constraint legs_participants_only_when_selected
    check (participant_mode = 'selected' or cardinality(participant_ids) = 0);

-- Every listed id must be a member of the SAME trip, listed once.
create function public.check_participant_ids()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if cardinality(new.participant_ids) > 0 then
    if (select count(distinct x) from unnest(new.participant_ids) x) <> cardinality(new.participant_ids)
       or exists (
         select 1 from unnest(new.participant_ids) x
         where not exists (select 1 from public.trip_members m where m.id = x and m.trip_id = new.trip_id)
       ) then
      raise exception 'invalid_participants' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger stops_check_participants
  before insert or update of participant_ids on public.stops
  for each row execute function public.check_participant_ids();
create trigger legs_check_participants
  before insert or update of participant_ids on public.legs
  for each row execute function public.check_participant_ids();

-- Time span [start, end) of a stop or leg, for the "outside their travel dates"
-- guard. Date-only ends extend to the end of that local day. NULL start = undated.
create function public.participation_item_span(
  p_tz text,
  p_a timestamptz, p_a_tbd boolean,
  p_b timestamptz, p_b_tbd boolean,
  out span_start timestamptz, out span_end timestamptz)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_s timestamptz := coalesce(p_a, p_b);
  v_e timestamptz := coalesce(p_b, p_a);
  v_e_tbd boolean := case when p_b is not null then p_b_tbd else p_a_tbd end;
begin
  span_start := v_s;
  if v_e is null then
    span_end := null;
  elsif v_e_tbd then
    span_end := (((v_e at time zone p_tz)::date + 1)::timestamp at time zone p_tz);
  else
    span_end := v_e + interval '1 microsecond';
  end if;
end;
$$;

-- Collaborative participant editing (any active member of an open trip).
-- p_add / p_remove are applied atomically to the current list, so two people
-- ticking different names at the same time both win. Adding someone whose
-- travel window does not overlap the item at all is an eligibility override:
-- admins only. Switching to 'all' clears the explicit list.
create function public.set_participants(
  p_kind   text,
  p_id     uuid,
  p_mode   text,
  p_add    uuid[] default '{}',
  p_remove uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip  uuid;
  v_cur   uuid[];
  v_ids   uuid[];
  v_tz    text;
  v_a     timestamptz; v_a_tbd boolean;
  v_b     timestamptz; v_b_tbd boolean;
  v_span  record;
begin
  if p_kind not in ('stop', 'leg') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_mode is null or p_mode not in ('all', 'selected') then
    raise exception 'invalid_participant_mode' using errcode = '22023';
  end if;

  if p_kind = 'stop' then
    select trip_id into v_trip from public.stops where id = p_id and deleted_at is null;
  else
    select trip_id into v_trip from public.legs where id = p_id and deleted_at is null;
  end if;
  if v_trip is null or not public.is_trip_member(v_trip) then
    raise exception '%', case when p_kind = 'stop' then 'stop_not_found' else 'leg_not_found' end
      using errcode = 'P0001';
  end if;
  perform public.assert_route_editor(v_trip);

  -- Row lock: concurrent calls on the same item apply one after the other.
  if p_kind = 'stop' then
    select participant_ids, arrival_at, arrival_time_tbd, departure_at, departure_time_tbd
      into v_cur, v_a, v_a_tbd, v_b, v_b_tbd
    from public.stops where id = p_id for update;
  else
    select participant_ids, departure_at, departure_time_tbd, arrival_at, arrival_time_tbd
      into v_cur, v_a, v_a_tbd, v_b, v_b_tbd
    from public.legs where id = p_id for update;
  end if;

  if p_mode = 'all' then
    v_ids := '{}';
  else
    v_ids := array(
      select distinct x
      from unnest(coalesce(v_cur, '{}') || coalesce(p_add, '{}')) x
      where x <> all (coalesce(p_remove, '{}'))
      order by x);

    if not public.is_trip_admin(v_trip) and cardinality(coalesce(p_add, '{}')) > 0 then
      select timezone into v_tz from public.trips where id = v_trip;
      select * into v_span from public.participation_item_span(v_tz, v_a, v_a_tbd, v_b, v_b_tbd);
      if v_span.span_start is not null and exists (
        select 1
        from unnest(p_add) x
        join public.trip_members m on m.id = x and m.trip_id = v_trip
        where not (m.participates_from < v_span.span_end
                   and (m.participates_until is null or m.participates_until > v_span.span_start))
      ) then
        raise exception 'participant_outside_dates' using errcode = '42501';
      end if;
    end if;
  end if;

  if p_kind = 'stop' then
    update public.stops set participant_mode = p_mode, participant_ids = v_ids where id = p_id;
  else
    update public.legs set participant_mode = p_mode, participant_ids = v_ids where id = p_id;
  end if;

  return jsonb_build_object('mode', p_mode, 'ids', to_jsonb(v_ids));
end;
$$;

-- ----------------------------------------------- official participation ----
-- Admin-only. The caller states the window it was looking at
-- (p_expected_from / p_expected_until); if another admin changed it meanwhile
-- nothing is written ('participation_conflict'). Never touches role or status,
-- and never touches expenses or allocations (there are none yet; Phase 7 keeps
-- historical allocations as stored rows).
create function public.set_participation(
  p_member_id      uuid,
  p_from           timestamptz,
  p_until          timestamptz,
  p_join_stop_id   uuid,
  p_leave_stop_id  uuid,
  p_expected_from  timestamptz,
  p_expected_until timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.trip_members%rowtype;
begin
  select * into m from public.trip_members where id = p_member_id;
  -- Unknown member id and non-admin caller fail identically (no probing).
  perform public.assert_trip_admin(m.trip_id);

  select * into m from public.trip_members where id = p_member_id for update;
  if m.participates_from is distinct from p_expected_from
     or m.participates_until is distinct from p_expected_until then
    raise exception 'participation_conflict' using errcode = 'P0001';
  end if;
  if p_from is null or (p_until is not null and p_until <= p_from) then
    raise exception 'invalid_participation' using errcode = '22023';
  end if;
  if (p_join_stop_id is not null and not exists (
        select 1 from public.stops s
        where s.id = p_join_stop_id and s.trip_id = m.trip_id and s.deleted_at is null))
     or (p_leave_stop_id is not null and not exists (
        select 1 from public.stops s
        where s.id = p_leave_stop_id and s.trip_id = m.trip_id and s.deleted_at is null)) then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;

  update public.trip_members
  set participates_from    = p_from,
      participates_until   = p_until,
      join_stop_id         = p_join_stop_id,
      leave_stop_id        = case when p_until is null then null else p_leave_stop_id end,
      participation_set_by = auth.uid(),
      participation_set_at = now()
  where id = p_member_id;
end;
$$;

-- --------------------------------------------------------------- lifecycle ----
-- Start the trip: planning -> ongoing, recording the actual start moment.
-- Individual participation windows are NOT changed.
create function public.start_trip(p_trip_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.trip_status;
  v_started timestamptz;
begin
  perform public.assert_trip_admin(p_trip_id);
  select status into v_status from public.trips where id = p_trip_id for update;
  if v_status <> 'planning' then
    raise exception 'invalid_status_transition' using errcode = 'P0001';
  end if;
  update public.trips
  set status = 'ongoing', started_at = coalesce(started_at, now())
  where id = p_trip_id
  returning started_at into v_started;
  return v_started;
end;
$$;

-- Same rules as 0001, plus: entering 'ongoing' records started_at once.
-- (Close / reopen stay here for Phase 8; the UI does not offer Close yet.)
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
  if v_current = p_status then
    raise exception 'status_unchanged' using errcode = 'P0001';
  end if;
  if v_current = 'completed' and p_status <> 'ongoing' then
    raise exception 'invalid_status_transition' using errcode = 'P0001';
  end if;

  update public.trips
  set status     = p_status,
      closed_at  = case when p_status = 'completed' then now() else null end,
      started_at = case when p_status = 'ongoing' then coalesce(started_at, now()) else started_at end
  where id = p_trip_id;
end;
$$;

-- ------------------------------------------------ field-level conflict check ----
-- Ordinary edits send ONLY the changed fields plus the value each field had
-- when the user started editing it. A field someone else changed meanwhile is
-- reported as a conflict and nothing is written; fields nobody else touched
-- are saved even if other fields of the row changed. So "A renames the stop
-- while B changes its arrival" keeps both, and two people changing the SAME
-- field never silently overwrite each other.
create function public.fields_conflicting(p_row jsonb, p_changes jsonb, p_expected jsonb, p_allowed text[], p_times text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  k      text;
  v_out  text[] := '{}';
begin
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb
     or p_expected is null or jsonb_typeof(p_expected) <> 'object' then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_changes) loop
    if not (k = any (p_allowed)) or not (p_expected ? k) then
      raise exception 'invalid_fields' using errcode = '22023';
    end if;
    if k = any (p_times) then
      if (p_row ->> k)::timestamptz is distinct from (p_expected ->> k)::timestamptz then
        v_out := v_out || k;
      end if;
    elsif (p_row -> k) is distinct from (p_expected -> k) then
      v_out := v_out || k;
    end if;
  end loop;
  return v_out;
end;
$$;

create function public.update_stop_fields(p_stop_id uuid, p_changes jsonb, p_expected jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s      public.stops%rowtype;
  v_conf text[];
  c      jsonb := p_changes;
begin
  select * into s from public.stops where id = p_stop_id;
  if not found or s.deleted_at is not null or not public.is_trip_member(s.trip_id) then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;
  perform public.assert_route_editor(s.trip_id);
  select * into s from public.stops where id = p_stop_id for update;
  if s.deleted_at is not null then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;

  v_conf := public.fields_conflicting(to_jsonb(s), c, p_expected,
    array['name', 'node_type', 'subtype', 'notes', 'arrival_at', 'departure_at',
          'arrival_time_tbd', 'departure_time_tbd', 'schedule_tentative', 'status'],
    array['arrival_at', 'departure_at']);
  if cardinality(v_conf) > 0 then
    return jsonb_build_object('status', 'conflict', 'fields', to_jsonb(v_conf));
  end if;

  update public.stops set
    name               = case when c ? 'name' then c ->> 'name' else name end,
    node_type          = case when c ? 'node_type' then (c ->> 'node_type')::public.stop_type else node_type end,
    subtype            = case when c ? 'subtype' then c ->> 'subtype' else subtype end,
    notes              = case when c ? 'notes' then c ->> 'notes' else notes end,
    arrival_at         = case when c ? 'arrival_at' then (c ->> 'arrival_at')::timestamptz else arrival_at end,
    departure_at       = case when c ? 'departure_at' then (c ->> 'departure_at')::timestamptz else departure_at end,
    arrival_time_tbd   = case when c ? 'arrival_time_tbd' then (c ->> 'arrival_time_tbd')::boolean else arrival_time_tbd end,
    departure_time_tbd = case when c ? 'departure_time_tbd' then (c ->> 'departure_time_tbd')::boolean else departure_time_tbd end,
    schedule_tentative = case when c ? 'schedule_tentative' then (c ->> 'schedule_tentative')::boolean else schedule_tentative end,
    status             = case when c ? 'status' then (c ->> 'status')::public.stop_status else status end
  where id = p_stop_id;

  return jsonb_build_object('status', 'saved');
end;
$$;

create function public.update_leg_fields(p_leg_id uuid, p_changes jsonb, p_expected jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l      public.legs%rowtype;
  v_conf text[];
  c      jsonb := p_changes;
begin
  select * into l from public.legs where id = p_leg_id;
  if not found or l.deleted_at is not null or not public.is_trip_member(l.trip_id) then
    raise exception 'leg_not_found' using errcode = 'P0001';
  end if;
  perform public.assert_route_editor(l.trip_id);
  select * into l from public.legs where id = p_leg_id for update;
  if l.deleted_at is not null then
    raise exception 'leg_not_found' using errcode = 'P0001';
  end if;

  v_conf := public.fields_conflicting(to_jsonb(l), c, p_expected,
    array['mode', 'notes', 'departure_at', 'arrival_at', 'departure_time_tbd', 'arrival_time_tbd'],
    array['departure_at', 'arrival_at']);
  if cardinality(v_conf) > 0 then
    return jsonb_build_object('status', 'conflict', 'fields', to_jsonb(v_conf));
  end if;

  update public.legs set
    mode               = case when c ? 'mode' then (c ->> 'mode')::public.transport_mode else mode end,
    notes              = case when c ? 'notes' then c ->> 'notes' else notes end,
    departure_at       = case when c ? 'departure_at' then (c ->> 'departure_at')::timestamptz else departure_at end,
    arrival_at         = case when c ? 'arrival_at' then (c ->> 'arrival_at')::timestamptz else arrival_at end,
    departure_time_tbd = case when c ? 'departure_time_tbd' then (c ->> 'departure_time_tbd')::boolean else departure_time_tbd end,
    arrival_time_tbd   = case when c ? 'arrival_time_tbd' then (c ->> 'arrival_time_tbd')::boolean else arrival_time_tbd end
  where id = p_leg_id;

  return jsonb_build_object('status', 'saved');
end;
$$;

-- -------------------------------------------------------------- privileges ----
revoke all on function public.trip_members_default_participation() from public, anon, authenticated;
revoke all on function public.check_participant_ids()              from public, anon, authenticated;
revoke all on function public.participation_item_span(text, timestamptz, boolean, timestamptz, boolean)
  from public, anon, authenticated;
revoke all on function public.fields_conflicting(jsonb, jsonb, jsonb, text[], text[]) from public, anon, authenticated;

revoke all on function public.set_participants(text, uuid, text, uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.set_participation(uuid, timestamptz, timestamptz, uuid, uuid, timestamptz, timestamptz)
  from public, anon, authenticated;
revoke all on function public.start_trip(uuid)                        from public, anon, authenticated;
revoke all on function public.update_stop_fields(uuid, jsonb, jsonb)  from public, anon, authenticated;
revoke all on function public.update_leg_fields(uuid, jsonb, jsonb)   from public, anon, authenticated;

grant execute on function public.set_participants(text, uuid, text, uuid[], uuid[]) to authenticated;
grant execute on function public.set_participation(uuid, timestamptz, timestamptz, uuid, uuid, timestamptz, timestamptz)
  to authenticated;
grant execute on function public.start_trip(uuid)                        to authenticated;
grant execute on function public.update_stop_fields(uuid, jsonb, jsonb)  to authenticated;
grant execute on function public.update_leg_fields(uuid, jsonb, jsonb)   to authenticated;

-- No new tables: participants live on the stops / legs rows (already in the
-- realtime publication) and participation on trip_members (also published).
