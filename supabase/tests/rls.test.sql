-- RLS and rollback tests for supabase/migrations/20261210120000_learning_core.sql.
-- Run by supabase/tests/run.sh with ON_ERROR_STOP=1, as superuser, after stub_auth.sql.
--   (no variable)  phase main : identity-switching tests against the migrated schema
--   -v phase=after phase after: asserts the rollback left nothing behind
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
-- Helpers (schema t). Plain functions run as the invoking role, so they do not
-- widen what a test identity can do.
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
-- PHASE AFTER: the rollback has run
-- ===========================================================================
\echo after rollback: nothing of the migration remains

select t.eq((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')),
            0, 'no relation left in schema public');
select t.eq((select count(*) from pg_tables
             where tablename in ('profiles', 'lesson_progress', 'quiz_attempts', 'challenge_submissions', 'classes', 'class_members')),
            0, 'none of the six tables exists in any schema');
select t.eq((select count(*) from pg_policies), 0, 'no policy left');
select t.eq((select count(*) from pg_namespace where nspname = 'private'), 0, 'schema private is gone');
select t.eq((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname in ('public', 'private')), 0, 'no function left in public or private');
select t.eq((select count(*) from pg_proc
             where proname in ('handle_new_user', 'touch_updated_at', 'is_instructor', 'owns_class', 'is_member', 'teaches')),
            0, 'none of the six functions exists in any schema');
select t.eq((select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal),
            0, 'no trigger left on auth.users');
select t.eq((select count(*) from pg_trigger where tgname in ('on_auth_user_created', 'lesson_progress_touch_updated_at')),
            0, 'named triggers are gone');
select t.eq((select count(*) from auth.users), (select count(*) from auth.users where id is not null),
            'auth.users is intact');
select t.ok((select count(*) from auth.users) >= 2, 'rollback did not delete auth users');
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
             where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity), 6, 'RLS enabled on all six tables');

select t.ok(not has_table_privilege('anon', x, 'select')
        and not has_table_privilege('anon', x, 'insert')
        and not has_table_privilege('anon', x, 'update')
        and not has_table_privilege('anon', x, 'delete'), 'anon has no privilege on ' || x)
from unnest(array['public.profiles', 'public.lesson_progress', 'public.quiz_attempts',
                  'public.challenge_submissions', 'public.classes', 'public.class_members']) as x;

select t.ok(has_table_privilege('authenticated', x, 'select'), 'authenticated can select ' || x)
from unnest(array['public.profiles', 'public.lesson_progress', 'public.quiz_attempts',
                  'public.challenge_submissions', 'public.classes', 'public.class_members']) as x;

select t.ok(not has_table_privilege('authenticated', x, 'insert'), 'authenticated cannot insert ' || x)
from unnest(array['public.profiles', 'public.quiz_attempts', 'public.challenge_submissions', 'public.class_members']) as x;

select t.ok(not has_column_privilege('authenticated', 'public.profiles', 'role', 'update'), 'authenticated cannot update profiles.role');
select t.ok(has_column_privilege('authenticated', 'public.profiles', 'display_name', 'update'), 'authenticated can update profiles.display_name');

select t.ok(not has_function_privilege(r, 'private.handle_new_user()', 'execute'), 'handle_new_user not executable by ' || r)
from unnest(array['anon', 'authenticated', 'service_role']) as r;
select t.ok(has_function_privilege('authenticated', f, 'execute'), 'authenticated may execute ' || f)
from unnest(array['private.is_instructor()', 'private.owns_class(uuid)', 'private.is_member(uuid)', 'private.teaches(uuid)']) as f;
select t.ok(not has_function_privilege('anon', f, 'execute'), 'anon may not execute ' || f)
from unnest(array['private.is_instructor()', 'private.owns_class(uuid)', 'private.is_member(uuid)', 'private.teaches(uuid)']) as f;
select t.ok(not has_schema_privilege('anon', 'private', 'usage'), 'anon has no usage on schema private');
select t.ok(has_schema_privilege('authenticated', 'private', 'usage'), 'authenticated has usage on schema private');

