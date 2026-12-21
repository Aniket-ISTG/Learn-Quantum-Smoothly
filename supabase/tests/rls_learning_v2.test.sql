-- RLS, function and rollback tests for supabase/migrations/20261211120000_learning_v2.sql.
-- Run by supabase/tests/run.sh with ON_ERROR_STOP=1, as superuser, after the core migration,
-- the core tests and this migration.
--   (no variable)  phase main : identity-switching tests against the migrated schema
--   -v phase=after phase after: asserts the rollback restored the core state exactly
-- Identity is switched per transaction with `set local role` and
-- `set local request.jwt.claim.sub`. Every failed assertion raises an exception.

\set QUIET on
\if :{?phase}
\else
\set phase main
\endif
select :'phase' = 'after' as is_after \gset

-- Keep result sets out of the log; \echo still prints.
\o /dev/null

-- ---------------------------------------------------------------------------
-- Helpers (schema t), same as rls.test.sql. Plain functions run as the invoking
-- role, so they do not widen what a test identity can do.
-- ---------------------------------------------------------------------------
create schema if not exists t;
grant usage on schema t to public;

create or replace function t.alice() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000a1'::uuid $$;
create or replace function t.bob()   returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000a2'::uuid $$;
create or replace function t.carol() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000a3'::uuid $$;
create or replace function t.t1()    returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000b1'::uuid $$;
create or replace function t.t2()    returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000b2'::uuid $$;
create or replace function t.c1()    returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000c1'::uuid $$;
create or replace function t.c2()    returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000c2'::uuid $$;

create or replace function t.eq(actual bigint, expected bigint, msg text) returns void
language plpgsql as $fn$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', msg, expected, actual;
  end if;
end $fn$;

create or replace function t.same(actual text, expected text, msg text) returns void
language plpgsql as $fn$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', msg, expected, actual;
  end if;
end $fn$;

create or replace function t.ok(cond boolean, msg text) returns void
language plpgsql as $fn$
begin
  if cond is not true then
    raise exception 'FAIL: %', msg;
  end if;
end $fn$;

-- Rows a select returns for the current role.
create or replace function t.count(q text) returns bigint
language plpgsql as $fn$
declare n bigint;
begin
  execute 'select count(*) from (' || q || ') s' into n;
  return n;
end $fn$;

-- Rows a DML statement touched for the current role.
create or replace function t.rows(q text) returns bigint
language plpgsql as $fn$
declare n bigint;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
end $fn$;

-- The statement must fail with exactly this SQLSTATE.
create or replace function t.raises(q text, state text, msg text) returns void
language plpgsql as $fn$
begin
  begin
    execute q;
  exception when others then
    if sqlstate = state then
      return;
    end if;
    raise exception 'FAIL: % (expected sqlstate %, got % %)', msg, state, sqlstate, sqlerrm;
  end;
  raise exception 'FAIL: % (expected sqlstate %, statement succeeded)', msg, state;
end $fn$;

-- The select must read nothing: either permission denied (42501) or zero rows.
create or replace function t.hidden(q text, msg text) returns void
language plpgsql as $fn$
declare n bigint;
begin
  begin
    execute 'select count(*) from (' || q || ') s' into n;
  exception when insufficient_privilege then
    return;
  end;
  if n <> 0 then
    raise exception 'FAIL: % (read % rows)', msg, n;
  end if;
end $fn$;

\if :is_after
-- ===========================================================================
-- PHASE AFTER: the v2 rollback has run; the core migration is still applied
-- ===========================================================================
\echo after rollback: nothing of learning_v2 remains, lesson_progress writes are back

select t.eq((select count(*) from pg_tables where schemaname = 'public'
             and tablename in ('learner_settings', 'concept_review_state', 'review_events',
                               'practice_sets', 'study_plans', 'qbraid_usage')),
            0, 'none of the six v2 tables exists');
select t.eq((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')),
            6, 'only the six core relations remain in public (no leftover sequence or index table)');
select t.eq((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public'), 0, 'no function left in public');
select t.eq((select count(*) from pg_proc where proname in ('record_lesson_progress', 'bump_qbraid_usage', 'reject_update')),
            0, 'v2 functions are gone from every schema');
select t.eq((select count(*) from pg_trigger where tgname in ('learner_settings_touch_updated_at', 'review_events_no_update')),
            0, 'v2 triggers are gone');
select t.eq((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'private'), 6, 'private schema holds the six core functions only');

-- The core state is back: the two write policies and the grants, as in the core migration.
select t.eq((select count(*) from pg_policies where tablename = 'lesson_progress'), 3, 'lesson_progress has select, insert and update policies again');
select t.same((select cmd from pg_policies where tablename = 'lesson_progress' and policyname = 'lesson_progress_insert'), 'INSERT', 'lesson_progress_insert is an insert policy');
select t.same((select cmd from pg_policies where tablename = 'lesson_progress' and policyname = 'lesson_progress_update'), 'UPDATE', 'lesson_progress_update is an update policy');
select t.ok(has_table_privilege('authenticated', 'public.lesson_progress', 'insert'), 'authenticated can insert lesson_progress again');
select t.ok(has_table_privilege('authenticated', 'public.lesson_progress', 'update'), 'authenticated can update lesson_progress again');
select t.ok(not has_table_privilege('authenticated', 'public.lesson_progress', 'delete'), 'authenticated still cannot delete lesson_progress');
select t.ok(not has_table_privilege('anon', 'public.lesson_progress', 'insert'), 'anon still cannot insert lesson_progress');

-- And it works end to end: a learner writes her own row and nobody else's.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice
select t.eq(t.rows($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'qubits/after-rollback', 'qubits', 'started')$q$), 1,
            'alice inserts her own lesson_progress again');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.bob(), 'qubits/after-rollback', 'qubits', 'started')$q$, '42501',
                'alice still cannot insert for bob');
