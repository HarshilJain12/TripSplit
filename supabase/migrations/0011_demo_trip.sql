-- 0011_demo_trip.sql — per-user demo trip ("Manali Diaries (demo)").
--
-- create_demo_trip() builds a fully populated example trip OWNED BY THE CALLER,
-- so an evaluator can explore every feature without a shared editable trip.
--   * Structure and money go through the existing validated RPCs (create_trip,
--     ensure_route, insert_stop, create_expense) as the caller: the same
--     invariants, eligibility checks and allocation rules as the UI.
--   * Three dormant companion accounts (Riya / Karan / Neha) are added as
--     members. They have no password and nobody can sign in as them, so no
--     one can read the trips they belong to. They must exist first: the owner
--     runs supabase/seed/demo_companions.sql once. Missing -> demo_unavailable.
--   * Dates are relative to today: the trip started 6 days ago and ends
--     tomorrow (status ongoing), so it looks live whenever it is created.
--   * Demonstrates: Delhi location group + a second group, every transport
--     mode family, overnight legs, TBD / unspecified mode, a late joiner
--     (Neha, from Manali), an early leaver (Karan, after Solang), a skipped
--     stop (Rohtang Pass), node participants (paragliding), an advance tour
--     package with an exact split, equal splits with remainders, a
--     single-person expense, and estimates on upcoming items (never money).
-- No RLS or auth rule is relaxed; the function only acts on a trip it creates.