-- ---------------------------------------------------------------------------
-- 1. Auth trigger and backfill (superuser inserts into auth.users)
-- ---------------------------------------------------------------------------
select t.same((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000f0'),
              'Legacy Learner', 'backfill: name from metadata');
select t.same((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'),
              'legacy.two', 'backfill: email local part');

insert into auth.users (id, email, raw_user_meta_data) values
  (t.alice(), 'alice@example.com', '{"name": "Alice A"}'),
  (t.bob(),   'bob@example.com',   '{}'),
  (t.carol(), 'carol@example.com', '{"name": "   "}'),
  (t.t1(),    'teacher1@example.com', '{"name": "Teacher One"}'),
  (t.t2(),    'teacher2@example.com', '{}'),
  ('00000000-0000-0000-0000-0000000000e1', 'long@example.com', jsonb_build_object('name', repeat('n', 100))),
  ('00000000-0000-0000-0000-0000000000e2', null, '{}');

select t.eq((select count(*) from public.profiles), 9, 'inserting into auth.users creates a profile (2 backfilled + 7 new)');
select t.same((select display_name from public.profiles where id = t.alice()), 'Alice A', 'trigger: name from metadata');
select t.same((select display_name from public.profiles where id = t.bob()), 'bob', 'trigger: email local part when no name');
select t.same((select display_name from public.profiles where id = t.carol()), 'carol', 'trigger: blank name falls back to email');
select t.eq((select char_length(display_name) from public.profiles where id = '00000000-0000-0000-0000-0000000000e1'), 80, 'trigger: long name cut to 80');
select t.ok((select display_name is null from public.profiles where id = '00000000-0000-0000-0000-0000000000e2'), 'trigger: no name and no email gives null name');
select t.eq((select count(*) from public.profiles where role <> 'learner'), 0, 'every new profile starts as learner');

-- Promotion is a human SQL statement (see end of the migration).
update public.profiles set role = 'instructor' where id in (t.t1(), t.t2());

-- ---------------------------------------------------------------------------
-- 2. Seed through service_role (also proves service_role writes succeed)
-- ---------------------------------------------------------------------------
begin;
set local role service_role;

select t.eq(t.rows($q$
  insert into public.lesson_progress (user_id, lesson_id, module_id, status, time_spent_s, updated_at) values
    (t.alice(), 'qubits/intro', 'qubits', 'started', 10, '2020-01-01'),
    (t.bob(),   'gates/basics', 'gates', 'completed', 20, '2020-01-01'),
    (t.carol(), 'grover/oracles', 'grover', 'started', 5, '2020-01-01')$q$), 3, 'service_role inserts lesson_progress');

select t.eq(t.rows($q$
  insert into public.quiz_attempts (user_id, quiz_id, module_id, score, correct, total, answers, results, grader_version) values
    (t.alice(), 'qubits', 'qubits', 0.5, 1, 2, '{}', '[]', 'v1'),
    (t.alice(), 'qubits', 'qubits', 1, 2, 2, '{}', '[]', 'v1'),
    (t.bob(),   'gates',  'gates',  1, 2, 2, '{}', '[]', 'v1'),
    (t.carol(), 'grover', 'grover', 0, 0, 2, '{}', '[]', 'v1')$q$), 4, 'service_role inserts quiz_attempts');

select t.eq(t.rows($q$
  insert into public.challenge_submissions (user_id, challenge_id, module_id, kind, framework, source_hash, submission, passed, score, cases, grader_version, versions) values
    (t.alice(), 'bell-state', 'entanglement', 'circuit', null, 'h1', '{}', true, 1, '[]', 'v1', null),
    (t.bob(),   'bell-state', 'entanglement', 'code', 'qiskit', 'h2', '{}', false, 0.5, '[]', 'v1', '{"qiskit": "x"}'),
    (t.carol(), 'bell-state', 'entanglement', 'circuit', null, 'h3', '{}', false, 0, '[]', 'v1', null)$q$), 3, 'service_role inserts challenge_submissions');

select t.eq(t.rows($q$
  insert into public.classes (id, name, instructor_id, join_code) values
    (t.c1(), 'Class One', t.t1(), 'ABCDEFGH'),
    (t.c2(), 'Class Two', t.t2(), 'JKLMNPQR')$q$), 2, 'service_role inserts classes');

select t.eq(t.rows($q$
  insert into public.class_members (class_id, user_id) values (t.c1(), t.alice()), (t.c2(), t.bob())$q$), 2,
  'service_role inserts class_members');

select t.eq(t.count('select 1 from public.profiles'), 9, 'service_role reads every profile');
select t.eq(t.count('select 1 from public.quiz_attempts'), 4, 'service_role reads every quiz attempt');
commit;

-- ---------------------------------------------------------------------------
-- 3. Learners see only their own rows, in every table
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice, member of class one
select t.eq(t.count('select 1 from public.profiles'), 1, 'alice: profiles total');
select t.eq(t.count('select 1 from public.profiles where id = t.alice()'), 1, 'alice: sees own profile');
select t.eq(t.count('select 1 from public.lesson_progress'), 1, 'alice: lesson_progress total');
select t.eq(t.count('select 1 from public.lesson_progress where user_id <> t.alice()'), 0, 'alice: no foreign lesson_progress');
select t.eq(t.count('select 1 from public.quiz_attempts'), 2, 'alice: quiz_attempts total');
select t.eq(t.count('select 1 from public.quiz_attempts where user_id <> t.alice()'), 0, 'alice: no foreign quiz_attempts');
select t.eq(t.count('select 1 from public.challenge_submissions'), 1, 'alice: challenge_submissions total');
select t.eq(t.count('select 1 from public.challenge_submissions where user_id <> t.alice()'), 0, 'alice: no foreign challenge_submissions');
select t.eq(t.count('select 1 from public.class_members'), 1, 'alice: class_members total (own row only)');
select t.eq(t.count('select 1 from public.class_members where user_id <> t.alice()'), 0, 'alice: no foreign class_members');
select t.eq(t.count('select 1 from public.profiles where id = t.t1()'), 0, 'alice: cannot see her instructor profile');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';   -- bob, member of class two
select t.eq(t.count('select 1 from public.profiles'), 1, 'bob: profiles total');
select t.eq(t.count('select 1 from public.lesson_progress'), 1, 'bob: lesson_progress total');
select t.eq(t.count('select 1 from public.lesson_progress where user_id <> t.bob()'), 0, 'bob: no foreign lesson_progress');
select t.eq(t.count('select 1 from public.quiz_attempts'), 1, 'bob: quiz_attempts total');
select t.eq(t.count('select 1 from public.quiz_attempts where user_id <> t.bob()'), 0, 'bob: no foreign quiz_attempts');
select t.eq(t.count('select 1 from public.challenge_submissions'), 1, 'bob: challenge_submissions total');
select t.eq(t.count('select 1 from public.challenge_submissions where user_id <> t.bob()'), 0, 'bob: no foreign challenge_submissions');
select t.eq(t.count('select 1 from public.class_members'), 1, 'bob: class_members total');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';   -- carol, in no class
select t.eq(t.count('select 1 from public.profiles'), 1, 'carol: profiles total');
select t.eq(t.count('select 1 from public.lesson_progress'), 1, 'carol: lesson_progress total');
select t.eq(t.count('select 1 from public.quiz_attempts'), 1, 'carol: quiz_attempts total');
select t.eq(t.count('select 1 from public.challenge_submissions'), 1, 'carol: challenge_submissions total');
select t.eq(t.count('select 1 from public.classes'), 0, 'carol: sees no class');
select t.eq(t.count('select 1 from public.class_members'), 0, 'carol: sees no membership');
rollback;

-- ---------------------------------------------------------------------------
-- 4. A member can select the class (no 42P17 recursion), a non-member cannot
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.eq(t.count('select 1 from public.classes where id = t.c1()'), 1, 'member selects own class (no 42P17)');
select t.eq(t.count('select 1 from public.classes'), 1, 'member sees only her class');
select t.eq(t.count('select 1 from public.classes where id = t.c2()'), 0, 'member does not see another class');
select t.eq(t.count('select 1 from public.class_members m join public.classes c on c.id = m.class_id'), 1, 'member joins members to classes (no 42P17)');
rollback;

-- ---------------------------------------------------------------------------
-- 5. Instructors see rows of learners in their own classes only
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';   -- teacher one, teaches alice
select t.eq(t.count('select 1 from public.profiles'), 2, 't1: own profile + alice');
select t.eq(t.count('select 1 from public.profiles where id in (t.bob(), t.carol(), t.t2())'), 0, 't1: no other profiles');
select t.eq(t.count('select 1 from public.lesson_progress'), 1, 't1: lesson_progress of alice only');
select t.eq(t.count('select 1 from public.lesson_progress where user_id <> t.alice()'), 0, 't1: no foreign lesson_progress');
select t.eq(t.count('select 1 from public.quiz_attempts'), 2, 't1: quiz_attempts of alice only');
select t.eq(t.count('select 1 from public.quiz_attempts where user_id <> t.alice()'), 0, 't1: no foreign quiz_attempts');
select t.eq(t.count('select 1 from public.challenge_submissions'), 1, 't1: challenge_submissions of alice only');
select t.eq(t.count('select 1 from public.challenge_submissions where user_id <> t.alice()'), 0, 't1: no foreign challenge_submissions');
select t.eq(t.count('select 1 from public.classes'), 1, 't1: own class only');
select t.eq(t.count('select 1 from public.classes where id = t.c2()'), 0, 't1: not the other class');
select t.eq(t.count('select 1 from public.class_members'), 1, 't1: members of own class only');
select t.eq(t.count('select 1 from public.class_members where class_id = t.c2()'), 0, 't1: not members of another class');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';   -- teacher two, teaches bob
select t.eq(t.count('select 1 from public.profiles'), 2, 't2: own profile + bob');
select t.eq(t.count('select 1 from public.profiles where id in (t.alice(), t.carol(), t.t1())'), 0, 't2: no other profiles');
select t.eq(t.count('select 1 from public.lesson_progress where user_id = t.bob()'), 1, 't2: sees bob lesson_progress');
select t.eq(t.count('select 1 from public.lesson_progress'), 1, 't2: lesson_progress of bob only');
select t.eq(t.count('select 1 from public.quiz_attempts'), 1, 't2: quiz_attempts of bob only');
select t.eq(t.count('select 1 from public.challenge_submissions'), 1, 't2: challenge_submissions of bob only');
select t.eq(t.count('select 1 from public.classes'), 1, 't2: own class only');
select t.eq(t.count('select 1 from public.class_members'), 1, 't2: members of own class only');
rollback;

-- Visibility follows membership: once alice leaves, her instructor stops seeing her rows.
begin;
select t.eq(t.rows('delete from public.class_members where user_id = t.alice()'), 1, 'superuser removes alice from class one');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.eq(t.count('select 1 from public.profiles'), 1, 't1 after removal: only own profile');
select t.eq(t.count('select 1 from public.quiz_attempts'), 0, 't1 after removal: no quiz_attempts');
select t.eq(t.count('select 1 from public.lesson_progress'), 0, 't1 after removal: no lesson_progress');
rollback;

-- Role changes are live: a promoted learner can teach, a demoted one cannot.
begin;
update public.profiles set role = 'instructor' where id = t.carol();
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select t.eq(t.rows($q$insert into public.classes (name, instructor_id, join_code) values ('Carol class', t.carol(), 'WXYZ2345')$q$), 1,
            'promoted learner can create a class');
rollback;
begin;
update public.profiles set role = 'learner' where id = t.t1();
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values ('Demoted', t.t1(), 'WXYZ2345')$q$, '42501',
                'demoted instructor cannot create a class');
rollback;

-- ---------------------------------------------------------------------------
-- 6. anon reads nothing and writes nothing
-- ---------------------------------------------------------------------------
begin;
set local role anon;
select t.hidden('select 1 from public.profiles', 'anon reads profiles');
select t.hidden('select 1 from public.lesson_progress', 'anon reads lesson_progress');
select t.hidden('select 1 from public.quiz_attempts', 'anon reads quiz_attempts');
select t.hidden('select 1 from public.challenge_submissions', 'anon reads challenge_submissions');
select t.hidden('select 1 from public.classes', 'anon reads classes');
select t.hidden('select 1 from public.class_members', 'anon reads class_members');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'qubits/x', 'qubits', 'started')$q$, '42501', 'anon inserts lesson_progress');
select t.raises($q$update public.profiles set display_name = 'x'$q$, '42501', 'anon updates profiles');
select t.raises($q$delete from public.classes$q$, '42501', 'anon deletes classes');
select t.raises('select private.is_instructor()', '42501', 'anon calls private.is_instructor');
rollback;

