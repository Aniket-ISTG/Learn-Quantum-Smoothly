-- RLS, Realtime-policy, function and rollback tests for supabase/migrations/20261211130000_collaboration.sql.
-- Run by supabase/tests/run.sh with ON_ERROR_STOP=1, as superuser, after stub_auth.sql,
-- stub_realtime.sql, the earlier migrations and this migration.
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


create or replace function t.dave() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000a4'::uuid $$;
create or replace function t.r1()   returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000d1'::uuid $$;
create or replace function t.r2()   returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000d2'::uuid $$;
create or replace function t.s1()   returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-000000005a01'::uuid $$;
create or replace function t.s2()   returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-000000005a02'::uuid $$;

-- Rows of realtime.messages the current role can read while joined to `topic`.
create or replace function t.recv(topic text) returns bigint
language plpgsql as $fn$
declare n bigint;
begin
  perform set_config('realtime.topic', coalesce(topic, ''), true);
  select count(*) into n from realtime.messages;
  return n;
end $fn$;

-- 1 when the current role may send `ext` on `topic`, 0 when the policy refuses.
create or replace function t.send(topic text, ext text) returns bigint
language plpgsql as $fn$
begin
  perform set_config('realtime.topic', coalesce(topic, ''), true);
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values (coalesce(topic, ''), ext, 'edit', '{}', true);
  exception when insufficient_privilege then
    return 0;
  end;
  return 1;
end $fn$;

\if :is_after
-- ===========================================================================
-- PHASE AFTER: the collaboration rollback has run
-- ===========================================================================
\echo after rollback: nothing of collaboration remains

select t.eq((select count(*) from pg_tables where schemaname = 'public'
             and tablename in ('shares', 'share_comments', 'class_posts', 'rooms', 'room_members')),
            0, 'none of the five collaboration tables exists');
select t.eq((select count(*) from pg_proc where proname in ('is_room_member', 'owns_share', 'room_topic_allowed', 'shares_immutable')),
            0, 'collaboration functions are gone from every schema');
select t.eq((select count(*) from pg_trigger where tgname in ('shares_immutable', 'rooms_touch_updated_at')), 0, 'collaboration triggers are gone');
select t.eq((select count(*) from pg_policies where schemaname = 'realtime'), 0, 'no policy left on realtime.messages');
select t.eq((select count(*) from pg_policies where policyname in ('room_members_receive', 'room_members_send')), 0, 'the two realtime policies are gone');
select t.eq((select count(*) from pg_policies where tablename in ('shares', 'share_comments', 'class_posts', 'rooms', 'room_members')), 0, 'no collaboration table policy left');
-- realtime.messages itself is untouched: still there, RLS still on, grants as the stub set them
select t.ok((select relrowsecurity from pg_class where oid = 'realtime.messages'::regclass), 'realtime.messages still has RLS on');
select t.ok(has_table_privilege('authenticated', 'realtime.messages', 'select'), 'authenticated keeps select on realtime.messages');
-- with no policy, RLS denies everything again
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 0, 'no one reads realtime.messages once the policies are gone');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 0, 'no one writes realtime.messages once the policies are gone');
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
select t.ok((select c.relrowsecurity from pg_class c where c.oid = x::regclass), 'RLS enabled on ' || x)
from unnest(array['public.shares', 'public.share_comments', 'public.class_posts', 'public.rooms', 'public.room_members']) as x;

select t.ok(not has_table_privilege('anon', x, 'select') and not has_table_privilege('anon', x, 'insert')
        and not has_table_privilege('anon', x, 'update') and not has_table_privilege('anon', x, 'delete'),
        'anon has no privilege on ' || x)
from unnest(array['public.shares', 'public.share_comments', 'public.class_posts', 'public.rooms', 'public.room_members']) as x;
select t.ok(has_table_privilege('authenticated', x, 'select'), 'authenticated can select ' || x)
from unnest(array['public.shares', 'public.share_comments', 'public.class_posts', 'public.rooms', 'public.room_members']) as x;
select t.ok(not has_table_privilege('authenticated', x, 'insert') and not has_table_privilege('authenticated', x, 'update')
        and not has_table_privilege('authenticated', x, 'delete'), 'authenticated cannot write ' || x)
from unnest(array['public.shares', 'public.share_comments', 'public.class_posts', 'public.rooms', 'public.room_members']) as x;