select t.eq(t.rows($q$update public.lesson_progress set time_spent_s = 7 where lesson_id = 'qubits/after-rollback'$q$), 1, 'alice updates her own lesson_progress again');
select t.eq(t.rows($q$update public.lesson_progress set time_spent_s = 7 where user_id = t.bob()$q$), 0, 'alice still cannot update bob');
rollback;

\o
\echo after-rollback checks passed

\else
-- ===========================================================================
-- PHASE MAIN
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 0. Schema shape: RLS on, grants as designed
-- ---------------------------------------------------------------------------
select t.eq((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity), 12, 'RLS enabled on all twelve tables');

select t.ok(not has_table_privilege('anon', x, 'select') and not has_table_privilege('anon', x, 'insert')
        and not has_table_privilege('anon', x, 'update') and not has_table_privilege('anon', x, 'delete'),
        'anon has no privilege on ' || x)
from unnest(array['public.learner_settings', 'public.concept_review_state', 'public.review_events',
                  'public.practice_sets', 'public.study_plans', 'public.qbraid_usage']) as x;

select t.ok(has_table_privilege('authenticated', x, 'select'), 'authenticated can select ' || x)
from unnest(array['public.learner_settings', 'public.concept_review_state', 'public.review_events',
                  'public.practice_sets', 'public.study_plans']) as x;
select t.ok(not has_table_privilege('authenticated', x, 'insert') and not has_table_privilege('authenticated', x, 'update')
        and not has_table_privilege('authenticated', x, 'delete'), 'authenticated cannot write ' || x)
from unnest(array['public.learner_settings', 'public.concept_review_state', 'public.review_events',
                  'public.practice_sets', 'public.study_plans', 'public.qbraid_usage']) as x;
select t.ok(not has_table_privilege('authenticated', 'public.qbraid_usage', 'select'), 'authenticated cannot read qbraid_usage');
select t.eq((select count(*) from pg_policies where tablename = 'qbraid_usage'), 0, 'qbraid_usage has no policy');

-- b03-A3: lesson_progress is read-only for learners
select t.ok(has_table_privilege('authenticated', 'public.lesson_progress', 'select'), 'authenticated can still read lesson_progress');
select t.ok(not has_table_privilege('authenticated', 'public.lesson_progress', 'insert'), 'authenticated cannot insert lesson_progress');
select t.ok(not has_table_privilege('authenticated', 'public.lesson_progress', 'update'), 'authenticated cannot update lesson_progress');
select t.eq((select count(*) from pg_policies where tablename = 'lesson_progress'), 1, 'lesson_progress keeps one policy');
select t.same((select policyname from pg_policies where tablename = 'lesson_progress'), 'lesson_progress_select', 'the policy left is the select policy');

-- functions: service_role only
select t.ok(has_function_privilege('service_role', f, 'execute'), 'service_role may execute ' || f)
from unnest(array['public.record_lesson_progress(uuid, text, text, integer)', 'public.bump_qbraid_usage(date, integer)']) as f;
select t.ok(not has_function_privilege(r, f, 'execute'), r || ' may not execute ' || f)
from unnest(array['anon', 'authenticated']) as r,
     unnest(array['public.record_lesson_progress(uuid, text, text, integer)', 'public.bump_qbraid_usage(date, integer)']) as f;
select t.ok(not has_function_privilege('public', f, 'execute'), 'PUBLIC may not execute ' || f)
from unnest(array['public.record_lesson_progress(uuid, text, text, integer)', 'public.bump_qbraid_usage(date, integer)']) as f;
select t.ok(not p.prosecdef, p.proname || ' is security invoker')
from pg_proc p where p.proname in ('record_lesson_progress', 'bump_qbraid_usage');
select t.ok(p.proconfig @> array['search_path=""'], p.proname || ' pins search_path to empty')
from pg_proc p where p.proname in ('record_lesson_progress', 'bump_qbraid_usage');
select t.ok(not has_function_privilege(r, 'private.reject_update()', 'execute'), 'reject_update not executable by ' || r)
from unnest(array['anon', 'authenticated', 'service_role']) as r;

-- ---------------------------------------------------------------------------
-- 1. Fixtures. The core tests have usually seeded these ids already; every insert is
--    idempotent so this file also runs on its own after the core migration.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  (t.alice(), 'alice@example.com', '{"name": "Alice A"}'),
  (t.bob(),   'bob@example.com',   '{}'),
  (t.carol(), 'carol@example.com', '{"name": "   "}'),
  (t.t1(),    'teacher1@example.com', '{"name": "Teacher One"}'),
  (t.t2(),    'teacher2@example.com', '{}')