-- ---------------------------------------------------------------------------
-- 7. What a learner cannot do
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice
select t.raises($q$insert into public.quiz_attempts (user_id, quiz_id, module_id, score, correct, total, answers, results, grader_version) values (t.alice(), 'qubits', 'qubits', 1, 2, 2, '{}', '[]', 'v1')$q$,
                '42501', 'learner inserts quiz_attempts');
select t.raises($q$insert into public.challenge_submissions (user_id, challenge_id, module_id, kind, source_hash, submission, passed, score, cases, grader_version) values (t.alice(), 'x', 'qubits', 'circuit', 'h', '{}', true, 1, '[]', 'v1')$q$,
                '42501', 'learner inserts challenge_submissions');
select t.raises($q$insert into public.class_members (class_id, user_id) values (t.c2(), t.alice())$q$, '42501', 'learner joins a class directly');
select t.raises($q$insert into public.class_members (class_id, user_id) values (t.c1(), t.carol())$q$, '42501', 'learner adds someone to a class');
select t.raises($q$update public.profiles set role = 'instructor' where id = t.alice()$q$, '42501', 'learner promotes herself');
select t.raises($q$update public.profiles set role = 'instructor'$q$, '42501', 'learner promotes everyone');
select t.raises($q$update public.profiles set id = t.carol() where id = t.alice()$q$, '42501', 'learner changes profile id');
select t.raises($q$insert into public.profiles (id, role) values (gen_random_uuid(), 'instructor')$q$, '42501', 'learner inserts a profile');
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values ('Mine', t.alice(), 'WXYZ2345')$q$, '42501', 'learner creates a class');
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values ('Theirs', t.t1(), 'WXYZ2345')$q$, '42501', 'learner creates a class for an instructor');
select t.raises($q$update public.quiz_attempts set score = 1$q$, '42501', 'learner updates quiz_attempts');
select t.raises($q$delete from public.quiz_attempts$q$, '42501', 'learner deletes quiz_attempts');
select t.raises($q$update public.challenge_submissions set passed = true$q$, '42501', 'learner updates challenge_submissions');
select t.raises($q$delete from public.lesson_progress$q$, '42501', 'learner deletes lesson_progress');
select t.eq(t.rows($q$update public.classes set name = 'x'$q$), 0, 'learner (class member) renames no class');
select t.eq(t.rows($q$delete from public.classes$q$), 0, 'learner (class member) deletes no class');
select t.raises($q$select private.handle_new_user()$q$, '42501', 'learner calls handle_new_user');
rollback;