select t.ok(has_function_privilege('authenticated', f, 'execute'), 'authenticated may execute ' || f)
from unnest(array['private.is_room_member(uuid)', 'private.owns_share(uuid)', 'private.room_topic_allowed(text)']) as f;
select t.ok(not has_function_privilege(r, f, 'execute'), r || ' may not execute ' || f)
from unnest(array['anon', 'service_role']) as r,
     unnest(array['private.is_room_member(uuid)', 'private.owns_share(uuid)', 'private.room_topic_allowed(text)']) as f;
select t.ok(not has_function_privilege(r, 'private.shares_immutable()', 'execute'), 'shares_immutable not executable by ' || r)
from unnest(array['anon', 'authenticated', 'service_role']) as r;
select t.ok(p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""'], p.proname || ' is stable, security definer, search_path empty')
from pg_proc p where p.proname in ('is_room_member', 'owns_share', 'room_topic_allowed');

-- the two Realtime policies exist, for authenticated only, one per direction
select t.eq((select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages'), 2, 'realtime.messages has exactly our two policies');
select t.same((select cmd from pg_policies where policyname = 'room_members_receive' and tablename = 'messages'), 'SELECT', 'receive policy is for select');
select t.same((select cmd from pg_policies where policyname = 'room_members_send' and tablename = 'messages'), 'INSERT', 'send policy is for insert');
select t.ok((select roles = array['authenticated']::name[] from pg_policies where policyname = 'room_members_receive'), 'receive policy is to authenticated only');
select t.ok((select roles = array['authenticated']::name[] from pg_policies where policyname = 'room_members_send'), 'send policy is to authenticated only');
select t.ok((select relrowsecurity from pg_class where oid = 'realtime.messages'::regclass), 'realtime.messages RLS is on');
-- the stub grants anon access to realtime.messages, so the denials below come from the policies
select t.ok(has_table_privilege('anon', 'realtime.messages', 'select') and has_table_privilege('anon', 'realtime.messages', 'insert'),
            'stub: anon holds grants, so only RLS can deny it');

-- ---------------------------------------------------------------------------
-- 1. Fixtures (users and classes are idempotent: the core tests seed them too)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  (t.alice(), 'alice@example.com', '{"name": "Alice A"}'),
  (t.bob(),   'bob@example.com',   '{}'),
  (t.carol(), 'carol@example.com', '{"name": "   "}'),
  (t.dave(),  'dave@example.com',  '{"name": "Dave D"}'),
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

select t.eq(t.rows($q$insert into public.shares (id, token, owner_id, kind, title, payload) values
  (t.s1(), 'AAAAAAAAAAAAAAAAAAAAAA', t.alice(), 'circuit', 'Alice Bell state', '{"columns": []}'),
  (t.s2(), 'BBBBBBBBBBBBBBBBBBBBBB', t.bob(), 'code', null, '{"source": "print(1)"}')$q$), 2, 'service_role inserts shares');

select t.eq(t.rows($q$insert into public.share_comments (share_id, author_id, body, anchor) values
  (t.s1(), t.bob(),   'Nice entangler', '{"column": 2, "wire": 0}'),
  (t.s1(), t.alice(), 'Thanks', null),
  (t.s2(), t.carol(), 'Why print?', null)$q$), 3, 'service_role inserts share_comments');

select t.eq(t.rows($q$insert into public.class_posts (class_id, author_id, kind, title, body, share_id, challenge_id) values
  (t.c1(), t.t1(), 'circuit', 'Look at this', 'Discuss', t.s1(), null),
  (t.c1(), t.t1(), 'challenge', 'Bell state', null, null, 'bell-state'),
  (t.c2(), t.t2(), 'note', 'Welcome', 'Hello class two', null, null)$q$), 3, 'service_role inserts class_posts');

select t.eq(t.rows($q$insert into public.rooms (id, owner_id, title, invite_code, snapshot, snapshot_seq, snapshot_updated_at) values
  (t.r1(), t.alice(), 'Alice room', 'KKKKKKKK', '\x010203', 5, now()),
  (t.r2(), t.carol(), 'Carol room', 'LLLLLLLL', null, default, null)$q$), 2, 'service_role inserts rooms');

select t.eq(t.rows($q$insert into public.room_members (room_id, user_id, role) values
  (t.r1(), t.alice(), 'owner'), (t.r1(), t.bob(), 'editor'), (t.r2(), t.carol(), 'owner')$q$), 3, 'service_role inserts room_members');
commit;

-- realtime.messages rows for room one (superuser). The receive policy looks at the joined topic.
insert into realtime.messages (topic, extension, event, payload, private) values
  ('room:00000000-0000-0000-0000-0000000000d1', 'broadcast', 'edit', '{}', true),
  ('room:00000000-0000-0000-0000-0000000000d1', 'presence', 'sync', '{}', true),
  ('room:00000000-0000-0000-0000-0000000000d1', 'postgres_changes', 'insert', '{}', true);

-- ---------------------------------------------------------------------------
-- 3. Each user sees only what the policies allow
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice: owns share one, room one owner, member of class one
select t.eq(t.count('select 1 from public.shares'), 1, 'alice: shares total');
select t.eq(t.count('select 1 from public.shares where owner_id <> t.alice()'), 0, 'alice: no foreign shares');
select t.eq(t.count('select 1 from public.share_comments'), 2, 'alice: comments on her share (both) and nothing on others');
select t.eq(t.count('select 1 from public.share_comments where share_id = t.s2()'), 0, 'alice: no comments on bob share');
select t.eq(t.count('select 1 from public.class_posts'), 2, 'alice: posts of her class');
select t.eq(t.count('select 1 from public.class_posts where class_id = t.c2()'), 0, 'alice: no posts of class two');
select t.eq(t.count('select 1 from public.rooms'), 1, 'alice: rooms total');
select t.eq(t.count('select 1 from public.rooms where id = t.r2()'), 0, 'alice: cannot see room two');
select t.eq(t.count('select 1 from public.room_members'), 2, 'alice: roster of her room');
select t.eq(t.count('select 1 from public.room_members where room_id = t.r2()'), 0, 'alice: no roster of room two');
select t.ok((select snapshot = '\x010203' and snapshot_seq = 5 from public.rooms where id = t.r1()), 'alice: reads the room snapshot');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';   -- bob: owns share two, commented on share one, editor of room one, class two
select t.eq(t.count('select 1 from public.shares'), 1, 'bob: shares total');
select t.same((select token from public.shares), 'BBBBBBBBBBBBBBBBBBBBBB', 'bob: it is his share');
select t.eq(t.count('select 1 from public.share_comments'), 2, 'bob: his own comment on share one, and the comment on his share');
select t.eq(t.count('select 1 from public.share_comments where body = $$Thanks$$'), 0, 'bob: not the share owner reply on a share he does not own');
select t.eq(t.count('select 1 from public.class_posts'), 1, 'bob: posts of class two');
select t.same((select title from public.class_posts), 'Welcome', 'bob: it is the class two note');
select t.eq(t.count('select 1 from public.rooms'), 1, 'bob: editor sees room one');
select t.eq(t.count('select 1 from public.room_members'), 2, 'bob: roster of room one');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';   -- carol: commented on share two, owns room two, no class
select t.eq(t.count('select 1 from public.shares'), 0, 'carol: no shares');
select t.eq(t.count('select 1 from public.share_comments'), 1, 'carol: only her own comment');
select t.eq(t.count('select 1 from public.class_posts'), 0, 'carol: no class, no posts');
select t.eq(t.count('select 1 from public.rooms'), 1, 'carol: room two only');
select t.eq(t.count('select 1 from public.room_members'), 1, 'carol: roster of room two only');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';   -- dave: nothing
select t.eq(t.count('select 1 from public.shares'), 0, 'dave: no shares');
select t.eq(t.count('select 1 from public.share_comments'), 0, 'dave: no comments');
select t.eq(t.count('select 1 from public.class_posts'), 0, 'dave: no posts');
select t.eq(t.count('select 1 from public.rooms'), 0, 'dave: no rooms');
select t.eq(t.count('select 1 from public.room_members'), 0, 'dave: no room members');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';   -- teacher one: posts to class one
select t.eq(t.count('select 1 from public.class_posts'), 2, 'teacher one: posts of the class she owns');
select t.eq(t.count('select 1 from public.class_posts where class_id = t.c2()'), 0, 'teacher one: none of class two');
select t.eq(t.count('select 1 from public.shares'), 0, 'teacher one: cannot read learner shares through the class post');
select t.eq(t.count('select 1 from public.rooms'), 0, 'teacher one: no rooms');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';   -- teacher two
select t.eq(t.count('select 1 from public.class_posts'), 1, 'teacher two: posts of class two');
select t.eq(t.count('select 1 from public.class_posts where class_id = t.c1()'), 0, 'teacher two: none of class one');
rollback;

-- a learner who leaves the class stops seeing its posts
begin;
set local role service_role;
delete from public.class_members where class_id = t.c1() and user_id = t.alice();
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.eq(t.count('select 1 from public.class_posts'), 0, 'alice: no posts after leaving the class');
rollback;

begin;
set local role anon;
select t.hidden('select 1 from public.shares', 'anon reads shares');
select t.hidden('select 1 from public.share_comments', 'anon reads share_comments');
select t.hidden('select 1 from public.class_posts', 'anon reads class_posts');
select t.hidden('select 1 from public.rooms', 'anon reads rooms');
select t.hidden('select 1 from public.room_members', 'anon reads room_members');
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('CCCCCCCCCCCCCCCCCCCCCC', t.alice(), 'circuit', '{}')$q$, '42501', 'anon inserts a share');
rollback;

-- ---------------------------------------------------------------------------
-- 4. Authenticated users cannot write any collaboration table
-- ---------------------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice, owner of share one and room one
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('CCCCCCCCCCCCCCCCCCCCCC', t.alice(), 'circuit', '{}')$q$, '42501', 'insert own share');
select t.raises($q$update public.shares set title = 'x' where id = t.s1()$q$, '42501', 'update own share');
select t.raises($q$update public.shares set revoked_at = now() where id = t.s1()$q$, '42501', 'revoke own share through the API');
select t.raises($q$delete from public.shares where id = t.s1()$q$, '42501', 'delete own share');
select t.raises($q$insert into public.share_comments (share_id, author_id, body) values (t.s1(), t.alice(), 'x')$q$, '42501', 'insert comment');
select t.raises($q$update public.share_comments set deleted_at = now()$q$, '42501', 'update comment');
select t.raises($q$delete from public.share_comments$q$, '42501', 'delete comment');
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title) values (t.c1(), t.alice(), 'note', 'x')$q$, '42501', 'insert class post');
select t.raises($q$delete from public.class_posts$q$, '42501', 'delete class post');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), 'x', 'MMMMMMMM')$q$, '42501', 'insert room');
select t.raises($q$update public.rooms set snapshot = '\x00' where id = t.r1()$q$, '42501', 'write a snapshot through the API');
select t.raises($q$delete from public.rooms where id = t.r1()$q$, '42501', 'delete room');
select t.raises($q$insert into public.room_members (room_id, user_id, role) values (t.r1(), t.carol(), 'editor')$q$, '42501', 'add herself or a friend to a room');
select t.raises($q$update public.room_members set role = 'owner'$q$, '42501', 'promote a member');
select t.raises($q$delete from public.room_members where user_id = t.bob()$q$, '42501', 'remove a member through the API');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';   -- an instructor cannot post through the API either
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title) values (t.c1(), t.t1(), 'note', 'x')$q$, '42501', 'instructor inserts class post');
rollback;

