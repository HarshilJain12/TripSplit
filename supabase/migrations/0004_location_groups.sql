-- =============================================================================
-- 0004_location_groups.sql  —  TripSplit Phase 4 (expandable location groups)
--
-- Forward-only. A LOCATION GROUP (Delhi, Manali, …) is an organisational label
-- on a CONTIGUOUS run of physical stops. It is never a stop itself: it owns no
-- legs, no order key and (later) no expenses. The itinerary stays the flat,
-- ordered list of stops joined by legs from 0003.
--
--   location_groups  name + notes + version + soft delete.
--   stops.group_id   membership (structural: changed only through RPCs).
--   group_layout     canvas offset of a group container from its auto slot.
--                    Visual only, like stop_layout. A grouped stop's own
--                    stop_layout offset is relative to its slot INSIDE the group.
--
-- Invariants (checked by route_assert_groups, called from route_assert_valid
-- before every structural RPC returns; any violation rolls back):
--   * every live group has >= 1 live stop (empty groups are removed);
--   * a group's live stops are contiguous in itinerary order;
--   * a group's live stops share one section (chapter);
--   * no live stop belongs to a deleted group.
--
-- Rules (PROJECT_PLAN §5, §21 G3):
--   * A stop inserted between two stops of the same group joins that group.
--     Next to a group (but not inside) it is ungrouped unless the caller asks
--     to add it to the adjacent group. Groups never nest.
--   * Moving an ungrouped stop or a whole group past a group jumps over the
--     whole group. A grouped stop moves only inside its group; leaving a group
--     is an explicit action (set_stop_group).
--   * Ungrouping / deleting a group never deletes stops.
-- =============================================================================

-- ------------------------------------------------------- location_groups ----
create table public.location_groups (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips (id) on delete restrict,
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  notes      text check (notes is null or char_length(notes) <= 2000),
  version    integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint location_groups_trip_id_id_key unique (trip_id, id)
);
create index location_groups_trip_idx on public.location_groups (trip_id);

create trigger location_groups_set_updated_at
  before update on public.location_groups
  for each row execute function public.set_updated_at();
create trigger location_groups_bump_version
  before update on public.location_groups
  for each row execute function public.bump_version();

-- Composite FK: a stop can only ever belong to a group of its own trip.
alter table public.stops add column group_id uuid;
alter table public.stops
  add constraint stops_group_fk foreign key (trip_id, group_id)
  references public.location_groups (trip_id, id) on delete restrict;
create index stops_group_idx on public.stops (group_id) where group_id is not null;

-- ---------------------------------------------------------- group_layout ----
create table public.group_layout (
  group_id   uuid primary key,
  trip_id    uuid not null references public.trips (id) on delete restrict,
  dx         integer not null default 0 check (dx between -50000 and 50000),
  dy         integer not null default 0 check (dy between -50000 and 50000),
  updated_at timestamptz not null default now(),
  constraint group_layout_group_fk foreign key (trip_id, group_id)
    references public.location_groups (trip_id, id) on delete restrict
);
create index group_layout_trip_idx on public.group_layout (trip_id);

