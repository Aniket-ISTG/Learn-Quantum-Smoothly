-- Learning core: profiles, lesson progress, quiz attempts, challenge submissions, classes.
-- Written by an agent, applied by a human only (`supabase db push`) after reading it.
-- Reverse with supabase/rollback/20261210120000_learning_core.down.sql (kept outside
-- migrations/ so the CLI never runs it).
--
-- Access model: the browser uses Supabase for auth only. node-backend reads and writes
-- through the service role, which bypasses RLS. The policies below are the second line of
-- defence for anyone holding a user JWT and the anon key.

begin;

-- Helpers live in a schema that is not exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  role text not null default 'learner' check (role in ('learner', 'instructor')),
  created_at timestamptz not null default now()
);

create table public.lesson_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id text not null
    check (char_length(lesson_id) <= 120)
    check (lesson_id ~ '^(qubits|gates|superposition|entanglement|measurement|deutsch-jozsa|bernstein-vazirani|grover|qft|qpe|qaoa|vqe)/[a-z0-9]+(-[a-z0-9]+)*$'),
  module_id text not null
    check (module_id in ('qubits', 'gates', 'superposition', 'entanglement', 'measurement', 'deutsch-jozsa', 'bernstein-vazirani', 'grover', 'qft', 'qpe', 'qaoa', 'vqe')),
  status text not null check (status in ('started', 'completed')),
  time_spent_s integer not null default 0 check (time_spent_s >= 0),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id),
  -- the lesson id is `<moduleId>/<slug>`, so the two columns must agree
  check (split_part(lesson_id, '/', 1) = module_id)
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  quiz_id text not null,
  module_id text not null
    check (module_id in ('qubits', 'gates', 'superposition', 'entanglement', 'measurement', 'deutsch-jozsa', 'bernstein-vazirani', 'grover', 'qft', 'qpe', 'qaoa', 'vqe')),
  score numeric(5, 4) not null check (score >= 0 and score <= 1),
  correct integer not null check (correct >= 0),
  total integer not null check (total >= 1),
  answers jsonb not null,
  results jsonb not null,
  grader_version text not null,
  created_at timestamptz not null default now(),
  check (correct <= total)
);
create index quiz_attempts_user_created_idx on public.quiz_attempts (user_id, created_at desc);

create table public.challenge_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_id text not null,
  module_id text not null
    check (module_id in ('qubits', 'gates', 'superposition', 'entanglement', 'measurement', 'deutsch-jozsa', 'bernstein-vazirani', 'grover', 'qft', 'qpe', 'qaoa', 'vqe')),
  kind text not null check (kind in ('circuit', 'code')),
  framework text check (framework in ('qiskit', 'pennylane', 'cirq')),
  source_hash text not null,
  submission jsonb not null,
  passed boolean not null,
  score numeric(5, 4) not null check (score >= 0 and score <= 1),
  cases jsonb not null,
  grader_version text not null,
  versions jsonb,
  created_at timestamptz not null default now(),
  -- a framework is recorded for code submissions only
  check ((kind = 'code') = (framework is not null))
);
create index challenge_submissions_user_created_idx on public.challenge_submissions (user_id, created_at desc);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  instructor_id uuid not null references public.profiles (id) on delete cascade,
  -- 8 chars from the alphabet node-backend draws from (no 0 O 1 I)
  join_code text not null unique check (join_code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'),
  created_at timestamptz not null default now()
);
create index classes_instructor_idx on public.classes (instructor_id);

create table public.class_members (
  class_id uuid not null references public.classes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);
-- the primary key leads with class_id, so policies and joins on user_id need their own index
create index class_members_user_idx on public.class_members (user_id);

-- ---------------------------------------------------------------------------
-- Functions and triggers
-- ---------------------------------------------------------------------------

create function private.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger lesson_progress_touch_updated_at
  before update on public.lesson_progress
  for each row execute function private.touch_updated_at();

-- A profile row for every new auth user. Name: raw_user_meta_data->>'name', else the
-- email local part. Role is always the default ('learner').
create function private.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), '')
      ),
      80
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Backfill users that exist already (same naming rule as the trigger).
insert into public.profiles (id, display_name)
select
  u.id,
  left(
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), '')
    ),
    80
  )