-- ---------------------------------------------------------------------------
-- 5. Realtime: who may receive and send on `room:<id>`
-- ---------------------------------------------------------------------------
-- members receive broadcast and presence, never other extensions
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice, owner of room one
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 2, 'owner receives broadcast and presence on her room, not postgres_changes');
select t.eq(t.count($q$select 1 from realtime.messages where extension = 'postgres_changes'$q$), 0, 'owner does not receive postgres_changes');
select t.eq(t.count($q$select 1 from realtime.messages where extension = 'broadcast'$q$), 1, 'owner receives broadcast');
select t.eq(t.count($q$select 1 from realtime.messages where extension = 'presence'$q$), 1, 'owner receives presence');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';   -- bob, editor of room one
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 2, 'editor receives broadcast and presence');
rollback;

-- non-members
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';   -- carol: member of room two only
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 0, 'a member of another room receives nothing on room one');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';   -- dave: member of nothing
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 0, 'a user with no rooms receives nothing on room one');
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d2'), 0, 'a user with no rooms receives nothing on room two');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';   -- an instructor is not a room member
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 0, 'an instructor receives nothing on a learner room');
rollback;

-- anon (has the grant in the stub, so this is the policy denying)
begin;
set local role anon;
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 0, 'anon receives nothing');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 0, 'anon sends nothing');
rollback;

