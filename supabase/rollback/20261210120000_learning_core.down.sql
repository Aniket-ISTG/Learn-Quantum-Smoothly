-- Reverse of supabase/migrations/20261210120000_learning_core.sql.
-- Kept outside migrations/ so the Supabase CLI never runs it. Run by a human, by hand.
-- DESTRUCTIVE: drops all six tables and their data. auth.users is not touched.

begin;

drop trigger if exists on_auth_user_created on auth.users;

-- Dependency order: children first. Policies and the updated_at trigger go with their tables.
drop table if exists public.class_members;
drop table if exists public.classes;
drop table if exists public.challenge_submissions;
drop table if exists public.quiz_attempts;
drop table if exists public.lesson_progress;
drop table if exists public.profiles;

drop function if exists private.teaches(uuid);
drop function if exists private.is_member(uuid);
drop function if exists private.owns_class(uuid);
drop function if exists private.is_instructor();
drop function if exists private.handle_new_user();
drop function if exists private.touch_updated_at();

-- No CASCADE on purpose: fails loudly if something else lives in the schema.
drop schema if exists private;

commit;