-- What a learner can do: own display_name, own lesson progress, leave a class.
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice
select t.eq(t.rows($q$update public.profiles set display_name = 'Alice Renamed'$q$), 1, 'learner updates only her own display_name');
select t.eq(t.rows($q$update public.profiles set display_name = 'Hijack' where id = t.bob()$q$), 0, 'learner cannot rename someone else');
select t.eq(t.rows($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'qubits/second-lesson', 'qubits', 'started')$q$), 1,
            'learner inserts own lesson_progress');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.bob(), 'qubits/second-lesson', 'qubits', 'started')$q$, '42501',
                'learner inserts lesson_progress for someone else');
select t.eq(t.rows($q$update public.lesson_progress set status = 'completed', completed_at = now() where lesson_id = 'qubits/intro'$q$), 1, 'learner updates own lesson_progress');
select t.eq(t.rows($q$update public.lesson_progress set time_spent_s = 999 where user_id = t.bob()$q$), 0, 'learner cannot update someone else lesson_progress');
select t.raises($q$update public.lesson_progress set user_id = t.bob() where lesson_id = 'qubits/intro'$q$, '42501', 'learner cannot hand her row to someone else');
select t.raises($q$update public.lesson_progress set status = 'bogus' where lesson_id = 'qubits/intro'$q$, '23514', 'status check applies to learners');
select t.eq(t.rows($q$delete from public.class_members where class_id = t.c1() and user_id = t.alice()$q$), 1, 'learner leaves her class');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';   -- bob
select t.eq(t.rows($q$delete from public.class_members where user_id = t.alice()$q$), 0, 'learner cannot remove another learner');
rollback;