-- a signed-in user whose token carries no sub claim at all
begin;
set local role authenticated;
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 0, 'authenticated without a sub claim receives nothing');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 0, 'authenticated without a sub claim sends nothing');
rollback;

-- removed members lose access at once (the policy reads room_members on every check)
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';   -- bob
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 2, 'bob receives before removal');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 1, 'bob sends before removal');
reset role;
delete from public.room_members where room_id = t.r1() and user_id = t.bob();
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 0, 'removed member receives nothing');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 0, 'removed member sends nothing');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'presence'), 0, 'removed member cannot track presence');
rollback;

-- a deleted room admits nobody, owner included
begin;
reset role;
delete from public.rooms where id = t.r1();
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 0, 'nobody receives on a deleted room');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 0, 'nobody sends on a deleted room');
rollback;

-- sending: broadcast and presence for members only
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 1, 'owner sends broadcast');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'presence'), 1, 'owner tracks presence');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'postgres_changes'), 0, 'owner cannot send postgres_changes');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'system'), 0, 'owner cannot send system');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', ''), 0, 'empty extension is refused');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'Broadcast'), 0, 'extension match is exact');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d2', 'broadcast'), 0, 'owner of room one cannot send on room two');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';   -- bob, editor
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 1, 'editor sends broadcast');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'presence'), 1, 'editor tracks presence');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d2', 'broadcast'), 0, 'editor cannot send on a room he is not in');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';   -- carol
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 0, 'non-member cannot send broadcast on room one');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'presence'), 0, 'non-member cannot track presence on room one');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d2', 'broadcast'), 1, 'carol sends on her own room');
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';   -- dave
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 0, 'a user with no rooms cannot send');
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d2', 'presence'), 0, 'a user with no rooms cannot track presence');
rollback;

