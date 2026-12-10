-- Minimal stand-in for the parts of Supabase that the migration depends on.
-- Loaded only by supabase/tests/run.sh into a throwaway plain-Postgres container.
-- It is NOT a migration and must never be applied to a real project.

-- Roles Supabase creates. service_role bypasses RLS; the other two do not.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

-- auth schema: only what the migration and the policies touch.
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Same contract as Supabase: uuid from the JWT sub claim, NULL for anon.
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- No grants on auth.users, as on Supabase: API roles cannot read it.

-- Supabase-like default grants: new objects in public are open to the API roles,
-- which is exactly why the migration has to revoke.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- A user that exists before the migration runs, to exercise the profile backfill.
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000000f0', 'legacy@example.com', '{"name": "Legacy Learner"}');
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-0000000000f1', 'legacy.two@example.com');