-- ---------------------------------------------------------------------------
-- 8. What an instructor can and cannot do
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';   -- teacher one
select t.eq(t.rows($q$insert into public.classes (name, instructor_id, join_code) values ('Second class', t.t1(), 'STUVWXYZ')$q$), 1, 'instructor creates a class');
select t.eq(t.count('select 1 from public.classes'), 2, 'instructor sees the new class');
select t.eq(t.count($q$select 1 from public.classes where join_code = 'STUVWXYZ'$q$), 1, 'instructor reads the join code of her class');
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values ('Stolen', t.t2(), 'WXYZ2345')$q$, '42501', 'instructor creates a class for another instructor');
select t.eq(t.rows($q$update public.classes set name = 'Renamed' where id = t.c1()$q$), 1, 'owner renames own class');
select t.eq(t.rows($q$update public.classes set name = 'Hijacked' where id = t.c2()$q$), 0, 'instructor cannot rename another class');
select t.raises($q$update public.classes set instructor_id = t.t2() where id = t.c1()$q$, '42501', 'owner cannot give the class away');
select t.eq(t.rows($q$delete from public.classes where id = t.c2()$q$), 0, 'instructor cannot delete another class');
select t.eq(t.rows($q$delete from public.class_members where class_id = t.c2()$q$), 0, 'instructor cannot remove members of another class');
select t.eq(t.rows($q$delete from public.class_members where class_id = t.c1() and user_id = t.alice()$q$), 1, 'owner removes a member');
select t.raises($q$insert into public.class_members (class_id, user_id) values (t.c1(), t.carol())$q$, '42501', 'instructor cannot add members (service role joins)');
select t.raises($q$insert into public.quiz_attempts (user_id, quiz_id, module_id, score, correct, total, answers, results, grader_version) values (t.alice(), 'qubits', 'qubits', 1, 2, 2, '{}', '[]', 'v1')$q$,
                '42501', 'instructor inserts quiz_attempts');
