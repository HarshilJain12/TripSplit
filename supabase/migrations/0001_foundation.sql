-- =============================================================================
-- 0001_foundation.sql  —  TripSplit Phase 1: profiles, trips, memberships,
-- join codes, lifecycle state, Row-Level Security and the trusted RPC surface.
--
-- Design rules (see docs/DATABASE.md and PROJECT_PLAN.md §12, §13, §25):
--   * Clients can only READ trips/memberships directly. Every membership or
--     lifecycle mutation goes through a SECURITY DEFINER function that checks
--     auth.uid(), role and trip status. There is NO insert/delete grant on
--     trips or trip_members, and no UPDATE grant on role/status columns.
--   * RLS helper functions are SECURITY DEFINER (they bypass RLS inside the
--     function) so policies never recurse into the table they protect.
--   * Historical records are never cascade-deleted: all FKs to profiles/trips
--     are ON DELETE RESTRICT. Members are marked 'left', not deleted.
--   * Money columns (future) are bigint minor units; none are needed yet
--     except the optional trips.budget_minor.
--   * Safe to run once in the Supabase SQL editor or via `supabase db push`.
-- =============================================================================

-- ---------------------------------------------------------------- enums -----
create type public.trip_role     as enum ('admin', 'member');
create type public.trip_status   as enum ('planning', 'ongoing', 'completed');
create type public.member_status as enum ('active', 'left');

-- ------------------------------------------------------ generic triggers ----
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function public.bump_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;

-- ------------------------------------------------------------- profiles -----
-- One row per auth user. Created by trigger on auth.users, never by clients.
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
               check (char_length(btrim(display_name)) between 1 and 60),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        'Traveller'
      ),
      60
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Back-fill profiles for any auth users that existed before this migration.
insert into public.profiles (id, display_name)
select u.id,
       left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
                     nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
                     'Traveller'), 60)
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------- trips -----
create table public.trips (
  id                uuid primary key default gen_random_uuid(),
  name              text not null
                    check (char_length(btrim(name)) between 1 and 100),
  origin_label      text not null
                    check (char_length(btrim(origin_label)) between 1 and 120),
  destination_label text not null
                    check (char_length(btrim(destination_label)) between 1 and 120),
  -- NULL means "same as origin"; editable later (PROJECT_PLAN §3).
  return_label      text
                    check (return_label is null
                           or char_length(btrim(return_label)) between 1 and 120),
  start_date        date not null,
  end_date          date not null,
  -- IANA zone used for all day bucketing (PROJECT_PLAN G1).
  timezone          text not null default 'Asia/Kolkata'
                    check (char_length(timezone) between 1 and 64),
  currency_code     text not null default 'INR'
                    check (currency_code ~ '^[A-Z]{3}$'),
  status            public.trip_status not null default 'planning',
  -- Optional overall budget in minor units. An estimate, never a payment.
  budget_minor      bigint check (budget_minor is null or budget_minor >= 0),
  -- 8 chars from an unambiguous 31-char alphabet (no I, L, O, 0, 1).
  join_code         text not null unique
                    check (join_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$'),
  join_enabled      boolean not null default true,
  created_by        uuid not null references public.profiles (id) on delete restrict,
  closed_at         timestamptz,
  version           integer not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint trips_dates_ordered
    check (end_date >= start_date),
  constraint trips_closed_matches_status
    check ((status = 'completed') = (closed_at is not null))
);

create index trips_created_by_idx on public.trips (created_by);

create trigger trips_set_updated_at
  before update on public.trips
  for each row execute function public.set_updated_at();

create trigger trips_bump_version
  before update on public.trips
  for each row execute function public.bump_version();

-- ---------------------------------------------------------- trip_members ----
create table public.trip_members (
  id                uuid primary key default gen_random_uuid(),
  trip_id           uuid not null references public.trips (id) on delete restrict,
  user_id           uuid not null references public.profiles (id) on delete restrict,
  role              public.trip_role not null default 'member',
  status            public.member_status not null default 'active',
  -- When the user joined the ONLINE workspace. System-recorded, immutable.
  joined_at         timestamptz not null default now(),
  -- Physical participation window (PROJECT_PLAN §13). Defaults to joined_at;
  -- participates_until NULL = still travelling.
  participates_from  timestamptz not null default now(),
  participates_until timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint trip_members_unique_user unique (trip_id, user_id),
  constraint trip_members_window_ordered
    check (participates_until is null or participates_until > participates_from),
  constraint trip_members_left_has_end
    check (status <> 'left' or participates_until is not null)
);

create index trip_members_user_idx on public.trip_members (user_id);

create trigger trip_members_set_updated_at
  before update on public.trip_members
  for each row execute function public.set_updated_at();

-- Defence in depth: identity columns can never change, even for privileged code.
create function public.trip_members_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.trip_id <> old.trip_id
     or new.user_id <> old.user_id
     or new.joined_at <> old.joined_at then
    raise exception 'trip_members identity fields are immutable'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trip_members_guard_identity
  before update on public.trip_members
  for each row execute function public.trip_members_guard();

-- ------------------------------------------------ RLS helper functions ------
-- SECURITY DEFINER so they read trip_members without triggering its own RLS
-- (no recursion). `left` members keep read access: they must still see
-- balances and the final settlement. Only ACTIVE admins count as admins.
create function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id and m.user_id = auth.uid()
  );
