-- =============================================================================
-- 0002_trip_creation_and_invites.sql  —  TripSplit Phase 2
--
-- Forward-only. Does not touch any data, policy or grant from 0001 except where
-- stated below.
--   1. Supported-currency list enforced at the database level.
--   2. create_trip gains an optional return destination and explicit, friendly
--      validation errors (invalid_dates, unsupported_currency).
--   3. preview_trip additionally returns the host's display name so an invitee
--      can see who invited them. It is still minimal: no join code, no ids of
--      other people, no private trip data, and no row for unknown/disabled codes.
--
-- Settings edits (name, origin, destination, return, dates) need no new RPC:
-- 0001 already allows admins to UPDATE exactly those columns on a non-completed
-- trip through RLS + column grants, and nobody else.
-- Currency is deliberately NOT editable from the client (no column grant). A
-- later phase will add a currency-change RPC that refuses once any expense
-- exists, so recorded money can never be silently re-interpreted.
-- =============================================================================

-- ---------------------------------------------------------- currency list ----
-- Keep in sync with src/features/trips/currencies.ts.
create function public.is_supported_currency(p_code text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_code = any (array[
    'INR','USD','EUR','GBP','AED','SGD','THB','JPY','AUD','CAD','CHF',
    'NPR','LKR','MYR','IDR','BDT','CNY','KRW'
  ]);
$$;
revoke all on function public.is_supported_currency(text) from public, anon;
grant execute on function public.is_supported_currency(text) to authenticated, service_role;

-- Existing trips are all INR/valid; this fails loudly if that is ever untrue.
alter table public.trips
  add constraint trips_currency_supported
  check (public.is_supported_currency(currency_code));

-- ------------------------------------------------------------- create_trip ---
-- New signature (adds p_return_label as the LAST argument with a default, so
-- every existing positional call keeps working).
drop function public.create_trip(text, text, text, date, date, text, text);

create function public.create_trip(
  p_name         text,
  p_origin       text,
  p_destination  text,
  p_start_date   date,
  p_end_date     date,
  p_currency     text default 'INR',
  p_timezone     text default 'Asia/Kolkata',
  p_return_label text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_trip     uuid;
  v_tries    int := 0;
  v_currency text := upper(btrim(coalesce(p_currency, '')));
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'invalid_dates' using errcode = 'P0001';
  end if;
  if not public.is_supported_currency(v_currency) then
    raise exception 'unsupported_currency' using errcode = 'P0001';
  end if;
  -- Raises invalid_parameter_value for an unknown IANA zone.
  perform now() at time zone p_timezone;

  -- One transaction: the trip row and the creator's admin membership either
  -- both exist or neither does (a failure below rolls the whole call back).
  loop
    begin
      insert into public.trips (
        name, origin_label, destination_label, return_label, start_date, end_date,
        currency_code, timezone, join_code, created_by
      ) values (
        btrim(p_name), btrim(p_origin), btrim(p_destination),
        nullif(btrim(coalesce(p_return_label, '')), ''),
        p_start_date, p_end_date,
        v_currency, p_timezone, public.generate_join_code(), v_uid
      )
      returning id into v_trip;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1;
      if v_tries > 5 then raise; end if;
    end;
  end loop;

  insert into public.trip_members (trip_id, user_id, role)
  values (v_trip, v_uid, 'admin');

  return v_trip;
end;
$$;

revoke all on function public.create_trip(text, text, text, date, date, text, text, text) from public, anon, authenticated;
grant execute on function public.create_trip(text, text, text, date, date, text, text, text) to authenticated;

-- ------------------------------------------------------------ preview_trip ---
drop function public.preview_trip(text);

create function public.preview_trip(p_code text)
returns table (
  trip_id        uuid,
  trip_name      text,
  origin         text,
  destination    text,
  start_date     date,
  end_date       date,
  trip_status    public.trip_status,
  active_members integer,
  already_member boolean,
  host_name      text
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.name, t.origin_label, t.destination_label, t.start_date, t.end_date,
         t.status,
         (select count(*)::int from public.trip_members m
            where m.trip_id = t.id and m.status = 'active'),
         exists (select 1 from public.trip_members m
                   where m.trip_id = t.id and m.user_id = auth.uid()),
         (select p.display_name from public.profiles p where p.id = t.created_by)
  from public.trips t
  where auth.uid() is not null
    and t.join_enabled
    and t.join_code = upper(btrim(p_code));
$$;

revoke all on function public.preview_trip(text) from public, anon, authenticated;
grant execute on function public.preview_trip(text) to authenticated;