select t.raises($q$update public.quiz_attempts set score = 1$q$, '42501', 'instructor edits quiz_attempts');
select t.raises($q$update public.challenge_submissions set passed = true$q$, '42501', 'instructor edits challenge_submissions');
select t.eq(t.rows($q$update public.lesson_progress set time_spent_s = 999 where user_id = t.alice()$q$), 0, 'instructor cannot edit a learner lesson_progress');
select t.eq(t.rows($q$update public.profiles set display_name = 'Hijack' where id = t.alice()$q$), 0, 'instructor cannot rename a learner');
select t.raises($q$update public.profiles set role = 'learner' where id = t.t1()$q$, '42501', 'instructor cannot change own role');
select t.eq(t.rows($q$delete from public.classes where id = t.c1()$q$), 1, 'owner deletes own class');
select t.eq(t.count('select 1 from public.class_members'), 0, 'deleting a class removes its memberships');
rollback;

-- ---------------------------------------------------------------------------
-- 9. service_role: reads everything, writes everything, ignores RLS
-- ---------------------------------------------------------------------------
begin;
set local role service_role;
select t.eq(t.count('select 1 from public.lesson_progress'), 3, 'service_role reads all lesson_progress');
select t.eq(t.count('select 1 from public.class_members'), 2, 'service_role reads all class_members');
select t.eq(t.rows($q$update public.profiles set role = 'instructor' where id = t.carol()$q$), 1, 'service_role updates a role');
select t.eq(t.rows($q$insert into public.class_members (class_id, user_id) values (t.c1(), t.carol())$q$), 1, 'service_role joins a learner to a class');
select t.eq(t.rows($q$delete from public.class_members where class_id = t.c1() and user_id = t.carol()$q$), 1, 'service_role removes a member');
select t.eq(t.rows($q$update public.lesson_progress set status = 'completed', completed_at = now(), time_spent_s = time_spent_s + 5 where user_id = t.alice()$q$), 1,
            'service_role upserts lesson progress');
rollback;

