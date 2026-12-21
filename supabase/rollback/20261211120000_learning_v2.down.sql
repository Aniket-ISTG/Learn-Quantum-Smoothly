-- Reverse of supabase/migrations/20261211120000_learning_v2.sql.
-- Kept outside migrations/ so the Supabase CLI never runs it. Run by a human, by hand.
-- DESTRUCTIVE: drops six tables and their data (settings, review state and events,
-- practice sets, study plans, qbraid usage). lesson_progress rows are not touched.
-- Restores the lesson_progress write policies and grants from the core migration.

begin;

-- Re-create what the migration removed, verbatim from 20261210120000_learning_core.sql.
grant insert, update on public.lesson_progress to authenticated;
create policy lesson_progress_insert on public.lesson_progress
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy lesson_progress_update on public.lesson_progress
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop function if exists public.bump_qbraid_usage(date, integer);
drop function if exists public.record_lesson_progress(uuid, text, text, integer);

-- Policies and triggers go with their tables.
drop table if exists public.qbraid_usage;
drop table if exists public.study_plans;
drop table if exists public.practice_sets;
drop table if exists public.review_events;
drop table if exists public.concept_review_state;
drop table if exists public.learner_settings;

drop function if exists private.reject_update();

commit;