-- malformed topics: a member is refused on every one, with the same member allowed on the right one
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';   -- alice
select t.eq(t.recv('room:00000000-0000-0000-0000-0000000000d1'), 2, 'control: the exact topic works');
select t.eq(t.recv(x), 0, 'receive on malformed topic [' || coalesce(x, 'null') || ']')
from unnest(array[
  null, '', 'room', 'room:', 'room:not-a-uuid', 'room:1', 'lobby', 'lobby:00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000d1', 'ROOM:00000000-0000-0000-0000-0000000000d1', 'Room:00000000-0000-0000-0000-0000000000d1',
  'room:00000000-0000-0000-0000-0000000000D1', ' room:00000000-0000-0000-0000-0000000000d1', 'room: 00000000-0000-0000-0000-0000000000d1',
  'room:00000000-0000-0000-0000-0000000000d1 ', 'room:00000000-0000-0000-0000-0000000000d1:extra', 'room:00000000-0000-0000-0000-0000000000d1/x',
  'room:00000000-0000-0000-0000-0000000000d1%', 'room:00000000-0000-0000-0000-0000000000d', 'room:00000000-0000-0000-0000-0000000000d11',
  'room:00000000000000000000000000d1', 'room:{00000000-0000-0000-0000-0000000000d1}', 'room:00000000-0000-0000-0000-0000000000g1',
  'room:room:00000000-0000-0000-0000-0000000000d1', 'room:00000000-0000-0000-0000-0000000000d1' || E'\n', E'room:00000000-0000-0000-0000-0000000000d1\nroom:00000000-0000-0000-0000-0000000000d2',
  'room:00000000-0000-0000-0000-0000000000d1''; select 1', 'room:%', 'room:_', 'room:00000000-0000-0000-0000-0000000000d9'
]) as x;
select t.eq(t.send(x, 'broadcast'), 0, 'send on malformed topic [' || coalesce(x, 'null') || ']')
from unnest(array[
  null, '', 'room', 'room:', 'room:not-a-uuid', 'lobby:00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000d1', 'ROOM:00000000-0000-0000-0000-0000000000d1', 'room:00000000-0000-0000-0000-0000000000D1',
  'room:00000000-0000-0000-0000-0000000000d1:extra', 'room:00000000-0000-0000-0000-0000000000d1 ', 'room:00000000-0000-0000-0000-0000000000d1' || E'\n',
  'room:00000000000000000000000000d1', 'room:%', 'room:00000000-0000-0000-0000-0000000000d9'
]) as x;
select t.eq(t.send('room:00000000-0000-0000-0000-0000000000d1', 'broadcast'), 1, 'control: the exact topic still sends');
rollback;