on conflict (id) do nothing;
update public.profiles set role = 'instructor' where id in (t.t1(), t.t2());
insert into public.classes (id, name, instructor_id, join_code) values
  (t.c1(), 'Class One', t.t1(), 'ABCDEFGH'),
  (t.c2(), 'Class Two', t.t2(), 'JKLMNPQR')
on conflict (id) do nothing;
insert into public.class_members (class_id, user_id) values (t.c1(), t.alice()), (t.c2(), t.bob())
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 2. Seed through service_role (also proves service_role writes succeed)
-- ---------------------------------------------------------------------------
begin;
set local role service_role;

select t.eq(t.rows($q$insert into public.quiz_attempts (id, user_id, quiz_id, module_id, score, correct, total, answers, results, grader_version)
  values ('00000000-0000-0000-0000-00000000e0e1', t.alice(), 'qubits', 'qubits', 0.5, 1, 2, '{}', '[]', 'v1')$q$), 1, 'service_role inserts a quiz attempt');

select t.eq(t.rows($q$insert into public.learner_settings (user_id, goal, daily_goal, timezone, ket_quiet) values
  (t.alice(), 'Understand Grover', 3, 'Asia/Kolkata', true),
  (t.bob(), null, default, default, default)$q$), 2, 'service_role inserts learner_settings');

select t.eq(t.rows($q$insert into public.concept_review_state (user_id, concept_id, box, due_at, last_correct, last_reviewed_at, consecutive_correct, lapses) values
  (t.alice(), 'qubit-state', 1, now() + interval '1 day', false, now(), 0, 1),
  (t.alice(), 'hadamard', 2, now() + interval '3 days', true, now(), 1, 1),
  (t.bob(),   'qubit-state', 1, now() + interval '1 day', false, now(), 0, 1),
  (t.carol(), 'born-rule', 1, now() + interval '1 day', false, now(), 0, 1)$q$), 4, 'service_role inserts concept_review_state');

select t.eq(t.rows($q$insert into public.review_events (user_id, concept_id, question_key, source, source_id, correct, box_before, box_after, due_at_before) values
  (t.alice(), 'qubit-state', 'qubits/q1', 'quiz', '00000000-0000-0000-0000-00000000e0e1', false, 0, 1, null),
  (t.alice(), 'hadamard', 'superposition/q2', 'review', null, true, 1, 2, now()),
  (t.bob(),   'qubit-state', 'qubits/q1', 'quiz', null, false, 0, 1, null),
  (t.carol(), 'born-rule', 'measurement/q1', 'practice', null, false, 0, 1, null)$q$), 4, 'service_role inserts review_events');

select t.eq(t.rows($q$insert into public.practice_sets (user_id, source, from_attempt_id, concept_ids, items) values
  (t.alice(), 'mistakes', '00000000-0000-0000-0000-00000000e0e1', array['qubit-state'], '["qubits/q1", "qubits/q4"]'),
  (t.bob(),   'review', null, array['qubit-state'], '["qubits/q2"]')$q$), 2, 'service_role inserts practice_sets');

select t.eq(t.rows($q$insert into public.study_plans (user_id, week_start, goal, plan, source, model) values
  (t.alice(), '2026-12-07', 'Understand Grover', '{"items": []}', 'ai', 'some-model'),
  (t.bob(),   '2026-12-07', null, '{"items": []}', 'rules', null)$q$), 2, 'service_role inserts study_plans');

select t.eq(t.rows($q$insert into public.qbraid_usage (day, jobs) values ('2026-01-01', 4)$q$), 1, 'service_role inserts qbraid_usage');
commit;

-- ---------------------------------------------------------------------------
-- 3. Learners see only their own rows, in every table
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice, in class one
select t.eq(t.count('select 1 from public.learner_settings'), 1, 'alice: learner_settings total');
select t.eq(t.count('select 1 from public.learner_settings where user_id = t.alice()'), 1, 'alice: reads own settings');
select t.same((select goal from public.learner_settings), 'Understand Grover', 'alice: settings values come through');
select t.eq(t.count('select 1 from public.concept_review_state'), 2, 'alice: concept_review_state total');
select t.eq(t.count('select 1 from public.concept_review_state where user_id <> t.alice()'), 0, 'alice: no foreign concept_review_state');
select t.eq(t.count('select 1 from public.review_events'), 2, 'alice: review_events total');
select t.eq(t.count('select 1 from public.review_events where user_id <> t.alice()'), 0, 'alice: no foreign review_events');
select t.eq(t.count('select 1 from public.practice_sets'), 1, 'alice: practice_sets total');
select t.eq(t.count('select 1 from public.practice_sets where user_id <> t.alice()'), 0, 'alice: no foreign practice_sets');
select t.eq(t.count('select 1 from public.study_plans'), 1, 'alice: study_plans total');
select t.eq(t.count('select 1 from public.study_plans where user_id <> t.alice()'), 0, 'alice: no foreign study_plans');
select t.eq(t.count('select 1 from public.lesson_progress where user_id <> t.alice()'), 0, 'alice: still no foreign lesson_progress');
select t.raises('select 1 from public.qbraid_usage', '42501', 'alice reads qbraid_usage');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';   -- bob, in class two
select t.eq(t.count('select 1 from public.learner_settings'), 1, 'bob: learner_settings total');
select t.eq(t.count('select 1 from public.concept_review_state'), 1, 'bob: concept_review_state total');
select t.eq(t.count('select 1 from public.concept_review_state where user_id = t.alice()'), 0, 'bob: cannot read alice review state');
select t.eq(t.count('select 1 from public.review_events'), 1, 'bob: review_events total');
select t.eq(t.count('select 1 from public.review_events where user_id = t.alice()'), 0, 'bob: cannot read alice review events');
select t.eq(t.count('select 1 from public.practice_sets'), 1, 'bob: practice_sets total');
select t.eq(t.count('select 1 from public.practice_sets where user_id = t.alice()'), 0, 'bob: cannot read alice practice sets');
select t.eq(t.count('select 1 from public.study_plans'), 1, 'bob: study_plans total');
select t.eq(t.count('select 1 from public.study_plans where user_id = t.alice()'), 0, 'bob: cannot read alice study plans');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';   -- carol, no class
select t.eq(t.count('select 1 from public.learner_settings'), 0, 'carol: no settings of hers, none of others');
select t.eq(t.count('select 1 from public.concept_review_state'), 1, 'carol: only her own review state');
select t.eq(t.count('select 1 from public.review_events'), 1, 'carol: only her own review events');
select t.eq(t.count('select 1 from public.practice_sets'), 0, 'carol: practice_sets');
select t.eq(t.count('select 1 from public.study_plans'), 0, 'carol: study_plans');
rollback;

