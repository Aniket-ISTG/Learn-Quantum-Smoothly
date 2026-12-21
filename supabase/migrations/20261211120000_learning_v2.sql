-- Learning v2 (run 04): learner settings, spaced-review state and events, practice sets,
-- study plans, qbraid job counter, and two integrity fixes for lesson_progress.
-- Written by an agent, applied by a human only (`supabase db push`) after reading it.
-- Reverse with supabase/rollback/20261211120000_learning_v2.down.sql (kept outside
-- migrations/ so the CLI never runs it).
-- Needs 20261210120000_learning_core.sql (profiles, quiz_attempts, lesson_progress,
-- private.touch_updated_at, private.teaches).
--
-- Access model is the same as the core migration: node-backend writes with the service role;
-- the policies are the second line of defence for a user JWT plus the anon key.
--
-- Two changes to existing behaviour (findings b03-A2, b03-A3):
--   * authenticated can no longer insert or update lesson_progress. Progress is written
--     through node-backend only, which calls record_lesson_progress() below.
--   * record_lesson_progress() replaces select-then-upsert in node, so two overlapping
--     calls cannot overwrite 'completed' with 'started' or lose time.

begin;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.learner_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  goal text check (char_length(goal) <= 500),
  daily_goal smallint not null default 2 check (daily_goal between 1 and 10),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  ket_quiet boolean not null default false,
  updated_at timestamptz not null default now()
);

create trigger learner_settings_touch_updated_at
  before update on public.learner_settings
  for each row execute function private.touch_updated_at();

-- One row per (learner, concept): where the concept sits in the 1/3/7 day review ladder.
create table public.concept_review_state (
  user_id uuid not null references public.profiles (id) on delete cascade,
  concept_id text not null
    check (char_length(concept_id) <= 48)
    check (concept_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  box smallint not null default 0 check (box between 0 and 3),
  due_at timestamptz,
  last_correct boolean,
  last_reviewed_at timestamptz,
  consecutive_correct integer not null default 0 check (consecutive_correct >= 0),
  lapses integer not null default 0 check (lapses >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, concept_id)
);
create index concept_review_state_user_due_idx on public.concept_review_state (user_id, due_at);

-- Append-only log behind the skill map and the retention metric. Rows are never edited.
create table public.review_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  concept_id text not null
    check (char_length(concept_id) <= 48)
    check (concept_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  question_key text not null check (char_length(question_key) between 1 and 80),
  source text not null check (source in ('quiz', 'practice', 'review', 'challenge')),
  source_id uuid,
  correct boolean not null,
  box_before smallint not null check (box_before between 0 and 3),
  box_after smallint not null check (box_after between 0 and 3),
  due_at_before timestamptz,
  answered_at timestamptz not null default now()
);
create index review_events_user_answered_idx on public.review_events (user_id, answered_at desc);
create index review_events_user_concept_idx on public.review_events (user_id, concept_id, answered_at);

create function private.reject_update() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only: rows cannot be updated', tg_table_name
    using errcode = '55000';
end;
$$;

create trigger review_events_no_update
  before update on public.review_events
  for each row execute function private.reject_update();

create table public.practice_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('mistakes', 'review')),
  from_attempt_id uuid references public.quiz_attempts (id) on delete set null,
  concept_ids text[] not null check (cardinality(concept_ids) between 1 and 20),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  score numeric(5, 4) check (score >= 0 and score <= 1),
  results jsonb,
  -- completed_at, score and results are all null until the set is completed
  check ((completed_at is null) = (score is null))
);
create index practice_sets_user_created_idx on public.practice_sets (user_id, created_at desc);
-- on delete set null on from_attempt_id scans this column
create index practice_sets_attempt_idx on public.practice_sets (from_attempt_id);

create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  goal text check (char_length(goal) <= 500),
  plan jsonb not null,
  source text not null check (source in ('ai', 'rules')),
  model text check (char_length(model) <= 80),
  created_at timestamptz not null default now()
);
create index study_plans_user_created_idx on public.study_plans (user_id, created_at desc);

-- Daily count of qbraid jobs, kept so the backend can stop at its quota. Service role only.
create table public.qbraid_usage (
  day date primary key,
  jobs integer not null default 0 check (jobs >= 0),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Functions (service role only; they are not part of the browser's API)
-- ---------------------------------------------------------------------------

-- One atomic statement. status stays 'completed' once completed, time adds up,
-- completed_at keeps its first value. Bad lesson ids or statuses fail the table checks.
create function public.record_lesson_progress(
  p_user uuid, p_lesson text, p_status text, p_time integer
) returns public.lesson_progress
language sql
security invoker
set search_path = ''
as $$
  insert into public.lesson_progress as lp
    (user_id, lesson_id, module_id, status, time_spent_s, completed_at)
  values (
    p_user,
    p_lesson,
    split_part(p_lesson, '/', 1),
    p_status,
    greatest(coalesce(p_time, 0), 0),
    case when p_status = 'completed' then now() end
  )
  on conflict (user_id, lesson_id) do update set
    status = case
      when lp.status = 'completed' or excluded.status = 'completed' then 'completed'
      else excluded.status
    end,
    time_spent_s = lp.time_spent_s + excluded.time_spent_s,
    completed_at = coalesce(lp.completed_at, excluded.completed_at)
  returning lp.*;
$$;

-- Counts one job against p_day. True when counted; false when the day is at p_limit
-- already, or p_limit is not positive. The increment and the limit test are one statement.
create function public.bump_qbraid_usage(p_day date, p_limit integer) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  if p_limit is null or p_limit <= 0 then
    return false;
  end if;
  insert into public.qbraid_usage as u (day, jobs)
  values (p_day, 1)
  on conflict (day) do update
    set jobs = u.jobs + 1, updated_at = now()
    where u.jobs < p_limit;
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants (policies never remove grants, so start from nothing)
-- ---------------------------------------------------------------------------

revoke all on public.learner_settings, public.concept_review_state, public.review_events,
  public.practice_sets, public.study_plans, public.qbraid_usage
  from anon, authenticated;

grant select on public.learner_settings, public.concept_review_state, public.review_events,
  public.practice_sets, public.study_plans
  to authenticated;

grant all on public.learner_settings, public.concept_review_state, public.review_events,
  public.practice_sets, public.study_plans, public.qbraid_usage
  to service_role;

-- b03-A3: learners no longer write lesson_progress directly.
revoke insert, update on public.lesson_progress from authenticated;

revoke all on function private.reject_update() from public, anon, authenticated, service_role;

revoke all on function public.record_lesson_progress(uuid, text, text, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.bump_qbraid_usage(date, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.record_lesson_progress(uuid, text, text, integer) to service_role;
grant execute on function public.bump_qbraid_usage(date, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.learner_settings enable row level security;
alter table public.concept_review_state enable row level security;
alter table public.review_events enable row level security;
alter table public.practice_sets enable row level security;
alter table public.study_plans enable row level security;
alter table public.qbraid_usage enable row level security;   -- no policy: service role only

-- b03-A3
drop policy lesson_progress_insert on public.lesson_progress;
drop policy lesson_progress_update on public.lesson_progress;

-- Own rows. No write policy and no write grant: node-backend writes with the service role.
create policy learner_settings_select on public.learner_settings
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy practice_sets_select on public.practice_sets
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy study_plans_select on public.study_plans
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Own rows, or a learner in a class I teach (the instructor review view).
create policy concept_review_state_select on public.concept_review_state
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.teaches(user_id)));
create policy review_events_select on public.review_events
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.teaches(user_id)));

commit;