-- the helper itself: false, never an error, on any input
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.ok(private.room_topic_allowed('room:00000000-0000-0000-0000-0000000000d1'), 'room_topic_allowed: member and exact topic');
select t.ok(not private.room_topic_allowed('room:00000000-0000-0000-0000-0000000000d2'), 'room_topic_allowed: other room');
select t.ok(not private.room_topic_allowed(null), 'room_topic_allowed: null is false, not null');
select t.ok(not private.room_topic_allowed('room:zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz'), 'room_topic_allowed: no cast error on a bad uuid');
select t.ok(private.is_room_member(t.r1()) and not private.is_room_member(t.r2()), 'is_room_member');
select t.ok(private.owns_share(t.s1()) and not private.owns_share(t.s2()), 'owns_share');
rollback;

begin;
set local role anon;
select t.raises($q$select private.room_topic_allowed('room:00000000-0000-0000-0000-0000000000d1')$q$, '42501', 'anon cannot call room_topic_allowed');
rollback;

-- ---------------------------------------------------------------------------
-- 6. Constraints, defaults, triggers, cascades (service_role)
-- ---------------------------------------------------------------------------
begin;
set local role service_role;
-- shares
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('AAAAAAAAAAAAAAAAAAAAA', t.alice(), 'circuit', '{}')$q$, '23514', 'token of 21 chars');
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('AAAAAAAAAAAAAAAAAAAAAAA', t.alice(), 'circuit', '{}')$q$, '23514', 'token of 23 chars');
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('AAAAAAAAAAAAAAAAAAAAA+', t.alice(), 'circuit', '{}')$q$, '23514', 'token with +');
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('AAAAAAAAAAAAAAAAAAAAA ', t.alice(), 'circuit', '{}')$q$, '23514', 'token with a space');
select t.eq(t.rows($q$insert into public.shares (token, owner_id, kind, payload) values ('a-_Z09a-_Z09a-_Z09a-_Z', t.alice(), 'circuit', '{}')$q$), 1, 'url-safe token alphabet');
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('AAAAAAAAAAAAAAAAAAAAAA', t.alice(), 'circuit', '{}')$q$, '23505', 'token is unique');
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('CCCCCCCCCCCCCCCCCCCCCC', t.alice(), 'notebook', '{}')$q$, '23514', 'share kind list');
select t.raises($q$insert into public.shares (token, owner_id, kind, title, payload) values ('CCCCCCCCCCCCCCCCCCCCCC', t.alice(), 'circuit', repeat('t', 121), '{}')$q$, '23514', 'title over 120');
select t.eq(t.rows($q$insert into public.shares (token, owner_id, kind, title, payload) values ('DDDDDDDDDDDDDDDDDDDDDD', t.alice(), 'circuit', repeat('t', 120), '{}')$q$), 1, 'title of exactly 120');
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('EEEEEEEEEEEEEEEEEEEEEE', t.alice(), 'circuit', to_jsonb(repeat('x', 200000)))$q$, '23514', 'payload over 200000 bytes');
select t.eq(t.rows($q$insert into public.shares (token, owner_id, kind, payload) values ('EEEEEEEEEEEEEEEEEEEEEE', t.alice(), 'circuit', to_jsonb(repeat('x', 199990)))$q$), 1, 'payload just under 200000 bytes');
select t.raises($q$insert into public.shares (token, owner_id, kind) values ('FFFFFFFFFFFFFFFFFFFFFF', t.alice(), 'circuit')$q$, '23502', 'payload is required');
select t.raises($q$insert into public.shares (token, owner_id, kind, payload) values ('FFFFFFFFFFFFFFFFFFFFFF', '00000000-0000-0000-0000-00000000dead', 'circuit', '{}')$q$, '23503', 'share needs a profile');
select t.ok((select revoked_at is null and created_at is not null and title is null from public.shares where id = t.s2()), 'share defaults');
-- shares: only title and revoked_at may change
select t.eq(t.rows($q$update public.shares set title = 'Renamed' where id = t.s1()$q$), 1, 'title can change');
select t.eq(t.rows($q$update public.shares set revoked_at = now() where id = t.s1()$q$), 1, 'a share can be revoked');
select t.eq(t.rows($q$update public.shares set revoked_at = null where id = t.s1()$q$), 1, 'a share can be restored');
select t.eq(t.rows($q$update public.shares set title = null, revoked_at = now() where id = t.s1()$q$), 1, 'title and revoked_at change together');
select t.raises($q$update public.shares set payload = '{"columns": [1]}' where id = t.s1()$q$, '55000', 'payload is frozen');
select t.raises($q$update public.shares set token = 'ZZZZZZZZZZZZZZZZZZZZZZ' where id = t.s1()$q$, '55000', 'token is frozen');
select t.raises($q$update public.shares set owner_id = t.bob() where id = t.s1()$q$, '55000', 'owner is frozen');
select t.raises($q$update public.shares set kind = 'code' where id = t.s1()$q$, '55000', 'kind is frozen');
select t.raises($q$update public.shares set created_at = now() where id = t.s1()$q$, '55000', 'created_at is frozen');
select t.raises($q$update public.shares set id = gen_random_uuid() where id = t.s1()$q$, '55000', 'id is frozen');
select t.raises($q$update public.shares set title = 'ok', payload = '{}' where id = t.s1()$q$, '55000', 'a legal change cannot carry an illegal one');
select t.eq(t.rows($q$update public.shares set payload = payload where id = t.s1()$q$), 1, 'writing the same payload back is not a change');
-- share_comments
select t.raises($q$insert into public.share_comments (share_id, author_id, body) values (t.s1(), t.bob(), '')$q$, '23514', 'empty comment');
select t.raises($q$insert into public.share_comments (share_id, author_id, body) values (t.s1(), t.bob(), repeat('c', 2001))$q$, '23514', 'comment over 2000');
select t.eq(t.rows($q$insert into public.share_comments (share_id, author_id, body) values (t.s1(), t.bob(), repeat('c', 2000))$q$), 1, 'comment of exactly 2000');
select t.raises($q$insert into public.share_comments (share_id, author_id, body) values ('00000000-0000-0000-0000-00000000dead', t.bob(), 'x')$q$, '23503', 'comment needs a share');
select t.raises($q$insert into public.share_comments (share_id, author_id, body) values (t.s1(), '00000000-0000-0000-0000-00000000dead', 'x')$q$, '23503', 'comment needs an author profile');
select t.eq(t.rows($q$update public.share_comments set deleted_at = now() where author_id = t.carol()$q$), 1, 'a comment can be soft-deleted');
-- class_posts
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title) values (t.c1(), t.t1(), 'poll', 'x')$q$, '23514', 'post kind list');
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title) values (t.c1(), t.t1(), 'note', '')$q$, '23514', 'empty post title');
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title) values (t.c1(), t.t1(), 'note', repeat('t', 121))$q$, '23514', 'post title over 120');
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title, body) values (t.c1(), t.t1(), 'note', 'x', repeat('b', 4001))$q$, '23514', 'post body over 4000');
select t.eq(t.rows($q$insert into public.class_posts (class_id, author_id, kind, title, body) values (t.c1(), t.t1(), 'note', 'x', repeat('b', 4000))$q$), 1, 'post body of exactly 4000');
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title) values (t.c1(), t.t1(), 'challenge', 'x')$q$, '23514', 'challenge post without challenge_id');
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title, challenge_id) values (t.c1(), t.t1(), 'challenge', 'x', repeat('c', 65))$q$, '23514', 'challenge_id over 64');
select t.eq(t.rows($q$insert into public.class_posts (class_id, author_id, kind, title, challenge_id) values (t.c1(), t.t1(), 'challenge', 'x', repeat('c', 64))$q$), 1, 'challenge_id of exactly 64');
select t.eq(t.rows($q$insert into public.class_posts (class_id, author_id, kind, title) values (t.c1(), t.t1(), 'circuit', 'no snapshot attached')$q$), 1, 'a circuit post needs no challenge_id');
select t.raises($q$insert into public.class_posts (class_id, author_id, kind, title) values ('00000000-0000-0000-0000-00000000dead', t.t1(), 'note', 'x')$q$, '23503', 'post needs a class');
-- rooms
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), '', 'NNNNNNNN')$q$, '23514', 'empty room title');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), repeat('t', 121), 'NNNNNNNN')$q$, '23514', 'room title over 120');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), 'x', 'nnnnnnnn')$q$, '23514', 'invite code lower case');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), 'x', 'NNNNNNN')$q$, '23514', 'invite code of 7');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), 'x', 'NNNNNNNNN')$q$, '23514', 'invite code of 9');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), 'x', 'NNNNNNN0')$q$, '23514', 'invite code with 0');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), 'x', 'NNNNNNNO')$q$, '23514', 'invite code with O');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code) values (t.alice(), 'x', 'KKKKKKKK')$q$, '23505', 'invite code is unique');
select t.raises($q$insert into public.rooms (owner_id, title, invite_code, snapshot) values (t.alice(), 'x', 'NNNNNNNN', decode(repeat('00', 524289), 'hex'))$q$, '23514', 'snapshot over 524288 bytes');
select t.eq(t.rows($q$insert into public.rooms (owner_id, title, invite_code, snapshot) values (t.alice(), 'x', 'NNNNNNNN', decode(repeat('00', 524288), 'hex'))$q$), 1, 'snapshot of exactly 524288 bytes');
select t.ok((select snapshot_seq = 0 and snapshot is null and snapshot_updated_at is null from public.rooms where id = t.r2()), 'room defaults');
update public.rooms set updated_at = '2020-01-01' where id = t.r2();
select t.eq(t.rows($q$update public.rooms set snapshot = '\x0a0b', snapshot_seq = 1, snapshot_updated_at = now() where id = t.r2()$q$), 1, 'node writes a snapshot');
select t.ok((select updated_at > '2020-01-02' and snapshot = '\x0a0b' from public.rooms where id = t.r2()), 'rooms updated_at trigger');
-- room_members
select t.raises($q$insert into public.room_members (room_id, user_id, role) values (t.r1(), t.carol(), 'viewer')$q$, '23514', 'room role list');
select t.raises($q$insert into public.room_members (room_id, user_id, role) values (t.r1(), t.alice(), 'editor')$q$, '23505', 'room member primary key');
select t.raises($q$insert into public.room_members (room_id, user_id, role) values ('00000000-0000-0000-0000-00000000dead', t.carol(), 'editor')$q$, '23503', 'member needs a room');
select t.raises($q$insert into public.room_members (room_id, user_id, role) values (t.r1(), '00000000-0000-0000-0000-00000000dead', 'editor')$q$, '23503', 'member needs a profile');
rollback;