-- ---------------------------------------------------------------------------
-- 4. Instructors read review data of their own class members, and nothing else
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';   -- teacher one, teaches alice
select t.eq(t.count('select 1 from public.concept_review_state'), 2, 'teacher one: review state of her class member');
select t.eq(t.count('select 1 from public.concept_review_state where user_id = t.alice()'), 2, 'teacher one: all of it is alice');
select t.eq(t.count('select 1 from public.review_events'), 2, 'teacher one: review events of her class member');
select t.eq(t.count('select 1 from public.review_events where user_id <> t.alice()'), 0, 'teacher one: no review events of other classes or unassigned learners');
select t.eq(t.count('select 1 from public.concept_review_state where user_id in (t.bob(), t.carol())'), 0, 'teacher one: not bob, not carol');
-- personal planning data stays private even from the instructor
select t.eq(t.count('select 1 from public.learner_settings'), 0, 'teacher one: cannot read learner_settings');
select t.eq(t.count('select 1 from public.practice_sets'), 0, 'teacher one: cannot read practice_sets');
select t.eq(t.count('select 1 from public.study_plans'), 0, 'teacher one: cannot read study_plans');
select t.raises($q$update public.concept_review_state set box = 0$q$, '42501', 'teacher one edits review state');
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.alice(), 'qubit-state', 'qubits/q9', 'quiz', true, 0, 0)$q$,
                '42501', 'teacher one writes a review event');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';   -- teacher two, teaches bob
select t.eq(t.count('select 1 from public.concept_review_state'), 1, 'teacher two: one review state row');
select t.eq(t.count('select 1 from public.concept_review_state where user_id = t.bob()'), 1, 'teacher two: it is bob');
select t.eq(t.count('select 1 from public.review_events where user_id = t.bob()'), 1, 'teacher two: bob review events');
select t.eq(t.count('select 1 from public.review_events where user_id <> t.bob()'), 0, 'teacher two: no review events of alice or carol');
rollback;

-- an instructor who has no class members reads nothing; a removed member is no longer visible
begin;
set local role service_role;
delete from public.class_members where class_id = t.c1() and user_id = t.alice();
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.eq(t.count('select 1 from public.concept_review_state'), 0, 'teacher one: review state disappears when the learner leaves the class');
select t.eq(t.count('select 1 from public.review_events'), 0, 'teacher one: review events disappear when the learner leaves the class');
rollback;

-- ---------------------------------------------------------------------------
-- 5. anon reads and writes nothing
-- ---------------------------------------------------------------------------
begin;
set local role anon;
select t.hidden('select 1 from public.learner_settings', 'anon reads learner_settings');
select t.hidden('select 1 from public.concept_review_state', 'anon reads concept_review_state');
select t.hidden('select 1 from public.review_events', 'anon reads review_events');
select t.hidden('select 1 from public.practice_sets', 'anon reads practice_sets');
select t.hidden('select 1 from public.study_plans', 'anon reads study_plans');
select t.hidden('select 1 from public.qbraid_usage', 'anon reads qbraid_usage');
select t.raises($q$insert into public.learner_settings (user_id) values (t.alice())$q$, '42501', 'anon inserts learner_settings');
select t.raises($q$select public.record_lesson_progress(t.alice(), 'qubits/intro', 'completed', 1)$q$, '42501', 'anon calls record_lesson_progress');
select t.raises($q$select public.bump_qbraid_usage(current_date, 10)$q$, '42501', 'anon calls bump_qbraid_usage');
rollback;