-- ------------------------------------------------------- private helper ----
create function public.demo_stop(
  p_trip_id   uuid,
  p_name      text,
  p_type      public.stop_type,
  p_subtype   text,
  p_section   public.route_section,
  p_after     uuid,
  p_group_id  uuid default null,
  p_new_group text default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_rev bigint;
begin
  select revision into v_rev from public.trip_routes where trip_id = p_trip_id;
  return public.insert_stop(p_trip_id, v_rev, p_name, p_type, p_subtype, p_section, p_after,
                            'first', p_group_id, p_new_group);
end;
$$;
revoke all on function public.demo_stop(uuid, text, public.stop_type, text, public.route_section, uuid, uuid, text)
  from public, anon, authenticated;

-- ------------------------------------------------------- create_demo_trip ----
create function public.create_demo_trip()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_name constant text := 'Manali Diaries (demo)';
  c_tz   constant text := 'Asia/Kolkata';
  v_uid  uuid := auth.uid();
  v_d    date := (now() at time zone 'Asia/Kolkata')::date - 6;  -- day 0 of the trip
  v_trip uuid;
  u_riya uuid; u_karan uuid; u_neha uuid;
  m_me uuid; m_riya uuid; m_karan uuid; m_neha uuid;
  s_origin uuid; s_manali uuid; s_return uuid;
  s_ndls uuid; s_checkin uuid; s_sarojini uuid; s_tea uuid; s_checkout uuid; s_cab uuid;
  s_solang uuid; s_sissu uuid; s_rohtang uuid; s_kasol uuid; s_volvo uuid; s_isbt uuid;
  g_delhi uuid; g_lahaul uuid;
  x jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select id into u_riya  from auth.users where email = 'demo-riya@tripsplit.invalid';
  select id into u_karan from auth.users where email = 'demo-karan@tripsplit.invalid';
  select id into u_neha  from auth.users where email = 'demo-neha@tripsplit.invalid';
  if u_riya is null or u_karan is null or u_neha is null
     or v_uid in (u_riya, u_karan, u_neha) then
    raise exception 'demo_unavailable' using errcode = 'P0001';
  end if;

  -- A few demo copies per user is plenty; stops accidental spamming.
  if (select count(*) from public.trips t
      join public.trip_members m on m.trip_id = t.id and m.user_id = v_uid and m.role = 'admin'
      where t.name = c_name and t.created_by = v_uid) >= 3 then
    raise exception 'demo_limit' using errcode = 'P0001';
  end if;

  -- ---------------------------------------------------------------- trip --
  v_trip := public.create_trip(c_name, 'Mumbai', 'Manali', v_d, v_d + 7, 'INR', c_tz, null);
  update public.trips set budget_minor = 9000000 where id = v_trip;  -- Rs 90,000 planning budget

  select id into m_me from public.trip_members where trip_id = v_trip and user_id = v_uid;
  -- The organiser travelled from day 0 (joined_at stays the real sign-up time).
  update public.trip_members set participates_from = (v_d + time '00:00') at time zone c_tz
  where id = m_me;

  insert into public.trip_members (trip_id, user_id, role, joined_at, participates_from)
  values (v_trip, u_riya, 'member', now() + interval '1 second', (v_d + time '00:00') at time zone c_tz)
  returning id into m_riya;
  insert into public.trip_members (trip_id, user_id, role, joined_at, participates_from, participates_until)
  values (v_trip, u_karan, 'member', now() + interval '2 seconds', (v_d + time '00:00') at time zone c_tz,
          ((v_d + 3) + time '20:00') at time zone c_tz)
  returning id into m_karan;
  insert into public.trip_members (trip_id, user_id, role, joined_at, participates_from)
  values (v_trip, u_neha, 'member', now() + interval '3 seconds', ((v_d + 2) + time '09:30') at time zone c_tz)
  returning id into m_neha;

  -- --------------------------------------------------------------- route --
  perform public.ensure_route(v_trip);
  select id into s_origin from public.stops where trip_id = v_trip and anchor = 'origin';
  select id into s_manali from public.stops where trip_id = v_trip and anchor = 'destination';
  select id into s_return from public.stops where trip_id = v_trip and anchor = 'return';

  x := public.demo_stop(v_trip, 'New Delhi Railway Station', 'transit', 'railway', 'departure', s_origin, null, 'Delhi');
  s_ndls := (x ->> 'stop_id')::uuid; g_delhi := (x ->> 'group_id')::uuid;
  x := public.demo_stop(v_trip, 'Hotel check-in, Karol Bagh', 'accommodation', 'checkin', 'departure', s_ndls, g_delhi);
  s_checkin := (x ->> 'stop_id')::uuid;
  x := public.demo_stop(v_trip, 'Sarojini Market', 'activity', 'shopping', 'departure', s_checkin, g_delhi);
  s_sarojini := (x ->> 'stop_id')::uuid;
  x := public.demo_stop(v_trip, 'Tea break', 'activity', 'tea', 'departure', s_sarojini, g_delhi);
  s_tea := (x ->> 'stop_id')::uuid;
  x := public.demo_stop(v_trip, 'Hotel checkout', 'accommodation', 'checkout', 'departure', s_tea, g_delhi);
  s_checkout := (x ->> 'stop_id')::uuid;
  x := public.demo_stop(v_trip, 'Cab pickup point', 'transit', 'cab', 'departure', s_checkout, g_delhi);
  s_cab := (x ->> 'stop_id')::uuid;

  x := public.demo_stop(v_trip, 'Solang Valley', 'activity', 'adventure', 'exploration', s_manali);
  s_solang := (x ->> 'stop_id')::uuid;
  x := public.demo_stop(v_trip, 'Sissu', 'activity', 'sightseeing', 'exploration', s_solang, null, 'Lahaul day trip');
  s_sissu := (x ->> 'stop_id')::uuid; g_lahaul := (x ->> 'group_id')::uuid;
  x := public.demo_stop(v_trip, 'Rohtang Pass', 'activity', 'viewpoint', 'exploration', s_sissu, g_lahaul);
  s_rohtang := (x ->> 'stop_id')::uuid;
  x := public.demo_stop(v_trip, 'Kasol', 'accommodation', 'hostel', 'exploration', s_rohtang);
  s_kasol := (x ->> 'stop_id')::uuid;

  x := public.demo_stop(v_trip, 'Manali Volvo stand', 'transit', 'bus', 'return', s_kasol);
  s_volvo := (x ->> 'stop_id')::uuid;
  x := public.demo_stop(v_trip, 'Delhi ISBT Kashmere Gate', 'transit', 'bus', 'return', s_volvo);
  s_isbt := (x ->> 'stop_id')::uuid;

  -- Official participation anchors, as an admin would set them.
  update public.trip_members set join_stop_id = s_manali, participation_set_by = v_uid, participation_set_at = now()
  where id = m_neha;
  update public.trip_members set leave_stop_id = s_solang, participation_set_by = v_uid, participation_set_at = now()
  where id = m_karan;

  -- Stop details (plain field edits; the timing triggers still validate them).
  update public.stops set departure_at = (v_d + time '16:00') at time zone c_tz where id = s_origin;
  update public.stops set arrival_at = ((v_d + 1) + time '08:30') at time zone c_tz,
                          departure_at = ((v_d + 1) + time '09:00') at time zone c_tz where id = s_ndls;
  update public.stops set arrival_at = ((v_d + 1) + time '09:45') at time zone c_tz,
                          departure_at = ((v_d + 1) + time '11:30') at time zone c_tz,
                          notes = 'Day-use room to freshen up before the evening cab.' where id = s_checkin;
  update public.stops set arrival_at = ((v_d + 1) + time '12:15') at time zone c_tz,
                          departure_at = ((v_d + 1) + time '15:00') at time zone c_tz where id = s_sarojini;
  update public.stops set arrival_at = ((v_d + 1) + time '15:15') at time zone c_tz,
                          departure_at = ((v_d + 1) + time '16:00') at time zone c_tz where id = s_tea;
  update public.stops set arrival_at = ((v_d + 1) + time '17:00') at time zone c_tz,
                          departure_at = ((v_d + 1) + time '19:00') at time zone c_tz where id = s_checkout;
  update public.stops set arrival_at = ((v_d + 1) + time '19:30') at time zone c_tz,
                          departure_at = ((v_d + 1) + time '20:00') at time zone c_tz where id = s_cab;
  update public.stops set arrival_at = ((v_d + 2) + time '09:30') at time zone c_tz,
                          departure_at = ((v_d + 3) + time '08:00') at time zone c_tz,
                          notes = 'Neha joins here (flew in to Kullu).' where id = s_manali;
  update public.stops set arrival_at = ((v_d + 3) + time '09:00') at time zone c_tz,
                          departure_at = ((v_d + 3) + time '16:00') at time zone c_tz,
                          participant_mode = 'selected', participant_ids = array[m_me, m_riya, m_karan],
                          notes = 'Paragliding for three; Neha stayed back. Karan heads home after this.' where id = s_solang;
  update public.stops set arrival_at = ((v_d + 4) + time '10:00') at time zone c_tz,
                          departure_at = ((v_d + 4) + time '15:00') at time zone c_tz where id = s_sissu;
  update public.stops set status = 'skipped', est_cost_minor = 200000,
                          notes = 'Skipped: the pass was closed for snow clearance.' where id = s_rohtang;
  update public.stops set arrival_at = ((v_d + 5) + time '13:00') at time zone c_tz,
                          departure_at = ((v_d + 6) + time '11:00') at time zone c_tz,
                          est_cost_minor = 300000 where id = s_kasol;
  update public.stops set arrival_at = ((v_d + 6) + time '16:00') at time zone c_tz,
                          departure_at = ((v_d + 6) + time '17:30') at time zone c_tz where id = s_volvo;
  update public.stops set arrival_at = ((v_d + 7) + time '06:30') at time zone c_tz,
                          departure_time_tbd = true, departure_at = ((v_d + 7) + time '00:00') at time zone c_tz,
                          notes = 'Airport transfer time to be decided.' where id = s_isbt;
  update public.stops set arrival_at = ((v_d + 7) + time '13:30') at time zone c_tz where id = s_return;

  -- Legs: modes, times and estimates (Kasol -> Volvo stand is left unspecified on purpose).
  update public.legs set mode = 'train', notes = 'Rajdhani Express, overnight',
                         departure_at = (v_d + time '16:00') at time zone c_tz,
                         arrival_at = ((v_d + 1) + time '08:30') at time zone c_tz
  where trip_id = v_trip and from_stop_id = s_origin and deleted_at is null;
  update public.legs set mode = 'car' where trip_id = v_trip and from_stop_id = s_ndls and deleted_at is null;
  update public.legs set mode = 'metro' where trip_id = v_trip and from_stop_id = s_checkin and deleted_at is null;
  update public.legs set mode = 'walk' where trip_id = v_trip and from_stop_id = s_sarojini and deleted_at is null;
  update public.legs set mode = 'metro' where trip_id = v_trip and from_stop_id = s_tea and deleted_at is null;
  update public.legs set mode = 'walk' where trip_id = v_trip and from_stop_id = s_checkout and deleted_at is null;
  update public.legs set mode = 'car', notes = 'Overnight cab via Chandigarh',
                         departure_at = ((v_d + 1) + time '20:00') at time zone c_tz,
                         arrival_at = ((v_d + 2) + time '09:30') at time zone c_tz
  where trip_id = v_trip and from_stop_id = s_cab and deleted_at is null;
  update public.legs set mode = 'bike', notes = 'Rented scooters'
  where trip_id = v_trip and from_stop_id = s_manali and deleted_at is null;
  update public.legs set mode = 'car', notes = 'Through Atal Tunnel'
  where trip_id = v_trip and from_stop_id = s_solang and deleted_at is null;
  update public.legs set mode = 'car' where trip_id = v_trip and from_stop_id = s_sissu and deleted_at is null;
  update public.legs set mode = 'bus' where trip_id = v_trip and from_stop_id = s_rohtang and deleted_at is null;
  update public.legs set mode = 'bus', notes = 'Volvo sleeper, overnight', est_cost_minor = 450000,
                         departure_at = ((v_d + 6) + time '17:30') at time zone c_tz,
                         arrival_at = ((v_d + 7) + time '06:30') at time zone c_tz
  where trip_id = v_trip and from_stop_id = s_volvo and deleted_at is null;
  update public.legs set mode = 'flight', est_cost_minor = 1800000, departure_time_tbd = true,
                         departure_at = ((v_d + 7) + time '00:00') at time zone c_tz,
                         arrival_at = ((v_d + 7) + time '13:30') at time zone c_tz
  where trip_id = v_trip and from_stop_id = s_isbt and deleted_at is null;

  -- ---------------------------------------------------------- expenses --
  -- Advance tour package, booked a month before, exact split (Karan and Neha
  -- were on it for fewer nights).
  perform public.create_expense(v_trip, 'Manali tour package (hotels + local cab)', 4800000, 'stay',
    ((v_d - 30) + time '19:00') at time zone c_tz, m_me, 'exact',
    jsonb_build_array(jsonb_build_object('member_id', m_me, 'amount_minor', 1400000),
                      jsonb_build_object('member_id', m_riya, 'amount_minor', 1400000),
                      jsonb_build_object('member_id', m_karan, 'amount_minor', 900000),
                      jsonb_build_object('member_id', m_neha, 'amount_minor', 1100000)),
    'fixed_advance', null, null, null, 'Booked in advance; shares reflect nights stayed.');
  -- Train tickets: advance with a service date; Neha was not on the train.
  perform public.create_expense(v_trip, 'Rajdhani tickets Mumbai to Delhi', 1020000, 'transport',
    ((v_d - 12) + time '10:00') at time zone c_tz, m_riya, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_karan)),
    'fixed_advance', (v_d + time '16:00') at time zone c_tz, null,
    (select id from public.legs where trip_id = v_trip and from_stop_id = s_origin and deleted_at is null));
  perform public.create_expense(v_trip, 'Cab to Karol Bagh', 65000, 'transport',
    ((v_d + 1) + time '09:15') at time zone c_tz, m_karan, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_karan)),
    'regular', null, null,
    (select id from public.legs where trip_id = v_trip and from_stop_id = s_ndls and deleted_at is null));
  perform public.create_expense(v_trip, 'Day-use hotel room', 360000, 'stay',
    ((v_d + 1) + time '10:00') at time zone c_tz, m_me, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_karan)),
    'regular', null, s_checkin);
  perform public.create_expense(v_trip, 'Denim jacket', 125000, 'shopping',
    ((v_d + 1) + time '13:40') at time zone c_tz, m_riya, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_riya)),
    'regular', null, s_sarojini, null, 'Personal purchase: only Riya''s share.');
  perform public.create_expense(v_trip, 'Chai and samosas', 18000, 'food',
    ((v_d + 1) + time '15:30') at time zone c_tz, m_karan, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_karan)),
    'regular', null, s_tea);
  perform public.create_expense(v_trip, 'Overnight cab Delhi to Manali', 900000, 'transport',
    ((v_d + 1) + time '20:00') at time zone c_tz, m_me, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_karan)),
    'regular', null, null,
    (select id from public.legs where trip_id = v_trip and from_stop_id = s_cab and deleted_at is null));
  perform public.create_expense(v_trip, 'Welcome dinner at Old Manali', 240000, 'food',
    ((v_d + 2) + time '20:30') at time zone c_tz, m_neha, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_karan), jsonb_build_object('member_id', m_neha)),
    'regular', null, s_manali);
  perform public.create_expense(v_trip, 'Scooter rental', 180000, 'transport',
    ((v_d + 3) + time '08:00') at time zone c_tz, m_karan, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_karan), jsonb_build_object('member_id', m_neha)),
    'regular', null, null,
    (select id from public.legs where trip_id = v_trip and from_stop_id = s_manali and deleted_at is null));
  perform public.create_expense(v_trip, 'Paragliding (3 flights)', 600000, 'activities',
    ((v_d + 3) + time '11:00') at time zone c_tz, m_riya, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_karan)),
    'regular', null, s_solang);
  perform public.create_expense(v_trip, 'Lunch at Sissu', 132000, 'food',
    ((v_d + 4) + time '13:00') at time zone c_tz, m_neha, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_neha)),
    'regular', null, s_sissu);
  perform public.create_expense(v_trip, 'Riverside cafe, Kasol', 100000, 'food',
    ((v_d + 5) + time '14:00') at time zone c_tz, m_me, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_neha)),
    'regular', null, s_kasol);
  perform public.create_expense(v_trip, 'Hostel in Kasol (1 night)', 270000, 'stay',
    ((v_d + 5) + time '13:15') at time zone c_tz, m_riya, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', m_me), jsonb_build_object('member_id', m_riya),
                      jsonb_build_object('member_id', m_neha)),
    'regular', null, s_kasol);

  -- Ongoing since the train left on day 0.
  update public.trips set status = 'ongoing', started_at = (v_d + time '16:00') at time zone c_tz
  where id = v_trip;

  return v_trip;
end;
$$;
revoke all on function public.create_demo_trip() from public, anon;
grant execute on function public.create_demo_trip() to authenticated;