$$;

create function public.is_trip_admin(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id
      and m.user_id = auth.uid()
      and m.role = 'admin'
      and m.status = 'active'
  );
$$;

create function public.shares_trip_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trip_members mine
    join public.trip_members theirs on theirs.trip_id = mine.trip_id
    where mine.user_id = auth.uid() and theirs.user_id = p_user_id
  );
$$;

-- Internal assertions used by the RPCs below (not callable by clients).
create function public.assert_trip_admin(p_trip_id uuid, p_require_open boolean default true)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status public.trip_status;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_trip_id is null or not public.is_trip_admin(p_trip_id) then
    raise exception 'not_trip_admin' using errcode = '42501';
  end if;
  if p_require_open then
    select status into v_status from public.trips where id = p_trip_id;
    if v_status = 'completed' then
      raise exception 'trip_completed' using errcode = 'P0001';
    end if;
  end if;
end;
$$;

create function public.assert_active_admin_exists(p_trip_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id and m.role = 'admin' and m.status = 'active'
  ) then
    raise exception 'last_admin' using errcode = 'P0001';
  end if;
end;
$$;

-- ------------------------------------------------------ privileges + RLS ----
alter table public.profiles     enable row level security;
alter table public.trips        enable row level security;
alter table public.trip_members enable row level security;

revoke all on public.profiles, public.trips, public.trip_members from public, anon, authenticated;

-- Read access (rows are further limited by the policies below).
grant select on public.profiles, public.trips, public.trip_members to authenticated;
-- Column-level write grants: everything else is RPC-only.
grant update (display_name) on public.profiles to authenticated;
grant update (name, origin_label, destination_label, return_label,
              start_date, end_date, timezone, budget_minor)
  on public.trips to authenticated;
-- service_role is for trusted server code only; its key never ships to the client.
grant all on public.profiles, public.trips, public.trip_members to service_role;

create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_trip_with(id));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy trips_select_members on public.trips
  for select to authenticated
  using (public.is_trip_member(id));

-- Admins may edit settings of an open trip. Lifecycle, join code and currency
-- are not in the column grant, so they cannot be changed here.
create policy trips_update_admins on public.trips
  for update to authenticated
  using (public.is_trip_admin(id) and status <> 'completed')
  with check (public.is_trip_admin(id));

create policy trip_members_select_co_members on public.trip_members
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- Helper functions are evaluated with the caller's privileges inside policies.
revoke all on function public.is_trip_member(uuid)   from public, anon, authenticated;
revoke all on function public.is_trip_admin(uuid)    from public, anon, authenticated;
revoke all on function public.shares_trip_with(uuid) from public, anon, authenticated;
grant execute on function public.is_trip_member(uuid)   to authenticated;
grant execute on function public.is_trip_admin(uuid)    to authenticated;
grant execute on function public.shares_trip_with(uuid) to authenticated;

-- Internal / trigger functions: nobody calls these directly.
revoke all on function public.assert_trip_admin(uuid, boolean)   from public, anon, authenticated;
revoke all on function public.assert_active_admin_exists(uuid)   from public, anon, authenticated;
revoke all on function public.handle_new_user()                  from public, anon, authenticated;
revoke all on function public.set_updated_at()                   from public, anon, authenticated;
revoke all on function public.bump_version()                     from public, anon, authenticated;
revoke all on function public.trip_members_guard()               from public, anon, authenticated;

-- ------------------------------------------------------------- join codes ---
create function public.generate_join_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  c_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- 31 chars
  v_bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  v_code  text := '';
begin
  -- Skip uuid byte 6/7/8 (version + variant bits carry less entropy).
  for i in 0..7 loop
    v_code := v_code || substr(c_alphabet,
      (get_byte(v_bytes, case when i < 6 then i else i + 3 end) % 31) + 1, 1);
  end loop;
  return v_code;
end;
$$;
revoke all on function public.generate_join_code() from public, anon, authenticated;