-- ---------------------------------------------------------------------------
-- 6. Authenticated users cannot write any v2 table, and cannot write lesson_progress
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice
select t.raises($q$insert into public.learner_settings (user_id) values (t.carol())$q$, '42501', 'insert learner_settings for someone else');
select t.raises($q$insert into public.learner_settings (user_id) values (t.alice())$q$, '42501', 'insert learner_settings for herself (node writes it)');
select t.raises($q$update public.learner_settings set daily_goal = 10$q$, '42501', 'update learner_settings');
select t.raises($q$delete from public.learner_settings$q$, '42501', 'delete learner_settings');
select t.raises($q$update public.concept_review_state set box = 3$q$, '42501', 'update concept_review_state');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id) values (t.alice(), 'x')$q$, '42501', 'insert concept_review_state');
select t.raises($q$delete from public.concept_review_state$q$, '42501', 'delete concept_review_state');
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.alice(), 'x', 'k', 'quiz', true, 0, 0)$q$, '42501', 'insert review_events');
select t.raises($q$update public.review_events set correct = true$q$, '42501', 'update review_events');
select t.raises($q$delete from public.review_events$q$, '42501', 'delete review_events');
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items) values (t.alice(), 'mistakes', array['x'], '[]')$q$, '42501', 'insert practice_sets');
select t.raises($q$update public.practice_sets set score = 1, completed_at = now()$q$, '42501', 'update practice_sets');
select t.raises($q$insert into public.study_plans (user_id, week_start, plan, source) values (t.alice(), '2026-12-07', '{}', 'ai')$q$, '42501', 'insert study_plans');
select t.raises($q$delete from public.study_plans$q$, '42501', 'delete study_plans');
select t.raises($q$insert into public.qbraid_usage (day, jobs) values ('2026-02-02', 1)$q$, '42501', 'insert qbraid_usage');
-- b03-A3: lesson_progress
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'qubits/self-written', 'qubits', 'completed')$q$, '42501',
                'learner inserts her own lesson_progress');
select t.raises($q$update public.lesson_progress set status = 'completed', time_spent_s = 9999 where user_id = t.alice()$q$, '42501',
                'learner updates her own lesson_progress');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.bob(), 'qubits/forged', 'qubits', 'completed')$q$, '42501',
                'learner inserts lesson_progress for someone else');
select t.eq(t.count('select 1 from public.lesson_progress'), 1, 'learner still reads her own lesson_progress');
select t.raises($q$select public.record_lesson_progress(t.alice(), 'qubits/intro', 'completed', 1)$q$, '42501', 'authenticated calls record_lesson_progress for herself');
select t.raises($q$select public.record_lesson_progress(t.bob(), 'qubits/intro', 'completed', 1)$q$, '42501', 'authenticated calls record_lesson_progress for bob');
select t.raises($q$select public.bump_qbraid_usage(current_date, 10)$q$, '42501', 'authenticated calls bump_qbraid_usage');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';   -- instructors cannot write progress either
select t.raises($q$update public.lesson_progress set time_spent_s = 1$q$, '42501', 'instructor updates lesson_progress');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'qubits/forged', 'qubits', 'completed')$q$, '42501',
                'instructor inserts lesson_progress');
rollback;

-- ---------------------------------------------------------------------------
-- 7. record_lesson_progress (service_role): completed sticks, time adds, completed_at is first-wins
-- ---------------------------------------------------------------------------
begin;
set local role service_role;
-- first call creates the row
select t.same((select status from public.record_lesson_progress(t.alice(), 'gates/rec-one', 'started', 30)), 'started', 'first call creates a started row');
select t.eq((select time_spent_s from public.lesson_progress where user_id = t.alice() and lesson_id = 'gates/rec-one'), 30, 'time of the first call');
select t.same((select module_id from public.lesson_progress where user_id = t.alice() and lesson_id = 'gates/rec-one'), 'gates', 'module_id comes from the lesson id');
select t.ok((select completed_at is null from public.lesson_progress where user_id = t.alice() and lesson_id = 'gates/rec-one'), 'started row has no completed_at');
-- two calls: complete, then a late "started" report
select t.same((select status from public.record_lesson_progress(t.alice(), 'gates/rec-one', 'completed', 20)), 'completed', 'second call completes');
select t.eq((select time_spent_s from public.lesson_progress where user_id = t.alice() and lesson_id = 'gates/rec-one'), 50, 'time adds up across two calls');
create temp table first_done on commit drop as
  select completed_at from public.lesson_progress where user_id = t.alice() and lesson_id = 'gates/rec-one';
select t.ok((select completed_at is not null from first_done), 'completed_at is set by the completing call');
select t.same((select status from public.record_lesson_progress(t.alice(), 'gates/rec-one', 'started', 5)), 'completed', 'a late started call does not reopen a completed lesson');
select t.eq((select time_spent_s from public.lesson_progress where user_id = t.alice() and lesson_id = 'gates/rec-one'), 55, 'the late call still adds its time');
select t.ok((select l.completed_at = f.completed_at from public.lesson_progress l, first_done f where l.user_id = t.alice() and l.lesson_id = 'gates/rec-one'),
            'completed_at keeps its first value');
select t.same((select status from public.record_lesson_progress(t.alice(), 'gates/rec-one', 'completed', 0)), 'completed', 'a second completion is harmless');
select t.ok((select l.completed_at = f.completed_at from public.lesson_progress l, first_done f where l.user_id = t.alice() and l.lesson_id = 'gates/rec-one'),
            'a second completion keeps the first completed_at');
