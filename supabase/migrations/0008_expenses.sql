-- =============================================================================
-- TripSplit — Phase 7: the expense engine, contextual expenses and estimates
-- Migration 0008 (forward-only). Apply after 0001–0007, then re-run
-- supabase/tests/verify_security.sql.
--
--   * expenses            ONE unified ledger. An expense hangs off a stop, a
--                         journey (leg) or nothing (general) — at most one.
--   * expense_allocations who consumed how much: one row per beneficiary,
--                         STORED, never recomputed from the member list.
--                         A deferred constraint trigger enforces
--                         Σ allocations = amount for every expense.
--   * create_expense / update_expense / delete_expense
--                         the only write path (SECURITY DEFINER, one
--                         transaction, membership / role / trip status /
--                         eligibility / version checked first).
--   * stops / legs .est_cost_minor
--                         ESTIMATES. Never joined to the money tables; no
--                         balance, total or settlement reads them.
--
-- Money is bigint minor units (paise, cents, yen), 1 … 10^12 per expense.
--
-- Eligibility (who may share an expense without an admin override):
--   regular                     participates_from <= occurred_at < participates_until
--   fixed_advance + service_at  the same test at service_at (the moment of use)
--   fixed_advance, no service   the window overlaps the trip's planned dates
-- Anyone else may be included only by an ACTIVE ADMIN with p_override = true;
-- the expense records who overrode and why. Members' windows are never changed.
-- Editing keeps beneficiaries that were already on the expense when its
-- reference moment did not change (so a later window edit can't lock an old
-- expense).
--
-- Permissions: any active member of an open trip records expenses (also on
-- behalf of another payer). Editing / deleting: the member who RECORDED it, or
-- an active admin. Completed trips reject every write.
-- Deleting a stop / journey never deletes its expenses: the rows keep their
-- (soft-deleted) stop_id / leg_id and a label snapshot, i.e. the historical
-- association is retained and the money stays in the ledger.
-- =============================================================================

-- ------------------------------------------------------------------- types ---
create type public.expense_category as enum ('stay', 'food', 'transport', 'activities', 'shopping', 'other');
create type public.split_method as enum ('equal', 'exact');
create type public.expense_classification as enum ('regular', 'fixed_advance');

-- --------------------------------------------------------------- estimates ---
alter table public.stops
  add column est_cost_minor bigint
  constraint stops_est_cost_range check (est_cost_minor is null or est_cost_minor between 0 and 1000000000000);
alter table public.legs
  add column est_cost_minor bigint
  constraint legs_est_cost_range check (est_cost_minor is null or est_cost_minor between 0 and 1000000000000);

comment on column public.stops.est_cost_minor is
  'ESTIMATE only (minor units). Never read by balances, totals or settlement.';
comment on column public.legs.est_cost_minor is
  'ESTIMATE only (minor units). Never read by balances, totals or settlement.';

-- ---------------------------------------------------------------- expenses ---
create table public.expenses (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips (id) on delete cascade,
  title           text not null check (char_length(btrim(title)) between 1 and 120),
  amount_minor    bigint not null check (amount_minor between 1 and 1000000000000),
  category        public.expense_category not null,
  occurred_at     timestamptz not null,
  -- fixed_advance only: when the prepaid thing is USED (hotel check-in …).
  service_at      timestamptz,
  classification  public.expense_classification not null default 'regular',
  split_method    public.split_method not null,
  -- trip_members ids, same trip (composite FKs below).
  paid_by         uuid not null,
  recorded_by     uuid not null,
  stop_id         uuid,
  leg_id          uuid,
  -- Name of the stop / "A → B" of the journey when last saved, so an expense
  -- whose stop was deleted still says where it came from.
  context_label   text,
  notes           text check (notes is null or char_length(notes) <= 1000),
  -- Set when an admin included someone outside the eligibility rule.
  override_by     uuid,
  override_reason text check (override_reason is null or char_length(override_reason) <= 300),
  deleted_at      timestamptz,
  version         bigint not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint expenses_trip_id_id_key unique (trip_id, id),
  constraint expenses_one_context check (stop_id is null or leg_id is null),
  constraint expenses_service_only_advance check (service_at is null or classification = 'fixed_advance'),
  constraint expenses_paid_by_fkey foreign key (trip_id, paid_by) references public.trip_members (trip_id, id),
  constraint expenses_recorded_by_fkey foreign key (trip_id, recorded_by) references public.trip_members (trip_id, id),
  constraint expenses_stop_fkey foreign key (trip_id, stop_id) references public.stops (trip_id, id),
  constraint expenses_leg_fkey foreign key (trip_id, leg_id) references public.legs (trip_id, id)
);

