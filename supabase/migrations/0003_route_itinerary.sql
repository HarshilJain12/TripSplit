-- =============================================================================
-- 0003_route_itinerary.sql  —  TripSplit Phase 3 (interactive travel canvas)
--
-- Forward-only. Adds the LOGICAL itinerary (stops + legs), the VISUAL layout
-- (stop_layout) and the route revision used for concurrency control. Touches no
-- data, policy or grant from 0001/0002 (it only adds new objects).
--
--   trip_routes   one row per trip; `revision` is bumped by every structural RPC.
--   stops         physical stops in a flat, ordered list. Order = `order_key`
--                 (fractional index, text, "C" collation). Visual position is NOT
--                 stored here.
--   legs          exactly one live leg between every pair of consecutive stops.
--   stop_layout   per-stop canvas offset (dx, dy) from the auto-layout slot.
--                 Purely visual: nothing reads it to derive order or time.
--
-- Write paths
--   * Structural changes (initialise, insert, delete, move, change section) are
--     SECURITY DEFINER RPCs: one transaction, a row lock on trip_routes, a
--     required `expected_revision`, and a full integrity check before commit.
--   * Ordinary field edits (names, notes, times, leg mode) are plain UPDATEs of
--     whitelisted columns, guarded by RLS and an optimistic `version` check made
--     by the client (`.eq('version', n)`).
--   * Canvas positions go through set_stop_positions / reset_layout and never
--     touch the route revision.
-- =============================================================================

create type public.route_section  as enum ('departure', 'exploration', 'return');
create type public.stop_type      as enum ('location_group', 'transit', 'accommodation', 'activity');
create type public.stop_status    as enum ('planned', 'done', 'skipped');
create type public.transport_mode as enum
  ('unspecified', 'car', 'bus', 'train', 'flight', 'bike', 'walk', 'metro');

