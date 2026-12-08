-- demo_companions.sql — run ONCE in the Supabase SQL Editor (hosted project),
-- after migration 0011. Creates the three dormant companion accounts used by
-- create_demo_trip(): Riya, Karan and Neha.
--
-- They have NO password (encrypted_password is empty) and an unroutable
-- .invalid address, so nobody can sign in as them or reset their password.
-- The handle_new_user trigger creates their profiles. Safe to re-run.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
       c.email, '', '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('display_name', c.name), now(), now(), '', '', '', ''
from (values ('demo-riya@tripsplit.invalid',  'Riya (demo)'),
             ('demo-karan@tripsplit.invalid', 'Karan (demo)'),
             ('demo-neha@tripsplit.invalid',  'Neha (demo)')) as c(email, name)
where not exists (select 1 from auth.users u where u.email = c.email);

-- Check: three rows, each with a profile.
select u.email, p.display_name
from auth.users u join public.profiles p on p.id = u.id
where u.email like 'demo-%@tripsplit.invalid'
order by u.email;