-- ---------------------------------------------------------------------------
-- 10. Constraints, updated_at trigger, cascades
-- ---------------------------------------------------------------------------
begin;
set local role service_role;
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'qubits/Bad_Slug', 'qubits', 'started')$q$, '23514', 'lesson_id slug pattern');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'nope/intro', 'qubits', 'started')$q$, '23514', 'lesson_id module list');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'gates/intro', 'qubits', 'started')$q$, '23514', 'lesson_id and module_id must agree');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'qubits/' || repeat('a', 120), 'qubits', 'started')$q$, '23514', 'lesson_id longer than 120');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status, time_spent_s) values (t.alice(), 'qubits/neg', 'qubits', 'started', -1)$q$, '23514', 'time_spent_s >= 0');
select t.raises($q$insert into public.lesson_progress (user_id, lesson_id, module_id, status) values (t.alice(), 'qubits/intro', 'qubits', 'started')$q$, '23505', 'lesson_progress primary key');
select t.raises($q$insert into public.quiz_attempts (user_id, quiz_id, module_id, score, correct, total, answers, results, grader_version) values (t.alice(), 'qubits', 'qubits', 1.5, 2, 2, '{}', '[]', 'v1')$q$, '23514', 'score above 1');
select t.raises($q$insert into public.quiz_attempts (user_id, quiz_id, module_id, score, correct, total, answers, results, grader_version) values (t.alice(), 'qubits', 'qubits', 1, 3, 2, '{}', '[]', 'v1')$q$, '23514', 'correct above total');
select t.raises($q$insert into public.quiz_attempts (user_id, quiz_id, module_id, score, correct, total, answers, results, grader_version) values (t.alice(), 'qubits', 'nope', 1, 2, 2, '{}', '[]', 'v1')$q$, '23514', 'quiz module_id list');
select t.raises($q$insert into public.challenge_submissions (user_id, challenge_id, module_id, kind, framework, source_hash, submission, passed, score, cases, grader_version) values (t.alice(), 'x', 'qubits', 'circuit', 'qiskit', 'h', '{}', true, 1, '[]', 'v1')$q$, '23514', 'circuit submission with a framework');
select t.raises($q$insert into public.challenge_submissions (user_id, challenge_id, module_id, kind, framework, source_hash, submission, passed, score, cases, grader_version) values (t.alice(), 'x', 'qubits', 'code', null, 'h', '{}', true, 1, '[]', 'v1')$q$, '23514', 'code submission without a framework');
select t.raises($q$insert into public.challenge_submissions (user_id, challenge_id, module_id, kind, source_hash, submission, passed, score, cases, grader_version) values (t.alice(), 'x', 'qubits', 'notebook', 'h', '{}', true, 1, '[]', 'v1')$q$, '23514', 'submission kind list');
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values ('', t.t1(), 'WXYZ2345')$q$, '23514', 'empty class name');
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values (repeat('n', 81), t.t1(), 'WXYZ2345')$q$, '23514', 'class name over 80');
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values ('Lower', t.t1(), 'abcdefgh')$q$, '23514', 'join code alphabet');
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values ('Zero', t.t1(), 'ABCDEFG0')$q$, '23514', 'join code excludes 0');
select t.raises($q$insert into public.classes (name, instructor_id, join_code) values ('Dup', t.t1(), 'ABCDEFGH')$q$, '23505', 'join code is unique');
select t.raises($q$update public.profiles set role = 'admin' where id = t.alice()$q$, '23514', 'role list');
select t.raises($q$update public.profiles set display_name = repeat('n', 81) where id = t.alice()$q$, '23514', 'display_name over 80');
-- updated_at: seeded as 2020-01-01, must move on update
select t.ok((select updated_at from public.lesson_progress where user_id = t.alice()) = '2020-01-01', 'seed updated_at is 2020-01-01');
select t.eq(t.rows($q$update public.lesson_progress set time_spent_s = 11 where user_id = t.alice()$q$), 1, 'update lesson_progress');
select t.ok((select updated_at from public.lesson_progress where user_id = t.alice()) > '2020-01-02', 'updated_at trigger moved updated_at');
rollback;

-- Cascades (superuser, rolled back)
begin;
delete from auth.users where id = t.alice();
select t.eq((select count(*) from public.profiles where id = t.alice()), 0, 'deleting an auth user deletes the profile');
select t.eq((select count(*) from public.lesson_progress where user_id = t.alice()), 0, 'cascade: lesson_progress');
select t.eq((select count(*) from public.quiz_attempts where user_id = t.alice()), 0, 'cascade: quiz_attempts');
select t.eq((select count(*) from public.challenge_submissions where user_id = t.alice()), 0, 'cascade: challenge_submissions');
select t.eq((select count(*) from public.class_members where user_id = t.alice()), 0, 'cascade: class_members');
select t.eq((select count(*) from public.classes where id = t.c1()), 1, 'the class outlives its member');
delete from auth.users where id = t.t1();
select t.eq((select count(*) from public.classes where id = t.c1()), 0, 'deleting an instructor deletes the class');
rollback;

\o
\echo rls tests passed
\endif