-- ------------------------------------------------------------ trip_routes ----
create table public.trip_routes (
  trip_id    uuid primary key references public.trips (id) on delete restrict,
  revision   bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trip_routes_set_updated_at
  before update on public.trip_routes
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------ stops ----
create table public.stops (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips (id) on delete restrict,
  name         text not null
               check (name = btrim(name) and char_length(name) between 1 and 120),
  node_type    public.stop_type not null default 'location_group',
  -- Drives icon/appearance only. No business logic per subtype.
  subtype      text check (subtype is null or char_length(subtype) between 1 and 40),
  section      public.route_section not null,
  -- The three fixed endpoints created with the route. They cannot be deleted
  -- or moved; their names stay in sync with the trip's labels (see triggers).
  anchor       text check (anchor in ('origin', 'destination', 'return')),
  -- Fractional index. Digits 0-9A-Za-z, never ends in '0'. Compare with the
  -- "C" collation (the column default) — never with a locale collation.
  order_key    text collate "C" not null
               check (order_key ~ '^[0-9A-Za-z]+$' and right(order_key, 1) <> '0'),
  arrival_at   timestamptz,
  departure_at timestamptz,
  notes        text check (notes is null or char_length(notes) <= 2000),
  status       public.stop_status not null default 'planned',
  version      integer not null default 1,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Target of composite foreign keys so legs/layout can never point at a stop
  -- of another trip.
  constraint stops_trip_id_id_key unique (trip_id, id)
);

create unique index stops_live_order_key_uidx
  on public.stops (trip_id, order_key) where deleted_at is null;
create unique index stops_live_anchor_uidx
  on public.stops (trip_id, anchor) where anchor is not null and deleted_at is null;
create index stops_trip_idx on public.stops (trip_id);

create trigger stops_set_updated_at
  before update on public.stops
  for each row execute function public.set_updated_at();
create trigger stops_bump_version
  before update on public.stops
  for each row execute function public.bump_version();

-- ------------------------------------------------------------------- legs ----
create table public.legs (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips (id) on delete restrict,
  from_stop_id uuid not null,
  to_stop_id   uuid not null,
  mode         public.transport_mode not null default 'unspecified',
  departure_at timestamptz,
  arrival_at   timestamptz,
  notes        text check (notes is null or char_length(notes) <= 2000),
  version      integer not null default 1,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint legs_distinct_stops check (from_stop_id <> to_stop_id),
  constraint legs_from_fk foreign key (trip_id, from_stop_id)
    references public.stops (trip_id, id) on delete restrict,
  constraint legs_to_fk foreign key (trip_id, to_stop_id)
    references public.stops (trip_id, id) on delete restrict,
  constraint legs_trip_id_id_key unique (trip_id, id)
);

-- A live route is a simple path: every stop has at most one outgoing and one
-- incoming live leg.
create unique index legs_live_from_uidx on public.legs (from_stop_id) where deleted_at is null;
create unique index legs_live_to_uidx   on public.legs (to_stop_id)   where deleted_at is null;
create index legs_trip_idx on public.legs (trip_id);

create trigger legs_set_updated_at
  before update on public.legs
  for each row execute function public.set_updated_at();
create trigger legs_bump_version
  before update on public.legs
  for each row execute function public.bump_version();

-- ------------------------------------------------------------ stop_layout ----
-- Canvas offset from the auto-layout slot. No row = (0, 0). Separate from the
-- logical route on purpose: dragging a node can never change order or timing.
create table public.stop_layout (
  stop_id    uuid primary key,
  trip_id    uuid not null references public.trips (id) on delete restrict,
  dx         integer not null default 0 check (dx between -50000 and 50000),
  dy         integer not null default 0 check (dy between -50000 and 50000),
  updated_at timestamptz not null default now(),
  constraint stop_layout_stop_fk foreign key (trip_id, stop_id)
    references public.stops (trip_id, id) on delete restrict
);
create index stop_layout_trip_idx on public.stop_layout (trip_id);

create trigger stop_layout_set_updated_at
  before update on public.stop_layout
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------- fractional index ----
-- Returns a key strictly between a and b (a may be NULL/'' = "start", b may be
-- NULL = "end"). Base-62 digits, ASCII order. Never returns a key ending in '0'.
create function public.route_key_between(a text, b text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  digits constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  v_a  text := coalesce(a, '');
  n    int := 0;
  da   int;
  db   int;
  mid  int;
  ca   text;
begin
  if b is not null and (b collate "C") <= (v_a collate "C") then
    raise exception 'invalid_key_order' using errcode = 'P0001';
  end if;
  if (v_a <> '' and right(v_a, 1) = '0') or (b is not null and right(b, 1) = '0') then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;

  if b is not null then
    -- Longest common prefix, treating a as padded with the lowest digit.
    loop
      exit when n >= length(b);
      ca := case when n < length(v_a) then substr(v_a, n + 1, 1) else '0' end;
      exit when ca <> substr(b, n + 1, 1);
      n := n + 1;
    end loop;
    if n > 0 then
      return substr(b, 1, n) || public.route_key_between(substr(v_a, n + 1), substr(b, n + 1));
    end if;
  end if;

  da := case when v_a = '' then 0 else position(substr(v_a, 1, 1) in digits) - 1 end;
  db := case when b is null then 62 else position(substr(b, 1, 1) in digits) - 1 end;

  if db - da > 1 then
    mid := round((da + db) / 2.0)::int;
    return substr(digits, mid + 1, 1);
  end if;
  if b is not null and length(b) > 1 then
    return substr(b, 1, 1);
  end if;
  return substr(digits, da + 1, 1) || public.route_key_between(substr(v_a, 2), null);
end;
$$;

-- --------------------------------------------------------------- helpers -----
-- Active members of a trip that is not completed may edit the route.
create function public.can_edit_route(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trip_members m
    join public.trips t on t.id = m.trip_id
    where m.trip_id = p_trip_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and t.status <> 'completed'
  );
$$;

create function public.assert_route_editor(p_trip_id uuid)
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
  if p_trip_id is null or not exists (
       select 1 from public.trip_members m
       where m.trip_id = p_trip_id and m.user_id = auth.uid() and m.status = 'active') then
    raise exception 'not_trip_member' using errcode = '42501';
  end if;
  select status into v_status from public.trips where id = p_trip_id;
  if v_status = 'completed' then
    raise exception 'trip_completed' using errcode = 'P0001';
  end if;
end;
$$;

-- Authorises, locks the route row and rejects a stale client. Returns the
-- (locked) current revision. Concurrent structural calls on one trip queue on
-- this row lock, so each runs against the state the previous one committed.
create function public.route_begin(p_trip_id uuid, p_expected bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rev bigint;
begin
  perform public.assert_route_editor(p_trip_id);
  select revision into v_rev from public.trip_routes where trip_id = p_trip_id for update;
  if not found then
    raise exception 'route_not_initialized' using errcode = 'P0001';
  end if;
  if p_expected is null or p_expected <> v_rev then
    raise exception 'route_conflict' using errcode = 'P0001';
  end if;
  return v_rev;
end;
$$;

create function public.route_bump(p_trip_id uuid)
returns bigint
language sql
security definer
set search_path = ''
as $$
  update public.trip_routes set revision = revision + 1
  where trip_id = p_trip_id
  returning revision;
$$;

-- Full integrity check, run before every structural RPC returns. If it fails
-- the whole transaction rolls back, so a bug can never persist a bad route.
create function public.route_assert_valid(p_trip_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_n     int;
  v_legs  int;
  v_bad   int;
begin
  select count(*) into v_n from public.stops where trip_id = p_trip_id and deleted_at is null;
  if v_n < 3 then
    raise exception 'route_corrupt: fewer than 3 stops' using errcode = 'P0001';
  end if;

  if (select anchor from public.stops
        where trip_id = p_trip_id and deleted_at is null order by order_key limit 1)
       is distinct from 'origin'
     or (select anchor from public.stops
           where trip_id = p_trip_id and deleted_at is null order by order_key desc limit 1)
       is distinct from 'return' then
    raise exception 'route_corrupt: endpoints' using errcode = 'P0001';
  end if;

  if (select count(*) from public.stops
        where trip_id = p_trip_id and deleted_at is null and anchor = 'destination') <> 1 then
    raise exception 'route_corrupt: destination' using errcode = 'P0001';
  end if;

  select count(*) into v_bad from (
    select section, lag(section) over (order by order_key) as prev_section
    from public.stops where trip_id = p_trip_id and deleted_at is null
  ) s where prev_section is not null and prev_section > section;
  if v_bad > 0 then
    raise exception 'route_corrupt: section order' using errcode = 'P0001';
  end if;

  select count(*) into v_legs from public.legs where trip_id = p_trip_id and deleted_at is null;
  if v_legs <> v_n - 1 then
    raise exception 'route_corrupt: leg count' using errcode = 'P0001';
  end if;

  select count(*) into v_bad from (
    select id, lead(id) over (order by order_key) as next_id
    from public.stops where trip_id = p_trip_id and deleted_at is null
  ) s
  where next_id is not null
    and not exists (
      select 1 from public.legs l
      where l.deleted_at is null and l.from_stop_id = s.id and l.to_stop_id = s.next_id);
  if v_bad > 0 then
    raise exception 'route_corrupt: leg chain' using errcode = 'P0001';
  end if;
end;
$$;

-- -------------------------------------- anchor names <-> trip labels sync ----
-- The trip's origin/destination/return labels and the three anchor stops are
-- the same fact. Edit either side; the other follows (no duplicate truth).
-- Each direction only writes when the value differs, so the pair cannot loop.
create function public.trips_sync_anchor_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.stops s
  set name = case s.anchor
               when 'origin' then new.origin_label
               when 'destination' then new.destination_label
               else coalesce(new.return_label, new.origin_label)
             end
  where s.trip_id = new.id and s.anchor is not null and s.deleted_at is null
    and s.name is distinct from case s.anchor
               when 'origin' then new.origin_label
               when 'destination' then new.destination_label
               else coalesce(new.return_label, new.origin_label)
             end;
  return null;
end;
$$;

create trigger trips_sync_anchor_names
  after update of origin_label, destination_label, return_label on public.trips
  for each row execute function public.trips_sync_anchor_names();

create function public.stops_sync_trip_labels()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.anchor = 'origin' then
    update public.trips set origin_label = new.name
    where id = new.trip_id and origin_label is distinct from new.name;
  elsif new.anchor = 'destination' then
    update public.trips set destination_label = new.name
    where id = new.trip_id and destination_label is distinct from new.name;
  elsif new.anchor = 'return' then
    update public.trips t
    set return_label = case when t.origin_label = new.name then null else new.name end
    where t.id = new.trip_id
      and t.return_label is distinct from case when t.origin_label = new.name then null else new.name end;
  end if;
  return null;
end;
$$;

create trigger stops_sync_trip_labels
  after update of name on public.stops
  for each row
  when (new.anchor is not null and new.name is distinct from old.name)
  execute function public.stops_sync_trip_labels();

-- ------------------------------------------------------------ privileges -----
revoke all on public.trip_routes, public.stops, public.legs, public.stop_layout
  from public, anon, authenticated;
grant select on public.trip_routes, public.stops, public.legs, public.stop_layout to authenticated;
-- Only whitelisted, non-structural columns are client-updatable.
grant update (name, node_type, subtype, notes, arrival_at, departure_at, status)
  on public.stops to authenticated;
grant update (mode, notes, departure_at, arrival_at) on public.legs to authenticated;
grant all on public.trip_routes, public.stops, public.legs, public.stop_layout to service_role;

alter table public.trip_routes enable row level security;
alter table public.stops       enable row level security;
alter table public.legs        enable row level security;
alter table public.stop_layout enable row level security;

create policy trip_routes_select on public.trip_routes
  for select to authenticated using (public.is_trip_member(trip_id));
create policy stops_select on public.stops
  for select to authenticated using (public.is_trip_member(trip_id));
create policy legs_select on public.legs
  for select to authenticated using (public.is_trip_member(trip_id));
create policy stop_layout_select on public.stop_layout
  for select to authenticated using (public.is_trip_member(trip_id));

create policy stops_update_editors on public.stops
  for update to authenticated
  using (deleted_at is null and public.can_edit_route(trip_id))
  with check (deleted_at is null and public.can_edit_route(trip_id));
create policy legs_update_editors on public.legs
  for update to authenticated
  using (deleted_at is null and public.can_edit_route(trip_id))
  with check (deleted_at is null and public.can_edit_route(trip_id));

revoke all on function public.can_edit_route(uuid)            from public, anon, authenticated;
grant execute on function public.can_edit_route(uuid)         to authenticated;
revoke all on function public.route_key_between(text, text)   from public, anon, authenticated;
revoke all on function public.assert_route_editor(uuid)       from public, anon, authenticated;
revoke all on function public.route_begin(uuid, bigint)       from public, anon, authenticated;
revoke all on function public.route_bump(uuid)                from public, anon, authenticated;
revoke all on function public.route_assert_valid(uuid)        from public, anon, authenticated;
revoke all on function public.trips_sync_anchor_names()       from public, anon, authenticated;
revoke all on function public.stops_sync_trip_labels()        from public, anon, authenticated;

-- ------------------------------------------------------------- get_route -----
-- One consistent snapshot of the route. SECURITY INVOKER: RLS applies on top of
-- the explicit membership check.
create function public.get_route(p_trip_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_rev bigint;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_trip_id is null or not public.is_trip_member(p_trip_id) then
    raise exception 'not_trip_member' using errcode = '42501';
  end if;
  select revision into v_rev from public.trip_routes where trip_id = p_trip_id;
  if v_rev is null then
    return jsonb_build_object('initialized', false, 'revision', 0,
                              'stops', '[]'::jsonb, 'legs', '[]'::jsonb, 'layout', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'initialized', true,
    'revision', v_rev,
    'stops', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.order_key)
      from public.stops s where s.trip_id = p_trip_id and s.deleted_at is null), '[]'::jsonb),
    'legs', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.created_at, l.id)
      from public.legs l where l.trip_id = p_trip_id and l.deleted_at is null), '[]'::jsonb),
    'layout', coalesce((
      select jsonb_agg(jsonb_build_object('stop_id', y.stop_id, 'dx', y.dx, 'dy', y.dy))
      from public.stop_layout y
      join public.stops s on s.id = y.stop_id and s.deleted_at is null
      where y.trip_id = p_trip_id), '[]'::jsonb)
  );