from auth.users u
on conflict (id) do nothing;

-- Policy helpers. SECURITY DEFINER so a policy on one table can read another table
-- without re-entering that table's policies (which would fail with 42P17).
create function private.is_instructor() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'instructor'
  );
$$;

create function private.owns_class(cid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.id = cid and c.instructor_id = (select auth.uid())
  );
$$;

create function private.is_member(cid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.class_members m
    where m.class_id = cid and m.user_id = (select auth.uid())
  );
$$;

-- True when the caller is the instructor of a class that `learner` belongs to.
create function private.teaches(learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_members m
    join public.classes c on c.id = m.class_id
    where m.user_id = learner and c.instructor_id = (select auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- Grants (policies never remove grants, so start from nothing)
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.lesson_progress, public.quiz_attempts,
  public.challenge_submissions, public.classes, public.class_members
  from anon, authenticated;

grant select on public.profiles, public.lesson_progress, public.quiz_attempts,
  public.challenge_submissions, public.classes, public.class_members
  to authenticated;
grant insert, update on public.lesson_progress to authenticated;
grant update (display_name) on public.profiles to authenticated;   -- role is never self-service
grant insert, update, delete on public.classes to authenticated;
grant delete on public.class_members to authenticated;

-- node-backend writes with the service role (it bypasses RLS but still needs table grants).
grant all on public.profiles, public.lesson_progress, public.quiz_attempts,
  public.challenge_submissions, public.classes, public.class_members
  to service_role;

revoke all on function private.touch_updated_at() from public, anon, authenticated, service_role;
revoke all on function private.handle_new_user() from public, anon, authenticated, service_role;
revoke all on function private.is_instructor() from public, anon, authenticated, service_role;
revoke all on function private.owns_class(uuid) from public, anon, authenticated, service_role;
revoke all on function private.is_member(uuid) from public, anon, authenticated, service_role;
revoke all on function private.teaches(uuid) from public, anon, authenticated, service_role;
grant execute on function private.is_instructor() to authenticated;
grant execute on function private.owns_class(uuid) to authenticated;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.teaches(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.challenge_submissions enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;

-- profiles: own row, or a learner in a class I teach. Update own (display_name only, by grant).
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.teaches(id)));
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- lesson_progress: read own or taught; write own.
create policy lesson_progress_select on public.lesson_progress
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.teaches(user_id)));
create policy lesson_progress_insert on public.lesson_progress
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy lesson_progress_update on public.lesson_progress
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- quiz_attempts, challenge_submissions: read own or taught. No write policy and no write
-- grant: only the service role (node-backend, after grading) writes.
create policy quiz_attempts_select on public.quiz_attempts
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.teaches(user_id)));
create policy challenge_submissions_select on public.challenge_submissions
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.teaches(user_id)));

-- classes: owner or member reads; only instructors create; owner changes or deletes.
create policy classes_select on public.classes
  for select to authenticated
  using (instructor_id = (select auth.uid()) or (select private.is_member(id)));
create policy classes_insert on public.classes
  for insert to authenticated
  with check (instructor_id = (select auth.uid()) and (select private.is_instructor()));
create policy classes_update on public.classes
  for update to authenticated
  using (instructor_id = (select auth.uid()))
  with check (instructor_id = (select auth.uid()));
create policy classes_delete on public.classes
  for delete to authenticated
  using (instructor_id = (select auth.uid()));

-- class_members: see own membership, or every member of a class I own. Leave, or be removed
-- by the owner. No insert policy: node-backend joins with the service role after checking
-- the join code.
create policy class_members_select on public.class_members
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.owns_class(class_id)));
create policy class_members_delete on public.class_members
  for delete to authenticated
  using (user_id = (select auth.uid()) or (select private.owns_class(class_id)));

commit;

-- ---------------------------------------------------------------------------
-- Human step, run by hand after reviewing (never by an agent or the CLI):
-- promote a user to instructor. Replace the email, run in the SQL editor.
--
--   update public.profiles
--   set role = 'instructor'
--   where id = (select id from auth.users where email = 'instructor@example.com');
-- ---------------------------------------------------------------------------