-- the function returns the stored row
select t.eq((select time_spent_s from public.record_lesson_progress(t.alice(), 'gates/rec-one', 'started', 1)), 56, 'the returned row is the stored row');
select t.eq((select count(*) from public.lesson_progress where user_id = t.alice() and lesson_id = 'gates/rec-one'), 1, 'still one row for the lesson');
-- a fresh lesson completed in one call
select t.ok((select completed_at is not null and status = 'completed' and time_spent_s = 12 from public.record_lesson_progress(t.alice(), 'gates/rec-two', 'completed', 12)),
            'completing a new lesson in one call sets status, time and completed_at');
-- time handling
select t.eq((select time_spent_s from public.record_lesson_progress(t.alice(), 'gates/rec-three', 'started', null)), 0, 'null time counts as 0');
select t.eq((select time_spent_s from public.record_lesson_progress(t.alice(), 'gates/rec-three', 'started', -50)), 0, 'negative time counts as 0');
select t.eq((select time_spent_s from public.record_lesson_progress(t.alice(), 'gates/rec-three', 'started', 8)), 8, 'time after zero reports');
-- updated_at moves (the core trigger fires on the upsert's update branch)
update public.lesson_progress set updated_at = '2020-01-01' where user_id = t.alice() and lesson_id = 'gates/rec-three';
select t.ok((select updated_at > '2020-01-02' from public.record_lesson_progress(t.alice(), 'gates/rec-three', 'started', 1)), 'updated_at moves on conflict');
-- validation
select t.raises($q$select public.record_lesson_progress(t.alice(), 'gates/Bad_Slug', 'started', 1)$q$, '23514', 'bad slug');
select t.raises($q$select public.record_lesson_progress(t.alice(), 'nope/intro', 'started', 1)$q$, '23514', 'unknown module');
select t.raises($q$select public.record_lesson_progress(t.alice(), 'gates/rec-bad', 'finished', 1)$q$, '23514', 'unknown status');
select t.raises($q$select public.record_lesson_progress(t.alice(), 'gates/rec-bad', null, 1)$q$, '23502', 'null status');
select t.raises($q$select public.record_lesson_progress(null, 'gates/rec-bad', 'started', 1)$q$, '23502', 'null user');
select t.raises($q$select public.record_lesson_progress('00000000-0000-0000-0000-00000000dead', 'gates/rec-bad', 'started', 1)$q$, '23503', 'unknown user');
rollback;

-- ---------------------------------------------------------------------------
-- 8. bump_qbraid_usage: atomic increment that stops at the limit
-- ---------------------------------------------------------------------------
begin;
set local role service_role;
select t.ok(public.bump_qbraid_usage('2030-01-01', 3), 'bump 1 of 3');
select t.ok(public.bump_qbraid_usage('2030-01-01', 3), 'bump 2 of 3');
select t.ok(public.bump_qbraid_usage('2030-01-01', 3), 'bump 3 of 3');
select t.ok(not public.bump_qbraid_usage('2030-01-01', 3), 'bump 4 of 3 is refused');
select t.ok(not public.bump_qbraid_usage('2030-01-01', 3), 'still refused');
select t.eq((select jobs from public.qbraid_usage where day = '2030-01-01'), 3, 'the counter stopped at the limit');
select t.ok(public.bump_qbraid_usage('2030-01-02', 3), 'another day has its own counter');
select t.eq((select jobs from public.qbraid_usage where day = '2030-01-02'), 1, 'other day counted once');
select t.eq((select jobs from public.qbraid_usage where day = '2030-01-01'), 3, 'first day unchanged');
-- limit of one: the first call counts, the second does not
select t.ok(public.bump_qbraid_usage('2030-01-03', 1), 'limit 1: first call counts');
select t.ok(not public.bump_qbraid_usage('2030-01-03', 1), 'limit 1: second call refused');
-- a limit lowered below the current count refuses
select t.ok(not public.bump_qbraid_usage('2030-01-01', 2), 'a limit below the current count refuses');
select t.eq((select jobs from public.qbraid_usage where day = '2030-01-01'), 3, 'and does not change the counter');
-- a raised limit lets the day continue
select t.ok(public.bump_qbraid_usage('2030-01-01', 4), 'a raised limit allows one more');
select t.ok(not public.bump_qbraid_usage('2030-01-01', 4), 'and stops again');
-- a limit that is not positive never counts and never creates a row
select t.ok(not public.bump_qbraid_usage('2030-02-01', 0), 'limit 0 refuses');
select t.ok(not public.bump_qbraid_usage('2030-02-01', -5), 'negative limit refuses');
select t.ok(not public.bump_qbraid_usage('2030-02-01', null), 'null limit refuses');
select t.eq((select count(*) from public.qbraid_usage where day = '2030-02-01'), 0, 'refusals by limit create no row');
-- updated_at moves with the counter
update public.qbraid_usage set updated_at = '2020-01-01' where day = '2030-01-02';
select t.ok(public.bump_qbraid_usage('2030-01-02', 3), 'bump after backdating updated_at');
select t.ok((select updated_at > '2020-01-02' from public.qbraid_usage where day = '2030-01-02'), 'updated_at moves with the counter');
rollback;

-- ---------------------------------------------------------------------------
-- 9. review_events is append-only
-- ---------------------------------------------------------------------------
begin;
set local role service_role;
select t.raises($q$update public.review_events set correct = not correct$q$, '55000', 'service_role updates review_events');
select t.raises($q$update public.review_events set answered_at = now() where user_id = t.alice()$q$, '55000', 'service_role rewrites answered_at');
select t.raises($q$update public.review_events set user_id = t.bob() where user_id = t.alice()$q$, '55000', 'service_role reassigns an event');
select t.eq(t.rows($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.alice(), 'qubit-state', 'qubits/q7', 'practice', true, 1, 2)$q$), 1,
            'service_role appends an event');
