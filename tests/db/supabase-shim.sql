-- Minimal emulation of the parts of Supabase that our migrations depend on,
-- so migrations + RLS can be exercised in an in-process Postgres (PGlite).
-- This is a TEST HARNESS ONLY. It is not part of the product schema.

create role anon          nologin;
create role authenticated nologin;
create role service_role  nologin bypassrls;

create schema auth;

create table auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);

-- Same contract as Supabase's auth.uid(): reads the JWT subject from the
-- per-request settings that PostgREST sets.
create function auth.uid() returns uuid
language sql stable
as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    ), ''
  )::uuid
$$;

grant usage on schema auth   to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Worst case on purpose: emulate a Supabase project WITH "grant API access to
-- new tables automatically" enabled. Our migration must still lock everything
-- down through explicit REVOKEs, not rely on this being off.
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