create trigger group_layout_set_updated_at
  before update on public.group_layout
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------- helpers ------
-- Soft-deletes live groups that no longer contain any live stop.
create function public.route_group_cleanup(p_trip_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.location_groups g
  set deleted_at = now()
  where g.trip_id = p_trip_id and g.deleted_at is null
    and not exists (select 1 from public.stops s
                    where s.group_id = g.id and s.deleted_at is null);
$$;

create function public.route_assert_groups(p_trip_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_bad   int;
  v_runs  int;
  v_ids   int;
begin
  -- live stop in a deleted (or foreign) group
  select count(*) into v_bad
  from public.stops s
  where s.trip_id = p_trip_id and s.deleted_at is null and s.group_id is not null
    and not exists (select 1 from public.location_groups g
                    where g.id = s.group_id and g.trip_id = p_trip_id and g.deleted_at is null);
  if v_bad > 0 then
    raise exception 'route_corrupt: stop in a deleted group' using errcode = 'P0001';
  end if;

  -- empty live group
  select count(*) into v_bad
  from public.location_groups g
  where g.trip_id = p_trip_id and g.deleted_at is null
    and not exists (select 1 from public.stops s where s.group_id = g.id and s.deleted_at is null);
  if v_bad > 0 then
    raise exception 'route_corrupt: empty group' using errcode = 'P0001';
  end if;

  -- one chapter per group
  select count(*) into v_bad from (
    select group_id from public.stops
    where trip_id = p_trip_id and deleted_at is null and group_id is not null
    group by group_id having count(distinct section) > 1
  ) x;
  if v_bad > 0 then
    raise exception 'group_mixed_sections' using errcode = 'P0001';
  end if;

  -- contiguity: each group forms exactly one run in itinerary order
  select count(*) filter (where group_id is not null and group_id is distinct from prev_group),
         count(distinct group_id)
    into v_runs, v_ids
  from (
    select group_id, lag(group_id) over (order by order_key) as prev_group
    from public.stops where trip_id = p_trip_id and deleted_at is null
  ) s;
  if v_runs <> v_ids then
    raise exception 'group_not_contiguous' using errcode = 'P0001';
  end if;
end;
$$;

-- Same checks as 0003, plus the group invariants.
create or replace function public.route_assert_valid(p_trip_id uuid)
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

  perform public.route_assert_groups(p_trip_id);
end;
$$;

-- Moves a contiguous block of stops (first..last) one "item" earlier or later.
-- The neighbouring item is either a single stop or — when the neighbour is in a
-- group and the block is not moving inside that group — the whole group.
--   p_within: the group the block is reordering inside (a grouped stop), or NULL.
-- Only the moved block is re-keyed; the three boundary legs are re-pointed
-- (never recreated), so every leg keeps its id, mode and notes. The moved block
-- adopts the neighbouring item's section (same rule as 0003's move_stop).
create function public.route_move_block(
  p_trip_id   uuid,
  p_first_id  uuid,
  p_last_id   uuid,
  p_direction text,
  p_within    uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bf   public.stops;  -- moved block, first / last
  v_bl   public.stops;
  v_n    public.stops;  -- adjacent stop in the direction of travel
  v_of   public.stops;  -- other item, first / last
  v_ol   public.stops;
  v_ef   public.stops;  -- earlier item (before the swap), first / last
  v_el   public.stops;
  v_lf   public.stops;  -- later item (before the swap), first / last
  v_ll   public.stops;
  v_pp   public.stops;
  v_nn   public.stops;
  v_lpp  uuid;
  v_lm   uuid;
  v_ln   uuid;
  v_lo   text;
  v_hi   text;
  v_key  text;
  v_ids  uuid[];
  v_id   uuid;
begin
  if p_direction is null or p_direction not in ('earlier', 'later') then
    raise exception 'invalid_direction' using errcode = 'P0001';
  end if;
  select * into v_bf from public.stops where id = p_first_id and trip_id = p_trip_id and deleted_at is null;
  select * into v_bl from public.stops where id = p_last_id and trip_id = p_trip_id and deleted_at is null;
  if v_bf.id is null or v_bl.id is null then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;

  if p_direction = 'earlier' then
    select * into v_n from public.stops
    where trip_id = p_trip_id and deleted_at is null and order_key < v_bf.order_key
    order by order_key desc limit 1;
  else
    select * into v_n from public.stops
    where trip_id = p_trip_id and deleted_at is null and order_key > v_bl.order_key
    order by order_key limit 1;
  end if;
  if v_n.id is null then
    raise exception 'move_blocked' using errcode = 'P0001';
  end if;

  if p_within is not null then
    if v_n.group_id is distinct from p_within then
      raise exception 'move_leaves_group' using errcode = 'P0001';
    end if;
    v_of := v_n; v_ol := v_n;
  elsif v_n.group_id is not null then
    select * into v_of from public.stops
    where trip_id = p_trip_id and deleted_at is null and group_id = v_n.group_id
    order by order_key limit 1;
    select * into v_ol from public.stops
    where trip_id = p_trip_id and deleted_at is null and group_id = v_n.group_id
    order by order_key desc limit 1;
  else
    v_of := v_n; v_ol := v_n;
  end if;

  if exists (select 1 from public.stops
             where trip_id = p_trip_id and deleted_at is null
               and order_key between v_of.order_key and v_ol.order_key
               and anchor in ('origin', 'return')) then
    raise exception 'move_blocked' using errcode = 'P0001';
  end if;

  if p_direction = 'earlier' then
    v_ef := v_of; v_el := v_ol; v_lf := v_bf; v_ll := v_bl;
  else
    v_ef := v_bf; v_el := v_bl; v_lf := v_of; v_ll := v_ol;
  end if;

  select * into v_pp from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key < v_ef.order_key
  order by order_key desc limit 1;
  select * into v_nn from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key > v_ll.order_key
  order by order_key limit 1;
  if v_pp.id is null or v_nn.id is null then
    raise exception 'move_blocked' using errcode = 'P0001';
  end if;

  select id into v_lpp from public.legs
  where trip_id = p_trip_id and deleted_at is null and from_stop_id = v_pp.id and to_stop_id = v_ef.id;
  select id into v_lm from public.legs
  where trip_id = p_trip_id and deleted_at is null and from_stop_id = v_el.id and to_stop_id = v_lf.id;
  select id into v_ln from public.legs
  where trip_id = p_trip_id and deleted_at is null and from_stop_id = v_ll.id and to_stop_id = v_nn.id;
  if v_lpp is null or v_lm is null or v_ln is null then
    raise exception 'route_corrupt: missing leg' using errcode = 'P0001';
  end if;

  -- Re-key only the moved block, in its own order, inside the gap it moves to.
  -- No live stop sits in that gap, so the new keys cannot collide.
  if p_direction = 'earlier' then
    v_lo := v_pp.order_key; v_hi := v_ef.order_key;
  else
    v_lo := v_ll.order_key; v_hi := v_nn.order_key;
  end if;
  select array_agg(id order by order_key) into v_ids from public.stops
  where trip_id = p_trip_id and deleted_at is null
    and order_key between v_bf.order_key and v_bl.order_key;
  foreach v_id in array v_ids loop
    v_key := public.route_key_between(v_lo, v_hi);
    update public.stops set order_key = v_key, section = v_of.section where id = v_id;
    v_lo := v_key;
  end loop;

  -- PP->E.first, E.last->L.first, L.last->NN  becomes
  -- PP->L.first, L.last->E.first, E.last->NN   (the middle leg is parked as
  -- deleted while the unique "one leg in / one leg out" indexes are rearranged).
  update public.legs set deleted_at = now() where id = v_lm;
  update public.legs set to_stop_id = v_lf.id where id = v_lpp;
  update public.legs set from_stop_id = v_el.id where id = v_ln;
  update public.legs set from_stop_id = v_ll.id, to_stop_id = v_ef.id, deleted_at = null where id = v_lm;
end;
$$;

-- ------------------------------------------------- insert_stop (replaced) ----
-- Same as 0003 plus group handling:
--   * between two stops of one group  -> the new stop joins that group (G3);
--   * p_group_id                      -> join the group of the stop before or
--                                         after (must be one of them);
--   * p_new_group_name                -> the new stop becomes the first stop of
--                                         a brand-new group (no nesting).
drop function public.insert_stop(uuid, bigint, text, public.stop_type, text, public.route_section, uuid, text);

create function public.insert_stop(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_name              text,
  p_type              public.stop_type default 'activity',
  p_subtype           text default null,
  p_section           public.route_section default null,
  p_after_stop_id     uuid default null,
  p_keep_info_on      text default 'first',
  p_group_id          uuid default null,
  p_new_group_name    text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name     text := btrim(coalesce(p_name, ''));
  v_gname    text := nullif(btrim(coalesce(p_new_group_name, '')), '');
  v_after    public.stops;
  v_next     public.stops;
  v_leg      public.legs;
  v_section  public.route_section;
  v_group    uuid;
  v_gsection public.route_section;
  v_new      uuid;
  v_rev      bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  if char_length(v_name) not between 1 and 120 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if p_keep_info_on is null or p_keep_info_on not in ('first', 'second') then
    raise exception 'invalid_leg_info_target' using errcode = 'P0001';
  end if;
  if v_gname is not null and char_length(v_gname) > 80 then
    raise exception 'invalid_group_name' using errcode = 'P0001';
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

  -- Which group (if any) does the new stop belong to?
  if v_after.group_id is not null and v_after.group_id = v_next.group_id then
    if v_gname is not null then
      raise exception 'group_nesting' using errcode = 'P0001';
    end if;
    if p_group_id is not null and p_group_id <> v_after.group_id then
      raise exception 'invalid_group' using errcode = 'P0001';
    end if;
    v_group := v_after.group_id;
  elsif p_group_id is not null then
    if v_gname is not null then
      raise exception 'group_nesting' using errcode = 'P0001';
    end if;
    if p_group_id is distinct from v_after.group_id and p_group_id is distinct from v_next.group_id then
      raise exception 'invalid_group' using errcode = 'P0001';
    end if;
    v_group := p_group_id;
  end if;

  if v_group is not null then
    select section into v_gsection from public.stops
    where group_id = v_group and deleted_at is null limit 1;
    v_section := coalesce(p_section, v_gsection);
  else
    v_section := coalesce(p_section, v_after.section);
  end if;
  if v_section < v_after.section or v_section > v_next.section then
    raise exception 'invalid_section' using errcode = 'P0001';
  end if;

  if v_gname is not null then
    insert into public.location_groups (trip_id, name) values (p_trip_id, v_gname)
    returning id into v_group;
  end if;

  select * into v_leg from public.legs
  where trip_id = p_trip_id and deleted_at is null
    and from_stop_id = v_after.id and to_stop_id = v_next.id;
  if v_leg.id is null then
    raise exception 'route_corrupt: missing leg' using errcode = 'P0001';
  end if;

  insert into public.stops (trip_id, name, node_type, subtype, section, order_key, group_id)
  values (p_trip_id, v_name, p_type, nullif(btrim(coalesce(p_subtype, '')), ''), v_section,
          public.route_key_between(v_after.order_key, v_next.order_key), v_group)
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
  return jsonb_build_object('stop_id', v_new, 'group_id', v_group, 'revision', v_rev);
end;
$$;

-- ------------------------------------------------- delete_stop (replaced) ----
-- Same as 0003; additionally removes a group left without stops.
create or replace function public.delete_stop(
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
  perform public.route_group_cleanup(p_trip_id);

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- --------------------------------------------------- move_stop (replaced) ----
-- Ungrouped stop: swaps with the next item (a stop, or a whole group).
-- Grouped stop: reorders inside its group only (move_leaves_group at the edge).
create or replace function public.move_stop(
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
  v_x   public.stops;
  v_rev bigint;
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

  perform public.route_move_block(p_trip_id, v_x.id, v_x.id, p_direction, v_x.group_id);

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- ------------------------------------------------------------ group RPCs -----
create function public.route_group_or_fail(p_trip_id uuid, p_group_id uuid)
returns public.location_groups
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_g public.location_groups;
begin
  select * into v_g from public.location_groups
  where id = p_group_id and trip_id = p_trip_id and deleted_at is null;
  if v_g.id is null then
    raise exception 'group_not_found' using errcode = 'P0001';
  end if;
  return v_g;
end;
$$;

-- Groups an existing contiguous run of ungrouped stops (first..last, inclusive).
create function public.create_group(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_name              text,
  p_first_stop_id     uuid,
  p_last_stop_id      uuid default null,
  p_notes             text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_f     public.stops;
  v_l     public.stops;
  v_tmp   public.stops;
  v_group uuid;
  v_rev   bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  if char_length(v_name) not between 1 and 80 then
    raise exception 'invalid_group_name' using errcode = 'P0001';
  end if;
  select * into v_f from public.stops
  where id = p_first_stop_id and trip_id = p_trip_id and deleted_at is null;
  select * into v_l from public.stops
  where id = coalesce(p_last_stop_id, p_first_stop_id) and trip_id = p_trip_id and deleted_at is null;
  if v_f.id is null or v_l.id is null then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;
  if v_l.order_key < v_f.order_key then
    v_tmp := v_f; v_f := v_l; v_l := v_tmp;
  end if;
  if exists (select 1 from public.stops
             where trip_id = p_trip_id and deleted_at is null and group_id is not null
               and order_key between v_f.order_key and v_l.order_key) then
    raise exception 'already_grouped' using errcode = 'P0001';
  end if;

  insert into public.location_groups (trip_id, name, notes) values (p_trip_id, v_name, v_notes)
  returning id into v_group;
  update public.stops set group_id = v_group
  where trip_id = p_trip_id and deleted_at is null
    and order_key between v_f.order_key and v_l.order_key;
  -- Their offsets were relative to standalone slots; start clean inside the group.
  update public.stop_layout y set dx = 0, dy = 0
  from public.stops s
  where y.stop_id = s.id and s.group_id = v_group and (y.dx <> 0 or y.dy <> 0);

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('group_id', v_group, 'revision', v_rev);
end;
$$;

-- Adds a stop to a group (it must sit right before or after the group) or, with
-- p_group_id NULL, removes it from its group (it must be the group's first or
-- last stop). Anything that would split a group is rejected by the invariants.
create function public.set_stop_group(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_stop_id           uuid,
  p_group_id          uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_x   public.stops;
  v_rev bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  select * into v_x from public.stops
  where id = p_stop_id and trip_id = p_trip_id and deleted_at is null;
  if v_x.id is null then
    raise exception 'stop_not_found' using errcode = 'P0001';
  end if;
  if p_group_id is not null then
    perform public.route_group_or_fail(p_trip_id, p_group_id);
  end if;
  if v_x.group_id is distinct from p_group_id then
    update public.stops set group_id = p_group_id where id = v_x.id;
    update public.stop_layout set dx = 0, dy = 0 where stop_id = v_x.id and (dx <> 0 or dy <> 0);
    perform public.route_group_cleanup(p_trip_id);
  end if;

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- Removes the group label. Every stop, leg and note stays exactly where it was.
create function public.ungroup(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_group_id          uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rev bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  perform public.route_group_or_fail(p_trip_id, p_group_id);
  update public.stop_layout y set dx = 0, dy = 0
  from public.stops s
  where y.stop_id = s.id and s.group_id = p_group_id and s.deleted_at is null and (y.dx <> 0 or y.dy <> 0);
  update public.stops set group_id = null where group_id = p_group_id and deleted_at is null;
  update public.location_groups set deleted_at = now() where id = p_group_id;

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- Moves a whole group one item earlier/later (past a stop or another group).
create function public.move_group(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_group_id          uuid,
  p_direction         text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first uuid;
  v_last  uuid;
  v_rev   bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  perform public.route_group_or_fail(p_trip_id, p_group_id);
  if exists (select 1 from public.stops
             where group_id = p_group_id and deleted_at is null and anchor in ('origin', 'return')) then
    raise exception 'anchor_protected' using errcode = 'P0001';
  end if;
  select id into v_first from public.stops
  where group_id = p_group_id and deleted_at is null order by order_key limit 1;
  select id into v_last from public.stops
  where group_id = p_group_id and deleted_at is null order by order_key desc limit 1;

  perform public.route_move_block(p_trip_id, v_first, v_last, p_direction, null);

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- Moves every stop of a group to another chapter without reordering (only
-- possible at a chapter boundary: the route must stay monotonic).
create function public.set_group_section(
  p_trip_id           uuid,
  p_expected_revision bigint,
  p_group_id          uuid,
  p_section           public.route_section
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first public.stops;
  v_last  public.stops;
  v_prev  public.stops;
  v_next  public.stops;
  v_rev   bigint;
begin
  perform public.route_begin(p_trip_id, p_expected_revision);
  perform public.route_group_or_fail(p_trip_id, p_group_id);
  if p_section is null then
    raise exception 'invalid_section' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stops
             where group_id = p_group_id and deleted_at is null and anchor is not null) then
    raise exception 'anchor_protected' using errcode = 'P0001';
  end if;
  select * into v_first from public.stops
  where group_id = p_group_id and deleted_at is null order by order_key limit 1;
  select * into v_last from public.stops
  where group_id = p_group_id and deleted_at is null order by order_key desc limit 1;
  select * into v_prev from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key < v_first.order_key
  order by order_key desc limit 1;
  select * into v_next from public.stops
  where trip_id = p_trip_id and deleted_at is null and order_key > v_last.order_key
  order by order_key limit 1;
  if p_section < v_prev.section or p_section > v_next.section then
    raise exception 'invalid_section' using errcode = 'P0001';
  end if;

  update public.stops set section = p_section
  where group_id = p_group_id and deleted_at is null and section <> p_section;

  v_rev := public.route_bump(p_trip_id);
  perform public.route_assert_valid(p_trip_id);
  return jsonb_build_object('revision', v_rev);
end;
$$;

-- Canvas offset of a group container (visual only; no revision bump).
create function public.set_group_position(p_trip_id uuid, p_group_id uuid, p_dx integer, p_dy integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_route_editor(p_trip_id);
  if p_dx is null or p_dy is null
     or p_dx not between -50000 and 50000 or p_dy not between -50000 and 50000 then
    raise exception 'invalid_positions' using errcode = 'P0001';
  end if;
  perform public.route_group_or_fail(p_trip_id, p_group_id);
  insert into public.group_layout (group_id, trip_id, dx, dy)
  values (p_group_id, p_trip_id, p_dx, p_dy)
  on conflict (group_id) do update set dx = excluded.dx, dy = excluded.dy;
end;
$$;

-- Auto Arrange now also resets group containers.
create or replace function public.reset_layout(p_trip_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a integer;
  v_b integer;
begin
  perform public.assert_route_editor(p_trip_id);
  update public.stop_layout set dx = 0, dy = 0
  where trip_id = p_trip_id and (dx <> 0 or dy <> 0);
  get diagnostics v_a = row_count;
  update public.group_layout set dx = 0, dy = 0
  where trip_id = p_trip_id and (dx <> 0 or dy <> 0);
  get diagnostics v_b = row_count;
  return v_a + v_b;
end;
$$;

-- get_route: same snapshot plus groups and their layout.
create or replace function public.get_route(p_trip_id uuid)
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
                              'stops', '[]'::jsonb, 'legs', '[]'::jsonb, 'layout', '[]'::jsonb,
                              'groups', '[]'::jsonb, 'group_layout', '[]'::jsonb);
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
      where y.trip_id = p_trip_id), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.created_at, g.id)
      from public.location_groups g where g.trip_id = p_trip_id and g.deleted_at is null), '[]'::jsonb),
    'group_layout', coalesce((
      select jsonb_agg(jsonb_build_object('group_id', y.group_id, 'dx', y.dx, 'dy', y.dy))
      from public.group_layout y
      join public.location_groups g on g.id = y.group_id and g.deleted_at is null
      where y.trip_id = p_trip_id), '[]'::jsonb)
  );
end;
$$;

-- ------------------------------------------------------------ privileges -----
revoke all on public.location_groups, public.group_layout from public, anon, authenticated;
grant select on public.location_groups, public.group_layout to authenticated;
-- Name and notes are plain field edits (version-guarded by the client).
grant update (name, notes) on public.location_groups to authenticated;
grant all on public.location_groups, public.group_layout to service_role;

alter table public.location_groups enable row level security;
alter table public.group_layout    enable row level security;

create policy location_groups_select on public.location_groups
  for select to authenticated using (public.is_trip_member(trip_id));
create policy group_layout_select on public.group_layout
  for select to authenticated using (public.is_trip_member(trip_id));
create policy location_groups_update_editors on public.location_groups
  for update to authenticated
  using (deleted_at is null and public.can_edit_route(trip_id))
  with check (deleted_at is null and public.can_edit_route(trip_id));

revoke all on function public.route_group_cleanup(uuid)                       from public, anon, authenticated;
revoke all on function public.route_assert_groups(uuid)                       from public, anon, authenticated;
revoke all on function public.route_move_block(uuid, uuid, uuid, text, uuid)  from public, anon, authenticated;
revoke all on function public.route_group_or_fail(uuid, uuid)                 from public, anon, authenticated;

revoke all on function public.insert_stop(uuid, bigint, text, public.stop_type, text, public.route_section, uuid, text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.create_group(uuid, bigint, text, uuid, uuid, text)        from public, anon, authenticated;
revoke all on function public.set_stop_group(uuid, bigint, uuid, uuid)                 from public, anon, authenticated;
revoke all on function public.ungroup(uuid, bigint, uuid)                              from public, anon, authenticated;
revoke all on function public.move_group(uuid, bigint, uuid, text)                     from public, anon, authenticated;
revoke all on function public.set_group_section(uuid, bigint, uuid, public.route_section) from public, anon, authenticated;
revoke all on function public.set_group_position(uuid, uuid, integer, integer)         from public, anon, authenticated;

grant execute on function public.insert_stop(uuid, bigint, text, public.stop_type, text, public.route_section, uuid, text, uuid, text)
  to authenticated;
grant execute on function public.create_group(uuid, bigint, text, uuid, uuid, text)        to authenticated;
grant execute on function public.set_stop_group(uuid, bigint, uuid, uuid)                 to authenticated;
grant execute on function public.ungroup(uuid, bigint, uuid)                              to authenticated;
grant execute on function public.move_group(uuid, bigint, uuid, text)                     to authenticated;
grant execute on function public.set_group_section(uuid, bigint, uuid, public.route_section) to authenticated;
grant execute on function public.set_group_position(uuid, uuid, integer, integer)         to authenticated;

-- ---------------------------------------------------------------- realtime --
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.location_groups, public.group_layout;
  end if;
end;
$$;