comment on column public.expenses.override_by is
  'trip_members.id of the admin who included an ineligible beneficiary (written only by the RPCs; no FK so the REST API sees exactly two expenses→trip_members relationships).';

create index expenses_trip_idx on public.expenses (trip_id, occurred_at);
create index expenses_stop_idx on public.expenses (stop_id) where stop_id is not null;
create index expenses_leg_idx on public.expenses (leg_id) where leg_id is not null;

create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();
create trigger expenses_bump_version
  before update on public.expenses
  for each row execute function public.bump_version();

-- ----------------------------------------------------- expense_allocations ---
create table public.expense_allocations (
  expense_id   uuid not null,
  member_id    uuid not null,
  trip_id      uuid not null,
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  created_at   timestamptz not null default now(),
  primary key (expense_id, member_id),
  constraint expense_allocations_expense_fkey foreign key (trip_id, expense_id)
    references public.expenses (trip_id, id) on delete cascade,
  constraint expense_allocations_member_fkey foreign key (trip_id, member_id)
    references public.trip_members (trip_id, id)
);

create index expense_allocations_trip_idx on public.expense_allocations (trip_id);
create index expense_allocations_member_idx on public.expense_allocations (trip_id, member_id);

-- Σ allocations = amount, at least one beneficiary — checked at COMMIT so an
-- RPC can replace the rows inside one transaction.
create function public.expense_assert_balanced(p_expense_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_amount bigint;
  v_sum    bigint;
  v_n      integer;
begin
  select amount_minor into v_amount from public.expenses where id = p_expense_id;
  if not found then
    return; -- the expense itself is gone (trip deleted): nothing to balance
  end if;
  select coalesce(sum(amount_minor), 0), count(*) into v_sum, v_n
  from public.expense_allocations where expense_id = p_expense_id;
  if v_n = 0 or v_sum <> v_amount then
    raise exception 'allocation_sum_mismatch' using errcode = '23514',
      detail = format('expense %s: amount %s, allocated %s', p_expense_id, v_amount, v_sum);
  end if;
end;
$$;

create function public.expenses_check_balanced()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.expense_assert_balanced(new.id);
  return null;
end;
$$;

create function public.expense_allocations_check_balanced()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.expense_assert_balanced(old.expense_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.expense_assert_balanced(new.expense_id);
  end if;
  return null;
end;
$$;

create constraint trigger expenses_balanced
  after insert or update on public.expenses
  deferrable initially deferred
  for each row execute function public.expenses_check_balanced();

create constraint trigger expense_allocations_balanced
  after insert or update or delete on public.expense_allocations
  deferrable initially deferred
  for each row execute function public.expense_allocations_check_balanced();

-- --------------------------------------------------------------- privileges ---
-- Members READ; every write goes through the RPCs below.
revoke all on public.expenses, public.expense_allocations from public, anon, authenticated;
grant select on public.expenses, public.expense_allocations to authenticated;
grant all on public.expenses, public.expense_allocations to service_role;

alter table public.expenses            enable row level security;
alter table public.expense_allocations enable row level security;

-- is_trip_member includes members whose access ended: their history stays visible to them.
create policy expenses_select on public.expenses
  for select to authenticated using (public.is_trip_member(trip_id));
create policy expense_allocations_select on public.expense_allocations
  for select to authenticated using (public.is_trip_member(trip_id));

-- ------------------------------------------------------------ eligibility ---
create function public.expense_member_allowed(
  p_from timestamptz,
  p_until timestamptz,
  p_classification public.expense_classification,
  p_occurred_at timestamptz,
  p_service_at timestamptz,
  p_trip_start timestamptz,
  p_trip_end timestamptz
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_classification = 'regular' then
      p_from <= p_occurred_at and (p_until is null or p_occurred_at < p_until)
    when p_service_at is not null then
      p_from <= p_service_at and (p_until is null or p_service_at < p_until)
    else
      p_from < p_trip_end and (p_until is null or p_until > p_trip_start)
  end;
$$;

-- --------------------------------------------------- shared write helpers ---
-- Validates the beneficiary list and returns the allocation rows to store:
-- [{member_id, amount_minor}] ordered by (joined_at, id).
--   equal: amounts are computed HERE (client amounts ignored):
--          base = amount / n, the first (amount mod n) in (joined_at, id) order get +1.
--   exact: every amount a positive integer, Σ = amount exactly — never adjusted.
create function public.expense_build_allocations(
  p_trip_id uuid,
  p_amount bigint,
  p_split public.split_method,
  p_allocations jsonb
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_n     integer;
  v_ids   uuid[];
  v_out   jsonb;
  v_sum   bigint;
  e       jsonb;
begin
  if p_allocations is null or jsonb_typeof(p_allocations) <> 'array' or jsonb_array_length(p_allocations) = 0 then
    raise exception 'no_beneficiaries' using errcode = '22023';
  end if;

  v_ids := '{}';
  for e in select value from jsonb_array_elements(p_allocations) loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'member_id') <> 'string'
       or (e ->> 'member_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'invalid_allocation' using errcode = '22023';
    end if;
    if (e ->> 'member_id')::uuid = any (v_ids) then
      raise exception 'duplicate_beneficiary' using errcode = '22023';
    end if;
    v_ids := v_ids || (e ->> 'member_id')::uuid;
    if p_split = 'exact' and (jsonb_typeof(e -> 'amount_minor') <> 'number'
        or (e ->> 'amount_minor') !~ '^[0-9]{1,13}$' or (e ->> 'amount_minor')::bigint < 1) then
      raise exception 'invalid_allocation' using errcode = '22023';
    end if;
  end loop;

  v_n := cardinality(v_ids);
  if (select count(*) from public.trip_members m where m.trip_id = p_trip_id and m.id = any (v_ids)) <> v_n then
    raise exception 'invalid_beneficiary' using errcode = '22023';
  end if;

  if p_split = 'equal' then
    if p_amount < v_n then
      raise exception 'amount_too_small' using errcode = '22023';
    end if;
    select jsonb_agg(jsonb_build_object(
             'member_id', x.id,
             'amount_minor', (p_amount / v_n) + case when x.rn <= (p_amount % v_n) then 1 else 0 end)
           order by x.rn)
      into v_out
    from (
      select m.id, row_number() over (order by m.joined_at, m.id) as rn
      from public.trip_members m
      where m.trip_id = p_trip_id and m.id = any (v_ids)
    ) x;
  else
    select coalesce(sum((a ->> 'amount_minor')::bigint), 0) into v_sum from jsonb_array_elements(p_allocations) a;
    if v_sum <> p_amount then
      raise exception 'allocation_sum_mismatch' using errcode = '22023',
        detail = format('difference %s', p_amount - v_sum);
    end if;
    select jsonb_agg(jsonb_build_object('member_id', m.id, 'amount_minor', (a ->> 'amount_minor')::bigint)
           order by m.joined_at, m.id)
      into v_out
    from jsonb_array_elements(p_allocations) a
    join public.trip_members m on m.trip_id = p_trip_id and m.id = (a ->> 'member_id')::uuid;
  end if;
  return v_out;
end;
$$;

-- Beneficiaries the eligibility rule does NOT allow (see header).
create function public.expense_ineligible(
  p_trip_id uuid,
  p_member_ids uuid[],
  p_classification public.expense_classification,
  p_occurred_at timestamptz,
  p_service_at timestamptz
)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(m.id order by m.joined_at, m.id), '{}')
  from public.trip_members m
  join public.trips t on t.id = m.trip_id
  where m.trip_id = p_trip_id
    and m.id = any (p_member_ids)
    and not public.expense_member_allowed(
      m.participates_from, m.participates_until, p_classification, p_occurred_at, p_service_at,
      (t.start_date::timestamp at time zone t.timezone),
      ((t.end_date + 1)::timestamp at time zone t.timezone));
$$;

-- Label snapshot for a LIVE stop / leg of the trip; raises if it is not one.
create function public.expense_context_label(p_trip_id uuid, p_stop_id uuid, p_leg_id uuid)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_label text;
begin
  if p_stop_id is not null and p_leg_id is not null then
    raise exception 'invalid_context' using errcode = '22023';
  end if;
  if p_stop_id is not null then
    select s.name into v_label from public.stops s
    where s.id = p_stop_id and s.trip_id = p_trip_id and s.deleted_at is null;
    if not found then
      raise exception 'context_not_found' using errcode = 'P0001';
    end if;
  elsif p_leg_id is not null then
    select f.name || ' → ' || t.name into v_label
    from public.legs l
    join public.stops f on f.id = l.from_stop_id
    join public.stops t on t.id = l.to_stop_id
    where l.id = p_leg_id and l.trip_id = p_trip_id and l.deleted_at is null;
    if not found then
      raise exception 'context_not_found' using errcode = 'P0001';
    end if;
  end if;
  return v_label;
end;
$$;

-- Common field checks for create / update.
create function public.expense_check_fields(
  p_trip_id uuid,
  p_title text,
  p_amount bigint,
  p_occurred_at timestamptz,
  p_classification public.expense_classification,
  p_service_at timestamptz,
  p_paid_by uuid
)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_title is null or char_length(btrim(p_title)) not between 1 and 120 then
    raise exception 'invalid_title' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000000000 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_occurred_at is null then
    raise exception 'invalid_occurred_at' using errcode = '22023';
  end if;
  if p_service_at is not null and p_classification <> 'fixed_advance' then
    raise exception 'service_date_only_for_advance' using errcode = '22023';
  end if;
  if p_paid_by is null or not exists (
       select 1 from public.trip_members m where m.trip_id = p_trip_id and m.id = p_paid_by) then
    raise exception 'invalid_payer' using errcode = '22023';
  end if;
end;
$$;

-- -------------------------------------------------------------- create ------
create function public.create_expense(
  p_trip_id uuid,
  p_title text,
  p_amount_minor bigint,
  p_category public.expense_category,
  p_occurred_at timestamptz,
  p_paid_by uuid,
  p_split_method public.split_method,
  p_allocations jsonb,
  p_classification public.expense_classification default 'regular',
  p_service_at timestamptz default null,
  p_stop_id uuid default null,
  p_leg_id uuid default null,
  p_notes text default null,
  p_override boolean default false,
  p_override_reason text default null,
  -- Client-generated id: a retried / double-submitted request returns the
  -- expense it already created instead of recording it twice.
  p_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me        uuid;
  v_admin     boolean;
  v_allocs    jsonb;
  v_ids       uuid[];
  v_bad       uuid[];
  v_label     text;
  v_id        uuid := coalesce(p_id, gen_random_uuid());
  v_existing  public.expenses%rowtype;
begin
  perform public.assert_route_editor(p_trip_id);
  select id into v_me from public.trip_members where trip_id = p_trip_id and user_id = auth.uid();
  v_admin := public.is_trip_admin(p_trip_id);

  if p_id is not null then
    select * into v_existing from public.expenses where id = p_id;
    if found then
      if v_existing.trip_id = p_trip_id and v_existing.recorded_by = v_me then
        return jsonb_build_object('id', v_existing.id, 'version', v_existing.version, 'duplicate', true);
      end if;
      raise exception 'expense_exists' using errcode = '23505';
    end if;
  end if;

  perform public.expense_check_fields(p_trip_id, p_title, p_amount_minor, p_occurred_at,
                                      p_classification, p_service_at, p_paid_by);
  if p_category is null or p_split_method is null or p_classification is null then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;
  v_label := public.expense_context_label(p_trip_id, p_stop_id, p_leg_id);
  v_allocs := public.expense_build_allocations(p_trip_id, p_amount_minor, p_split_method, p_allocations);
  select array_agg((a ->> 'member_id')::uuid) into v_ids from jsonb_array_elements(v_allocs) a;

  v_bad := public.expense_ineligible(p_trip_id, v_ids, p_classification, p_occurred_at, p_service_at);
  if cardinality(v_bad) > 0 then
    if not v_admin then
      raise exception 'beneficiary_not_eligible' using errcode = '42501';
    end if;
    if not coalesce(p_override, false) then
      raise exception 'override_required' using errcode = 'P0001';
    end if;
  end if;

  insert into public.expenses (
    id, trip_id, title, amount_minor, category, occurred_at, service_at, classification, split_method,
    paid_by, recorded_by, stop_id, leg_id, context_label, notes, override_by, override_reason)
  values (
    v_id, p_trip_id, btrim(p_title), p_amount_minor, p_category, p_occurred_at, p_service_at, p_classification,
    p_split_method, p_paid_by, v_me, p_stop_id, p_leg_id, v_label, nullif(btrim(p_notes), ''),
    case when cardinality(v_bad) > 0 then v_me end,
    case when cardinality(v_bad) > 0 then nullif(btrim(p_override_reason), '') end);

  insert into public.expense_allocations (expense_id, member_id, trip_id, amount_minor)
  select v_id, (a ->> 'member_id')::uuid, p_trip_id, (a ->> 'amount_minor')::bigint
  from jsonb_array_elements(v_allocs) a;

  return jsonb_build_object('id', v_id, 'version', 1, 'duplicate', false);
end;
$$;

-- -------------------------------------------------------------- update ------
-- Replaces the WHOLE expense (all fields + allocation rows) atomically, only
-- if nobody saved it since the caller loaded it (p_expected_version).
create function public.update_expense(
  p_expense_id uuid,
  p_expected_version bigint,
  p_title text,
  p_amount_minor bigint,
  p_category public.expense_category,
  p_occurred_at timestamptz,
  p_paid_by uuid,
  p_split_method public.split_method,
  p_allocations jsonb,
  p_classification public.expense_classification default 'regular',
  p_service_at timestamptz default null,
  p_stop_id uuid default null,
  p_leg_id uuid default null,
  p_notes text default null,
  p_override boolean default false,
  p_override_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  x         public.expenses%rowtype;
  v_me      uuid;
  v_admin   boolean;
  v_allocs  jsonb;
  v_ids     uuid[];
  v_old_ids uuid[];
  v_bad     uuid[];
  v_new_bad uuid[];
  v_label   text;
  v_same_moment boolean;
begin
  select * into x from public.expenses where id = p_expense_id;
  if not found or x.deleted_at is not null or not public.is_trip_member(x.trip_id) then
    raise exception 'expense_not_found' using errcode = 'P0001';
  end if;
  perform public.assert_route_editor(x.trip_id);
  select id into v_me from public.trip_members where trip_id = x.trip_id and user_id = auth.uid();
  v_admin := public.is_trip_admin(x.trip_id);
  if x.recorded_by <> v_me and not v_admin then
    raise exception 'not_expense_owner' using errcode = '42501';
  end if;

  select * into x from public.expenses where id = p_expense_id for update;
  if x.deleted_at is not null then
    raise exception 'expense_not_found' using errcode = 'P0001';
  end if;
  if x.version <> p_expected_version then
    raise exception 'expense_conflict' using errcode = 'P0001';
  end if;

  perform public.expense_check_fields(x.trip_id, p_title, p_amount_minor, p_occurred_at,
                                      p_classification, p_service_at, p_paid_by);
  if p_category is null or p_split_method is null or p_classification is null then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;

  -- An unchanged context may point at a since-deleted stop / journey (kept as
  -- history); a NEW context must be live.
  if p_stop_id is not distinct from x.stop_id and p_leg_id is not distinct from x.leg_id then
    begin
      v_label := public.expense_context_label(x.trip_id, p_stop_id, p_leg_id);
    exception when others then
      v_label := x.context_label;
    end;
  else
    v_label := public.expense_context_label(x.trip_id, p_stop_id, p_leg_id);
  end if;

  v_allocs := public.expense_build_allocations(x.trip_id, p_amount_minor, p_split_method, p_allocations);
  select array_agg((a ->> 'member_id')::uuid) into v_ids from jsonb_array_elements(v_allocs) a;
  select coalesce(array_agg(member_id), '{}') into v_old_ids from public.expense_allocations where expense_id = x.id;

  v_bad := public.expense_ineligible(x.trip_id, v_ids, p_classification, p_occurred_at, p_service_at);
  v_same_moment := p_classification = x.classification
                   and p_occurred_at = x.occurred_at
                   and p_service_at is not distinct from x.service_at;
  -- Grandfathered: already a beneficiary and the reference moment is unchanged.
  select coalesce(array_agg(b), '{}') into v_new_bad
  from unnest(v_bad) b
  where not (v_same_moment and b = any (v_old_ids));

  if cardinality(v_new_bad) > 0 then
    if not v_admin then
      raise exception 'beneficiary_not_eligible' using errcode = '42501';
    end if;
    if not coalesce(p_override, false) then
      raise exception 'override_required' using errcode = 'P0001';
    end if;
  end if;

  update public.expenses set
    title           = btrim(p_title),
    amount_minor    = p_amount_minor,
    category        = p_category,
    occurred_at     = p_occurred_at,
    service_at      = p_service_at,
    classification  = p_classification,
    split_method    = p_split_method,
    paid_by         = p_paid_by,
    stop_id         = p_stop_id,
    leg_id          = p_leg_id,
    context_label   = v_label,
    notes           = nullif(btrim(p_notes), ''),
    override_by     = case when cardinality(v_new_bad) > 0 then v_me
                           when cardinality(v_bad) > 0 then x.override_by end,
    override_reason = case when cardinality(v_new_bad) > 0 then nullif(btrim(p_override_reason), '')
                           when cardinality(v_bad) > 0 then x.override_reason end
  where id = x.id;

  delete from public.expense_allocations where expense_id = x.id;
  insert into public.expense_allocations (expense_id, member_id, trip_id, amount_minor)
  select x.id, (a ->> 'member_id')::uuid, x.trip_id, (a ->> 'amount_minor')::bigint
  from jsonb_array_elements(v_allocs) a;

  return jsonb_build_object('id', x.id, 'version', x.version + 1);
end;
$$;

-- -------------------------------------------------------------- delete ------
-- Soft delete: the row and its allocations stay for history; every total and
-- balance ignores deleted expenses.
create function public.delete_expense(p_expense_id uuid, p_expected_version bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  x       public.expenses%rowtype;
  v_me    uuid;
begin
  select * into x from public.expenses where id = p_expense_id;
  if not found or x.deleted_at is not null or not public.is_trip_member(x.trip_id) then
    raise exception 'expense_not_found' using errcode = 'P0001';
  end if;
  perform public.assert_route_editor(x.trip_id);
  select id into v_me from public.trip_members where trip_id = x.trip_id and user_id = auth.uid();
  if x.recorded_by <> v_me and not public.is_trip_admin(x.trip_id) then
    raise exception 'not_expense_owner' using errcode = '42501';
  end if;
  select * into x from public.expenses where id = p_expense_id for update;
  if x.deleted_at is not null then
    raise exception 'expense_not_found' using errcode = 'P0001';
  end if;
  if x.version <> p_expected_version then
    raise exception 'expense_conflict' using errcode = 'P0001';
  end if;
  update public.expenses set deleted_at = now() where id = x.id;
end;
$$;

-- ---------------------------------------- estimates in field-level edits ----
-- Same functions as 0006 with est_cost_minor added to the editable fields.
-- Any active member may set an estimate (it is planning data, not money).
create or replace function public.update_stop_fields(p_stop_id uuid, p_changes jsonb, p_expected jsonb)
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
          'arrival_time_tbd', 'departure_time_tbd', 'schedule_tentative', 'status', 'est_cost_minor'],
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
    status             = case when c ? 'status' then (c ->> 'status')::public.stop_status else status end,
    est_cost_minor     = case when c ? 'est_cost_minor' then (c ->> 'est_cost_minor')::bigint else est_cost_minor end
  where id = p_stop_id;

  return jsonb_build_object('status', 'saved');
end;
$$;

create or replace function public.update_leg_fields(p_leg_id uuid, p_changes jsonb, p_expected jsonb)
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
    array['mode', 'notes', 'departure_at', 'arrival_at', 'departure_time_tbd', 'arrival_time_tbd', 'est_cost_minor'],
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
    arrival_time_tbd   = case when c ? 'arrival_time_tbd' then (c ->> 'arrival_time_tbd')::boolean else arrival_time_tbd end,
    est_cost_minor     = case when c ? 'est_cost_minor' then (c ->> 'est_cost_minor')::bigint else est_cost_minor end
  where id = p_leg_id;

  return jsonb_build_object('status', 'saved');
end;
$$;

-- ------------------------------------------------------- function grants ----
revoke all on function public.expense_assert_balanced(uuid)                 from public, anon, authenticated;
revoke all on function public.expenses_check_balanced()                     from public, anon, authenticated;
revoke all on function public.expense_allocations_check_balanced()          from public, anon, authenticated;
revoke all on function public.expense_member_allowed(timestamptz, timestamptz, public.expense_classification,
  timestamptz, timestamptz, timestamptz, timestamptz)                       from public, anon, authenticated;
revoke all on function public.expense_build_allocations(uuid, bigint, public.split_method, jsonb)
                                                                            from public, anon, authenticated;
revoke all on function public.expense_ineligible(uuid, uuid[], public.expense_classification, timestamptz, timestamptz)
                                                                            from public, anon, authenticated;
revoke all on function public.expense_context_label(uuid, uuid, uuid)       from public, anon, authenticated;
revoke all on function public.expense_check_fields(uuid, text, bigint, timestamptz, public.expense_classification,
  timestamptz, uuid)                                                        from public, anon, authenticated;

revoke all on function public.create_expense(uuid, text, bigint, public.expense_category, timestamptz, uuid,
  public.split_method, jsonb, public.expense_classification, timestamptz, uuid, uuid, text, boolean, text, uuid)
  from public, anon, authenticated;
revoke all on function public.update_expense(uuid, bigint, text, bigint, public.expense_category, timestamptz, uuid,
  public.split_method, jsonb, public.expense_classification, timestamptz, uuid, uuid, text, boolean, text)
  from public, anon, authenticated;
revoke all on function public.delete_expense(uuid, bigint) from public, anon, authenticated;

grant execute on function public.create_expense(uuid, text, bigint, public.expense_category, timestamptz, uuid,
  public.split_method, jsonb, public.expense_classification, timestamptz, uuid, uuid, text, boolean, text, uuid)
  to authenticated;
grant execute on function public.update_expense(uuid, bigint, text, bigint, public.expense_category, timestamptz, uuid,
  public.split_method, jsonb, public.expense_classification, timestamptz, uuid, uuid, text, boolean, text)
  to authenticated;
grant execute on function public.delete_expense(uuid, bigint) to authenticated;
-- update_stop_fields / update_leg_fields keep their 0006 grants (same signature).

-- ---------------------------------------------------------------- realtime --
-- Only expenses is published: every allocation change happens in the same
-- transaction as a version bump of its expense, and clients refetch the
-- expense + allocation rows together on any event (one coherent snapshot).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.expenses;
  end if;
end;
$$;