select t.eq(t.rows($q$delete from public.review_events where question_key = 'qubits/q7'$q$), 1, 'service_role can still delete (retention, erasure)');
rollback;

begin;   -- the table owner is not exempt either
select t.raises($q$update public.review_events set correct = not correct$q$, '55000', 'superuser updates review_events');
rollback;

-- ---------------------------------------------------------------------------
-- 10. Constraints, defaults, updated_at trigger, cascades
-- ---------------------------------------------------------------------------
begin;
set local role service_role;
-- learner_settings
select t.raises($q$insert into public.learner_settings (user_id, daily_goal) values (t.carol(), 0)$q$, '23514', 'daily_goal 0');
select t.raises($q$insert into public.learner_settings (user_id, daily_goal) values (t.carol(), 11)$q$, '23514', 'daily_goal 11');
select t.raises($q$insert into public.learner_settings (user_id, goal) values (t.carol(), repeat('g', 501))$q$, '23514', 'goal over 500');
select t.raises($q$insert into public.learner_settings (user_id, timezone) values (t.carol(), '')$q$, '23514', 'empty timezone');
select t.raises($q$insert into public.learner_settings (user_id, timezone) values (t.carol(), repeat('z', 65))$q$, '23514', 'timezone over 64');
select t.raises($q$insert into public.learner_settings (user_id) values (t.alice())$q$, '23505', 'one settings row per user');
select t.raises($q$insert into public.learner_settings (user_id) values ('00000000-0000-0000-0000-00000000dead')$q$, '23503', 'settings need a profile');
select t.eq(t.rows($q$insert into public.learner_settings (user_id, goal) values (t.carol(), repeat('g', 500))$q$), 1, 'goal of exactly 500 is accepted');
select t.ok((select daily_goal = 2 and timezone = 'UTC' and not ket_quiet and goal is not null from public.learner_settings where user_id = t.carol()), 'defaults: 2 per day, UTC, not quiet');
select t.ok((select goal is null and daily_goal = 2 from public.learner_settings where user_id = t.bob()), 'goal defaults to null');
update public.learner_settings set updated_at = '2020-01-01' where user_id = t.carol();
select t.eq(t.rows($q$update public.learner_settings set ket_quiet = true where user_id = t.carol()$q$), 1, 'update learner_settings');
select t.ok((select updated_at > '2020-01-02' from public.learner_settings where user_id = t.carol()), 'learner_settings updated_at trigger');
-- concept_review_state
select t.raises($q$insert into public.concept_review_state (user_id, concept_id) values (t.carol(), 'Upper-Case')$q$, '23514', 'concept id uppercase');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id) values (t.carol(), 'two--dashes')$q$, '23514', 'concept id double dash');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id) values (t.carol(), '-lead')$q$, '23514', 'concept id leading dash');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id) values (t.carol(), '')$q$, '23514', 'empty concept id');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id) values (t.carol(), repeat('a', 49))$q$, '23514', 'concept id over 48');
select t.eq(t.rows($q$insert into public.concept_review_state (user_id, concept_id) values (t.carol(), repeat('a', 48))$q$), 1, 'concept id of exactly 48 is accepted');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id, box) values (t.carol(), 'ok-id', 4)$q$, '23514', 'box 4');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id, box) values (t.carol(), 'ok-id', -1)$q$, '23514', 'box -1');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id, lapses) values (t.carol(), 'ok-id', -1)$q$, '23514', 'negative lapses');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id, consecutive_correct) values (t.carol(), 'ok-id', -1)$q$, '23514', 'negative consecutive_correct');
select t.raises($q$insert into public.concept_review_state (user_id, concept_id) values (t.alice(), 'qubit-state')$q$, '23505', 'review state primary key');
select t.ok((select box = 0 and due_at is null and last_correct is null and consecutive_correct = 0 and lapses = 0
             from public.concept_review_state where user_id = t.carol() and concept_id = repeat('a', 48)), 'review state defaults');