-- Cascades (superuser, rolled back)
begin;
delete from public.shares where id = t.s1();
select t.eq((select count(*) from public.share_comments where share_id = t.s1()), 0, 'deleting a share deletes its comments');
select t.eq((select count(*) from public.class_posts where title = 'Look at this'), 1, 'deleting a share keeps the class post');
select t.ok((select share_id is null from public.class_posts where title = 'Look at this'), 'and clears share_id');
rollback;

begin;
delete from public.classes where id = t.c1();
select t.eq((select count(*) from public.class_posts where class_id = t.c1()), 0, 'deleting a class deletes its posts');
select t.eq((select count(*) from public.class_posts where class_id = t.c2()), 1, 'other classes keep theirs');
rollback;

begin;
delete from public.rooms where id = t.r1();
select t.eq((select count(*) from public.room_members where room_id = t.r1()), 0, 'deleting a room deletes its members');
select t.eq((select count(*) from public.room_members where room_id = t.r2()), 1, 'other rooms keep theirs');
rollback;

begin;
delete from auth.users where id = t.alice();
select t.eq((select count(*) from public.shares where owner_id = t.alice()), 0, 'cascade: shares');
select t.eq((select count(*) from public.share_comments where author_id = t.alice()), 0, 'cascade: comments she wrote');
select t.eq((select count(*) from public.share_comments where share_id = t.s1()), 0, 'cascade: comments on her shares');
select t.eq((select count(*) from public.rooms where owner_id = t.alice()), 0, 'cascade: rooms she owns');
select t.eq((select count(*) from public.room_members where user_id = t.alice()), 0, 'cascade: room membership');
select t.eq((select count(*) from public.room_members where room_id = t.r1()), 0, 'cascade: members of the room she owned');
select t.eq((select count(*) from public.rooms where id = t.r2()), 1, 'other rooms survive');
rollback;

-- Leave the stub's message table as found.
delete from realtime.messages;

\o
\echo rls tests (collaboration) passed
\endif