-- ------------------------------------------------------------ trusted RPCs --
-- Phase 1 ships only the minimal trip row + admin membership. Phase 2 extends
-- create_trip to also generate the three-section skeleton stops.
create function public.create_trip(
  p_name        text,
  p_origin      text,
  p_destination text,
  p_start_date  date,
  p_end_date    date,
  p_currency    text default 'INR',
  p_timezone    text default 'Asia/Kolkata'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_trip  uuid;
  v_tries int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  -- Raises invalid_parameter_value for an unknown IANA zone.
  perform now() at time zone p_timezone;

  loop
    begin
      insert into public.trips (
        name, origin_label, destination_label, start_date, end_date,
        currency_code, timezone, join_code, created_by
      ) values (
        btrim(p_name), btrim(p_origin), btrim(p_destination), p_start_date, p_end_date,
        upper(btrim(p_currency)), p_timezone, public.generate_join_code(), v_uid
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

-- Minimal, non-sensitive preview shown to someone who holds a join code.
-- Returns no row for an unknown/disabled code (no existence oracle).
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
  already_member boolean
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
                   where m.trip_id = t.id and m.user_id = auth.uid())
  from public.trips t
  where auth.uid() is not null
    and t.join_enabled
    and t.join_code = upper(btrim(p_code));
$$;

create function public.join_trip(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_trip public.trips%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_trip
  from public.trips
  where join_code = upper(btrim(p_code)) and join_enabled;
  if not found then
    raise exception 'invalid_join_code' using errcode = 'P0001';
  end if;

  -- Idempotent: already a member (active or left) -> just return the trip.
  if exists (select 1 from public.trip_members
             where trip_id = v_trip.id and user_id = v_uid) then
    return v_trip.id;
  end if;

  if v_trip.status = 'completed' then
    raise exception 'trip_completed' using errcode = 'P0001';
  end if;

  -- Role is fixed to 'member' here; joined_at/participates_from = now().
  insert into public.trip_members (trip_id, user_id, role)
  values (v_trip.id, v_uid, 'member')
  on conflict (trip_id, user_id) do nothing;

  return v_trip.id;
end;
$$;

create function public.rotate_join_code(p_trip_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code  text;
  v_tries int := 0;
begin
  perform public.assert_trip_admin(p_trip_id);
  loop
    begin
      v_code := public.generate_join_code();
      update public.trips set join_code = v_code where id = p_trip_id;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1;
      if v_tries > 5 then raise; end if;
    end;
  end loop;
  return v_code;
end;
$$;

create function public.set_join_enabled(p_trip_id uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_trip_admin(p_trip_id);
  update public.trips set join_enabled = p_enabled where id = p_trip_id;
end;
$$;

create function public.set_member_role(p_member_id uuid, p_role public.trip_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip uuid;
begin
  select trip_id into v_trip from public.trip_members where id = p_member_id;
  -- Unknown member id and non-admin caller fail identically (no probing).
  perform public.assert_trip_admin(v_trip);

  update public.trip_members set role = p_role where id = p_member_id;
  perform public.assert_active_admin_exists(v_trip);
end;
$$;

-- Admin-only. p_until is always written as given (NULL = still travelling);
-- marking someone 'left' without an end time uses now().
create function public.set_member_participation(
  p_member_id          uuid,
  p_participates_from  timestamptz,
  p_participates_until timestamptz,
  p_status             public.member_status
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip uuid;
begin
  select trip_id into v_trip from public.trip_members where id = p_member_id;
  perform public.assert_trip_admin(v_trip);

  update public.trip_members
  set participates_from  = coalesce(p_participates_from, participates_from),
      participates_until = case when p_status = 'left'
                                then coalesce(p_participates_until, now())
                                else p_participates_until end,
      status             = p_status
  where id = p_member_id;

  perform public.assert_active_admin_exists(v_trip);
end;
$$;

-- Lifecycle: planning <-> ongoing -> completed -> ongoing (reopen).
-- Changing status never touches financial records (there are none yet).
create function public.set_trip_status(p_trip_id uuid, p_status public.trip_status)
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
  set status    = p_status,
      closed_at = case when p_status = 'completed' then now() else null end
  where id = p_trip_id;
end;
$$;

-- Only signed-in users may call the RPC surface (anon cannot).
revoke all on function public.create_trip(text, text, text, date, date, text, text) from public, anon, authenticated;
revoke all on function public.preview_trip(text)                                    from public, anon, authenticated;
revoke all on function public.join_trip(text)                                       from public, anon, authenticated;
revoke all on function public.rotate_join_code(uuid)                                from public, anon, authenticated;
revoke all on function public.set_join_enabled(uuid, boolean)                       from public, anon, authenticated;
revoke all on function public.set_member_role(uuid, public.trip_role)               from public, anon, authenticated;
revoke all on function public.set_member_participation(uuid, timestamptz, timestamptz, public.member_status)
                                                                                    from public, anon, authenticated;
revoke all on function public.set_trip_status(uuid, public.trip_status)             from public, anon, authenticated;

grant execute on function public.create_trip(text, text, text, date, date, text, text) to authenticated;
grant execute on function public.preview_trip(text)                                    to authenticated;
grant execute on function public.join_trip(text)                                       to authenticated;
grant execute on function public.rotate_join_code(uuid)                                to authenticated;
grant execute on function public.set_join_enabled(uuid, boolean)                       to authenticated;
grant execute on function public.set_member_role(uuid, public.trip_role)               to authenticated;
grant execute on function public.set_member_participation(uuid, timestamptz, timestamptz, public.member_status)
                                                                                       to authenticated;
grant execute on function public.set_trip_status(uuid, public.trip_status)             to authenticated;

-- ---------------------------------------------------------------- realtime --
-- Postgres Changes respects RLS, so members only receive their trips' events.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.trips, public.trip_members;
  end if;
end;
$$;