end;
$$;

-- ----------------------------------------------------------- ensure_route ----
-- Idempotent first-open initialiser: Origin -> Destination -> Return with two
-- unspecified legs. Safe if two members open the canvas at the same instant:
-- the loser blocks on the trip_routes row and then sees the winner's route.
create function public.ensure_route(p_trip_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip    public.trips;
  v_rev     bigint;
  v_created boolean := false;
  v_k1 text; v_k2 text; v_k3 text;
  v_o uuid; v_d uuid; v_r uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_trip_id is null or not public.is_trip_member(p_trip_id) then
    raise exception 'not_trip_member' using errcode = '42501';
  end if;

  insert into public.trip_routes (trip_id) values (p_trip_id) on conflict (trip_id) do nothing;
  select revision into v_rev from public.trip_routes where trip_id = p_trip_id for update;

  if not exists (select 1 from public.stops where trip_id = p_trip_id) then
    select * into v_trip from public.trips where id = p_trip_id;
    v_k1 := public.route_key_between(null, null);
    v_k2 := public.route_key_between(v_k1, null);
    v_k3 := public.route_key_between(v_k2, null);

    insert into public.stops (trip_id, name, node_type, section, anchor, order_key)
    values (p_trip_id, v_trip.origin_label, 'location_group', 'departure', 'origin', v_k1)
    returning id into v_o;
    insert into public.stops (trip_id, name, node_type, section, anchor, order_key)
    values (p_trip_id, v_trip.destination_label, 'location_group', 'exploration', 'destination', v_k2)
    returning id into v_d;
    insert into public.stops (trip_id, name, node_type, section, anchor, order_key)
    values (p_trip_id, coalesce(v_trip.return_label, v_trip.origin_label),
            'location_group', 'return', 'return', v_k3)
    returning id into v_r;

    insert into public.legs (trip_id, from_stop_id, to_stop_id) values (p_trip_id, v_o, v_d);
    insert into public.legs (trip_id, from_stop_id, to_stop_id) values (p_trip_id, v_d, v_r);
    v_created := true;
  end if;

  return jsonb_build_object('revision', v_rev, 'created', v_created);
end;
$$;

-- ----------------------------------------------------------- insert_stop -----
-- Inserts a new physical stop between two consecutive stops (A -> B becomes
-- A -> X -> B) and splits the leg atomically.
--   p_after_stop_id : A. NULL = "add to the end of p_section".
--   p_section       : NULL = same section as A. Must lie between A's and B's.
--   p_keep_info_on  : which half keeps the existing leg (mode, notes, times,
--                     and — in later phases — expenses): 'first' (A->X) or
--                     'second' (X->B). The other half starts unspecified.
create function public.insert_stop(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_name              text,
  p_type              public.stop_type default 'activity',
  p_subtype           text default null,
  p_section           public.route_section default null,
  p_after_stop_id     uuid default null,
  p_keep_info_on      text default 'first'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name    text := btrim(coalesce(p_name, ''));
  v_after   public.stops;
  v_next    public.stops;
  v_leg     public.legs;
  v_section public.route_section;
  v_new     uuid;
  v_rev     bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  if char_length(v_name) not between 1 and 120 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if p_keep_info_on is null or p_keep_info_on not in ('first', 'second') then
    raise exception 'invalid_leg_info_target' using errcode = 'P0001';
  end if;

  if p_after_stop_id is null then
    if p_section is null then
      raise exception 'invalid_section' using errcode = 'P0001';
    end if;
    select * into v_after from public.stops
    where trip_id = p_trip_id and deleted_at is null
      and section <= p_section and anchor is distinct from 'return'
    order by order_key desc limit 1;
  else
    select * into v_after from public.stops
    where id = p_after_stop_id and trip_id = p_trip_id and deleted_at is null;
  end if;
  if v_after.id is null then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;

  select * into v_next from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key > v_after.order_key
  order by order_key limit 1;
  if v_next.id is null then
    raise exception 'invalid_position' using errcode = 'P0001';
  end if;

  v_section := coalesce(p_section, v_after.section);
  if v_section < v_after.section or v_section > v_next.section then
    raise exception 'invalid_section' using errcode = 'P0001';
  end if;

  select * into v_leg from public.legs
  where trip_id = p_trip_id and deleted_at is null
    and from_stop_id = v_after.id and to_stop_id = v_next.id;
  if v_leg.id is null then
    raise exception 'route_corrupt: missing leg' using errcode = 'P0001';
  end if;

  insert into public.stops (trip_id, name, node_type, subtype, section, order_key)
  values (p_trip_id, v_name, p_type, nullif(btrim(coalesce(p_subtype, '')), ''), v_section,
          public.route_key_between(v_after.order_key, v_next.order_key))
  returning id into v_new;

  if p_keep_info_on = 'first' then
    update public.legs set to_stop_id = v_new where id = v_leg.id;
    insert into public.legs (trip_id, from_stop_id, to_stop_id) values (p_trip_id, v_new, v_next.id);
  else
    update public.legs set from_stop_id = v_new where id = v_leg.id;
    insert into public.legs (trip_id, from_stop_id, to_stop_id) values (p_trip_id, v_after.id, v_new);
  end if;

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('stop_id', v_new, 'revision', v_rev);
end;
$$;

-- ----------------------------------------------------------- delete_stop -----
-- Removes an intermediate stop (A -> X -> B becomes A -> B). The two legs that
-- touched X are soft-deleted (rows kept) and a fresh unspecified A -> B leg is
-- created. The three fixed endpoints are protected.
create function public.delete_stop(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_stop_id           uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stop public.stops;
  v_prev public.stops;
  v_next public.stops;
  v_rev  bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  select * into v_stop from public.stops
  where id = p_stop_id and trip_id = p_trip_id and deleted_at is null;
  if v_stop.id is null then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;
  if v_stop.anchor is not null then
    raise exception 'anchor_protected' using errcode = 'P0001';
  end if;

  select * into v_prev from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key < v_stop.order_key
  order by order_key desc limit 1;
  select * into v_next from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key > v_stop.order_key
  order by order_key limit 1;

  update public.legs set deleted_at = now()
  where trip_id = p_trip_id and deleted_at is null
    and (to_stop_id = v_stop.id or from_stop_id = v_stop.id);
  update public.stops set deleted_at = now() where id = v_stop.id;
  insert into public.legs (trip_id, from_stop_id, to_stop_id) values (p_trip_id, v_prev.id, v_next.id);

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- ------------------------------------------------------------- move_stop -----
-- Swaps a non-anchor stop with its neighbour ('earlier' | 'later'). The legs are
-- re-pointed (never recreated), so every leg keeps its mode, notes and id. The
-- moved stop adopts the neighbour's section when it crosses a section boundary.
-- The origin and return endpoints can never be displaced.
create function public.move_stop(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_stop_id           uuid,
  p_direction         text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_x      public.stops;
  v_other  public.stops;
  v_e      public.stops;   -- the earlier of the two before the swap
  v_l      public.stops;   -- the later of the two before the swap
  v_pp     public.stops;
  v_nn     public.stops;
  v_lpp    uuid;
  v_lm     uuid;
  v_ln     uuid;
  v_rev    bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  if p_direction is null or p_direction not in ('earlier', 'later') then
    raise exception 'invalid_direction' using errcode = 'P0001';
  end if;
  select * into v_x from public.stops
  where id = p_stop_id and trip_id = p_trip_id and deleted_at is null;
  if v_x.id is null then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;
  if v_x.anchor is not null then
    raise exception 'anchor_protected' using errcode = 'P0001';
  end if;

  if p_direction = 'earlier' then
    select * into v_other from public.stops
    where trip_id = p_trip_id and deleted_at is null and order_key < v_x.order_key
    order by order_key desc limit 1;
    v_e := v_other; v_l := v_x;
  else
    select * into v_other from public.stops
    where trip_id = p_trip_id and deleted_at is null and order_key > v_x.order_key
    order by order_key limit 1;
    v_e := v_x; v_l := v_other;
  end if;
  if v_other.id is null or v_other.anchor in ('origin', 'return') then
    raise exception 'move_blocked' using errcode = 'P0001';
  end if;

  select * into v_pp from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key < v_e.order_key
  order by order_key desc limit 1;
  select * into v_nn from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key > v_l.order_key
  order by order_key limit 1;
  if v_pp.id is null or v_nn.id is null then
    raise exception 'move_blocked' using errcode = 'P0001';
  end if;

  select id into v_lpp from public.legs
  where trip_id = p_trip_id and deleted_at is null and from_stop_id = v_pp.id and to_stop_id = v_e.id;
  select id into v_lm from public.legs
  where trip_id = p_trip_id and deleted_at is null and from_stop_id = v_e.id and to_stop_id = v_l.id;
  select id into v_ln from public.legs
  where trip_id = p_trip_id and deleted_at is null and from_stop_id = v_l.id and to_stop_id = v_nn.id;
  if v_lpp is null or v_lm is null or v_ln is null then
    raise exception 'route_corrupt: missing leg' using errcode = 'P0001';
  end if;

  -- New order key for the moved stop, strictly between its new neighbours.
  if p_direction = 'earlier' then
    update public.stops
    set order_key = public.route_key_between(v_pp.order_key, v_e.order_key),
        section = v_other.section
    where id = v_x.id;
  else
    update public.stops
    set order_key = public.route_key_between(v_l.order_key, v_nn.order_key),
        section = v_other.section
    where id = v_x.id;
  end if;

  -- PP->E, E->L, L->NN  becomes  PP->L, L->E, E->NN (legs re-pointed; the
  -- middle leg is parked as deleted while the unique indexes are rearranged).
  update public.legs set deleted_at = now() where id = v_lm;
  update public.legs set to_stop_id = v_l.id where id = v_lpp;
  update public.legs set from_stop_id = v_e.id where id = v_ln;
  update public.legs set from_stop_id = v_l.id, to_stop_id = v_e.id, deleted_at = null where id = v_lm;

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- ------------------------------------------------------ set_stop_section -----
-- Changes a stop's section without reordering. Valid only while the route stays
-- monotonic (previous stop's section <= new <= next stop's section).
create function public.set_stop_section(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_stop_id           uuid,
  p_section           public.route_section
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_x    public.stops;
  v_prev public.stops;
  v_next public.stops;
  v_rev  bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  select * into v_x from public.stops
  where id = p_stop_id and trip_id = p_trip_id and deleted_at is null;
  if v_x.id is null then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;
  if v_x.anchor is not null then
    raise exception 'anchor_protected' using errcode = 'P0001';
  end if;
  if p_section is null then
    raise exception 'invalid_section' using errcode = 'P0001';
  end if;

  select * into v_prev from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key < v_x.order_key
  order by order_key desc limit 1;
  select * into v_next from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key > v_x.order_key
  order by order_key limit 1;
  if p_section < v_prev.section or p_section > v_next.section then
    raise exception 'invalid_section' using errcode = 'P0001';
  end if;

  if p_section <> v_x.section then
    update public.stops set section = p_section where id = v_x.id;
  end if;
  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- ----------------------------------------------------------- layout RPCs -----
-- Batch-saves canvas offsets (called once per drag end, never per frame). Does
-- not touch the route revision: positions are visual only, last write wins.
create function public.set_stop_positions(p_trip_id uuid, p_positions jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item  jsonb;
  v_stop  uuid;
  v_dx    integer;
  v_dy    integer;
  v_count integer := 0;
begin
  perform public.assert_route_editor(p_trip_id);
  if p_positions is null or jsonb_typeof(p_positions) <> 'array'
     or jsonb_array_length(p_positions) > 500 then
    raise exception 'invalid_positions' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_positions) loop
    begin
      v_stop := (v_item ->> 'stop_id')::uuid;
      v_dx := round((v_item ->> 'dx')::numeric)::integer;
      v_dy := round((v_item ->> 'dy')::numeric)::integer;
    exception when others then
      raise exception 'invalid_positions' using errcode = 'P0001';
    end;
    if v_dx not between -50000 and 50000 or v_dy not between -50000 and 50000 then
      raise exception 'invalid_positions' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.stops
                   where id = v_stop and trip_id = p_trip_id and deleted_at is null) then
      raise exception 'stop_not_found' using errcode = 'P0001';
    end if;
    insert into public.stop_layout (stop_id, trip_id, dx, dy)
    values (v_stop, p_trip_id, v_dx, v_dy)
    on conflict (stop_id) do update set dx = excluded.dx, dy = excluded.dy;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Auto Arrange: every stop returns to its auto-layout slot. UPDATEs (not
-- deletes) so realtime subscribers filtered by trip_id receive the change.
create function public.reset_layout(p_trip_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.assert_route_editor(p_trip_id);
  update public.stop_layout set dx = 0, dy = 0
  where trip_id = p_trip_id and (dx <> 0 or dy <> 0);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.get_route(uuid)       from public, anon, authenticated;
revoke all on function public.ensure_route(uuid)    from public, anon, authenticated;
revoke all on function public.insert_stop(uuid, bigint, text, public.stop_type, text, public.route_section, uuid, text)
  from public, anon, authenticated;
revoke all on function public.delete_stop(uuid, bigint, uuid)                from public, anon, authenticated;
revoke all on function public.move_stop(uuid, bigint, uuid, text)            from public, anon, authenticated;
revoke all on function public.set_stop_section(uuid, bigint, uuid, public.route_section)
  from public, anon, authenticated;
revoke all on function public.set_stop_positions(uuid, jsonb)                from public, anon, authenticated;
revoke all on function public.reset_layout(uuid)                             from public, anon, authenticated;

grant execute on function public.get_route(uuid)       to authenticated;
grant execute on function public.ensure_route(uuid)    to authenticated;
grant execute on function public.insert_stop(uuid, bigint, text, public.stop_type, text, public.route_section, uuid, text)
  to authenticated;
grant execute on function public.delete_stop(uuid, bigint, uuid)             to authenticated;
grant execute on function public.move_stop(uuid, bigint, uuid, text)         to authenticated;
grant execute on function public.set_stop_section(uuid, bigint, uuid, public.route_section)
  to authenticated;
grant execute on function public.set_stop_positions(uuid, jsonb)             to authenticated;
grant execute on function public.reset_layout(uuid)                          to authenticated;

-- ---------------------------------------------------------------- realtime --
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.stops, public.legs, public.stop_layout, public.trip_routes;
  end if;
end;
$$;
