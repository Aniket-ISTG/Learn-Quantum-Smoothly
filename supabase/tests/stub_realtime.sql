-- Minimal stand-in for the Supabase Realtime parts that the collaboration migration touches.
-- Loaded only by supabase/tests/run.sh into a throwaway plain-Postgres container.
-- It is NOT a migration and must never be applied to a real project.
--
-- Real Supabase already has RLS enabled on realtime.messages, which is why the migration
-- must never run `alter table realtime.messages enable row level security` (it fails
-- with 42501 and aborts the migration). The stub mirrors that: RLS is on, no policy.
--
-- The stub also grants anon select/insert on purpose. A denied anon test then proves the
-- policies deny, and does not pass merely because a grant is missing.

create schema realtime;

create table realtime.messages (
  id bigserial primary key,
  topic text not null,
  extension text not null,
  event text,
  payload jsonb,
  private boolean not null default false,
  inserted_at timestamptz not null default now()
);
alter table realtime.messages enable row level security;

-- Realtime sets the joined channel's topic for the policy check; the stub reads it from a
-- session setting, so a test picks a channel with `set local realtime.topic = 'room:<id>'`.
create function realtime.topic() returns text
language sql stable
as $$ select nullif(current_setting('realtime.topic', true), '') $$;

grant usage on schema realtime to anon, authenticated, service_role;
grant select, insert on realtime.messages to anon, authenticated;
grant usage on sequence realtime.messages_id_seq to anon, authenticated;
grant execute on function realtime.topic() to anon, authenticated, service_role;
