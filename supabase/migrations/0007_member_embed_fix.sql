-- =============================================================================
-- 0007 · Hotfix: keep trip_members -> profiles unambiguous for the REST API
-- =============================================================================
-- 0006 added trip_members.participation_set_by with a foreign key to profiles.
-- That gave PostgREST TWO relationships between trip_members and profiles, so
-- the client's `profiles(display_name)` embed failed with PGRST201 ("more than
-- one relationship was found") and no trip could be opened.
--
-- participation_set_by is an audit field written only by set_participation()
-- (SECURITY DEFINER) as auth.uid(), and profiles are never deleted, so the
-- foreign key adds nothing we rely on. Dropping it restores a single
-- relationship (trip_members.user_id -> profiles.id). The client also names the
-- relationship explicitly now (profiles!user_id), so this cannot recur silently.
-- Idempotent.

alter table public.trip_members
  drop constraint if exists trip_members_participation_set_by_fkey;

comment on column public.trip_members.participation_set_by is
  'Profile id of the admin who last set this member''s travel dates (null = default). '
  'Audit only; deliberately no foreign key so trip_members has exactly one relationship to profiles (see 0007).';