-- review_events
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.carol(), 'Bad', 'k', 'quiz', true, 0, 0)$q$, '23514', 'event concept id');
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.carol(), 'ok-id', '', 'quiz', true, 0, 0)$q$, '23514', 'empty question_key');
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.carol(), 'ok-id', repeat('k', 81), 'quiz', true, 0, 0)$q$, '23514', 'question_key over 80');
select t.eq(t.rows($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.carol(), 'ok-id', repeat('k', 80), 'quiz', true, 0, 0)$q$), 1, 'question_key of exactly 80');
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.carol(), 'ok-id', 'k', 'homework', true, 0, 0)$q$, '23514', 'event source list');
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.carol(), 'ok-id', 'k', 'quiz', true, 0, 4)$q$, '23514', 'box_after 4');
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.carol(), 'ok-id', 'k', 'quiz', true, -1, 0)$q$, '23514', 'box_before -1');
select t.raises($q$insert into public.review_events (user_id, concept_id, question_key, source, correct, box_before, box_after) values (t.carol(), 'ok-id', 'k', 'quiz', null, 0, 0)$q$, '23502', 'correct is required');
select t.ok((select max(id) - min(id) >= 1 from public.review_events), 'event ids come from the identity column');
-- practice_sets
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items) values (t.carol(), 'mistakes', '{}', '[]')$q$, '23514', 'no concept ids');
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items) values (t.carol(), 'mistakes', (select array_agg('c' || g) from generate_series(1, 21) g), '[]')$q$, '23514', '21 concept ids');
select t.eq(t.rows($q$insert into public.practice_sets (user_id, source, concept_ids, items) values (t.carol(), 'mistakes', (select array_agg('c' || g) from generate_series(1, 20) g), '[]')$q$), 1, '20 concept ids');
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items) values (t.carol(), 'homework', array['a'], '[]')$q$, '23514', 'practice source list');
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items) values (t.carol(), 'review', array['a'], '{"not": "an array"}')$q$, '23514', 'items must be an array');
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items, completed_at) values (t.carol(), 'review', array['a'], '[]', now())$q$, '23514', 'completed_at without score');
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items, score) values (t.carol(), 'review', array['a'], '[]', 0.5)$q$, '23514', 'score without completed_at');
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items, completed_at, score) values (t.carol(), 'review', array['a'], '[]', now(), 1.5)$q$, '23514', 'score above 1');
select t.raises($q$insert into public.practice_sets (user_id, source, concept_ids, items, completed_at, score) values (t.carol(), 'review', array['a'], '[]', now(), -0.1)$q$, '23514', 'negative score');
select t.eq(t.rows($q$insert into public.practice_sets (user_id, source, concept_ids, items, completed_at, score, results) values (t.carol(), 'review', array['a'], '["k"]', now(), 1, '[true]')$q$), 1, 'a completed set');
select t.eq(t.rows($q$update public.practice_sets set completed_at = now(), score = 0.5, results = '[false]' where user_id = t.bob()$q$), 1, 'node completes a set with one update');
select t.raises($q$update public.practice_sets set score = null where user_id = t.bob()$q$, '23514', 'cannot clear the score and keep completed_at');
-- study_plans
select t.raises($q$insert into public.study_plans (user_id, week_start, plan, source) values (t.carol(), '2026-12-07', '{}', 'human')$q$, '23514', 'plan source list');
select t.raises($q$insert into public.study_plans (user_id, week_start, plan, source, goal) values (t.carol(), '2026-12-07', '{}', 'ai', repeat('g', 501))$q$, '23514', 'plan goal over 500');
select t.raises($q$insert into public.study_plans (user_id, week_start, plan, source, model) values (t.carol(), '2026-12-07', '{}', 'ai', repeat('m', 81))$q$, '23514', 'model over 80');
select t.raises($q$insert into public.study_plans (user_id, week_start, plan, source) values (t.carol(), null, '{}', 'ai')$q$, '23502', 'week_start required');
select t.raises($q$insert into public.study_plans (user_id, week_start, source) values (t.carol(), '2026-12-07', 'ai')$q$, '23502', 'plan required');
select t.eq(t.rows($q$insert into public.study_plans (user_id, week_start, plan, source, model) values (t.carol(), '2026-12-07', '{}', 'ai', repeat('m', 80))$q$), 1, 'model of exactly 80');
-- qbraid_usage
select t.raises($q$insert into public.qbraid_usage (day, jobs) values ('2026-03-03', -1)$q$, '23514', 'negative jobs');
select t.raises($q$insert into public.qbraid_usage (day, jobs) values ('2026-01-01', 1)$q$, '23505', 'one row per day');
rollback;

-- Cascades (superuser, rolled back)
begin;
delete from public.quiz_attempts where id = '00000000-0000-0000-0000-00000000e0e1';
select t.eq((select count(*) from public.practice_sets where user_id = t.alice()), 1, 'deleting the quiz attempt keeps the practice set');
select t.ok((select from_attempt_id is null from public.practice_sets where user_id = t.alice()), 'and clears from_attempt_id');
rollback;

begin;
delete from auth.users where id = t.alice();
select t.eq((select count(*) from public.learner_settings where user_id = t.alice()), 0, 'cascade: learner_settings');
select t.eq((select count(*) from public.concept_review_state where user_id = t.alice()), 0, 'cascade: concept_review_state');
select t.eq((select count(*) from public.review_events where user_id = t.alice()), 0, 'cascade: review_events (append-only does not block erasure)');
select t.eq((select count(*) from public.practice_sets where user_id = t.alice()), 0, 'cascade: practice_sets');
select t.eq((select count(*) from public.study_plans where user_id = t.alice()), 0, 'cascade: study_plans');
select t.eq((select count(*) from public.learner_settings where user_id = t.bob()), 1, 'other learners keep their rows');
rollback;

\o
\echo rls tests (learning_v2) passed
\endif
