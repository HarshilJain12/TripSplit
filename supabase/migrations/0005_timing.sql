-- =============================================================================
-- 0005 — Phase 5: timing precision, tentative schedules, progress statuses
--
-- Times stay where they were (stops.arrival_at / departure_at, legs.departure_at
-- / arrival_at: timestamptz instants). This migration adds:
--   * *_time_tbd flags: the value is a calendar DATE in the trip's timezone with
--     an unknown time. The instant stored is local midnight of that date in the
--     trip timezone (trips.timezone is fixed per trip), and the UI never shows
--     that midnight. A flag can only be true when its timestamp is set.
--   * stops.schedule_tentative: the user's "these timings are tentative" marker.
--   * stop_status value 'in_progress' (Planned / In progress / Completed=done / Skipped).
--   * Interval validation in the database: a stop cannot depart before it
--     arrives and a leg cannot arrive before it departs (date-only values are
--     compared by calendar day in the trip timezone). Cross-stop ordering
--     conflicts are WARNINGS computed in the client, never blocked here.
-- Forward-only. Nothing else changes: RLS, grants pattern and RPCs stay.
-- =============================================================================

alter type public.stop_status add value if not exists 'in_progress' before 'done';

alter table public.stops
  add column arrival_time_tbd   boolean not null default false,
  add column departure_time_tbd boolean not null default false,
  add column schedule_tentative boolean not null default false,
  add constraint stops_arrival_tbd_needs_value   check (arrival_at is not null or not arrival_time_tbd),
  add constraint stops_departure_tbd_needs_value check (departure_at is not null or not departure_time_tbd);

alter table public.legs
  add column departure_time_tbd boolean not null default false,
  add column arrival_time_tbd   boolean not null default false,
  add constraint legs_departure_tbd_needs_value check (departure_at is not null or not departure_time_tbd),
  add constraint legs_arrival_tbd_needs_value   check (arrival_at is not null or not arrival_time_tbd);

-- --------------------------------------------------------- interval checks ----
-- True when `later` is not before `earlier`. If either side is date-only, only
-- the calendar days (in the trip's timezone) are compared.
create function public.timing_in_order(
  p_trip_id uuid,
  p_earlier timestamptz, p_earlier_tbd boolean,
  p_later   timestamptz, p_later_tbd   boolean
) returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tz text;
begin
  if p_earlier is null or p_later is null then
    return true;
  end if;
  if not p_earlier_tbd and not p_later_tbd then
    return p_later >= p_earlier;
  end if;
  select timezone into v_tz from public.trips where id = p_trip_id;
  return (p_later at time zone v_tz)::date >= (p_earlier at time zone v_tz)::date;
end;
$$;

create function public.stops_check_timing()
returns trigger
language plpgsql
security definer -- reads the trip timezone via timing_in_order, which clients cannot call
set search_path = ''
as $$
begin
  if not public.timing_in_order(new.trip_id, new.arrival_at, new.arrival_time_tbd,
                                new.departure_at, new.departure_time_tbd) then
    raise exception 'invalid_stop_times' using errcode = '22023';
  end if;
  return new;
end;
$$;

create function public.legs_check_timing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.timing_in_order(new.trip_id, new.departure_at, new.departure_time_tbd,
                                new.arrival_at, new.arrival_time_tbd) then
    raise exception 'invalid_leg_times' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Only when timing columns change, so rows saved before Phase 5 (when a
-- reversed interval was only a warning) can still be renamed or re-pointed.
create trigger stops_check_timing
  before update of arrival_at, departure_at, arrival_time_tbd, departure_time_tbd on public.stops
  for each row execute function public.stops_check_timing();
create trigger stops_check_timing_insert
  before insert on public.stops
  for each row execute function public.stops_check_timing();
create trigger legs_check_timing
  before update of departure_at, arrival_at, departure_time_tbd, arrival_time_tbd on public.legs
  for each row execute function public.legs_check_timing();
create trigger legs_check_timing_insert
  before insert on public.legs
  for each row execute function public.legs_check_timing();

-- ------------------------------------------------------------- privileges -----
-- Same column-level pattern as 0003: ordinary schedule fields are editable by
-- any active member of a non-completed trip (existing UPDATE policies); the UI
-- always adds `.eq('version', n)`.
grant update (arrival_time_tbd, departure_time_tbd, schedule_tentative) on public.stops to authenticated;
grant update (departure_time_tbd, arrival_time_tbd) on public.legs to authenticated;

revoke all on function public.timing_in_order(uuid, timestamptz, boolean, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.stops_check_timing() from public, anon, authenticated;
revoke all on function public.legs_check_timing()  from public, anon, authenticated;
