-- Collaboration (run 04): share links, share comments, class posts, co-editing rooms, and
-- the Realtime authorization policies that limit a room's channel to its members.
-- Written by an agent, applied by a human only (`supabase db push`) after reading it.
-- Reverse with supabase/rollback/20261211130000_collaboration.down.sql (kept outside
-- migrations/ so the CLI never runs it).
-- Needs 20261210120000_learning_core.sql (profiles, classes, private.touch_updated_at,
-- private.is_member, private.owns_class). Independent of learning_v2.
--
-- Access model is the same as the core migration: node-backend writes with the service role
-- (it checks join codes, share tokens and invite codes first). The select policies below are
-- the second line of defence for a user JWT plus the anon key, and the only line for
-- Realtime, which talks to the database as the signed-in user.
--
-- HUMAN, before applying, in the Supabase dashboard:
--   * Realtime settings: turn OFF "Allow public access", so channels must be private.
--   * Read the two realtime.messages policies at the end and compare them with
--     supabase.com/docs/guides/realtime/authorization.
--   * Removing a room member stops new joins at once, but a channel the member already joined
--     stays open until their JWT expires or is refreshed. Keep the JWT lifetime short.

begin;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- A link to a read-only snapshot of a circuit or a piece of code. The token is the secret in
-- the URL; node serves public reads by token with the service role, so no anon policy.
create table public.shares (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{22}$'),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('circuit', 'code')),
  title text check (char_length(title) <= 120),
  payload jsonb not null check (octet_length(payload::text) <= 200000),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index shares_owner_idx on public.shares (owner_id);

-- A snapshot never changes after it is shared; only the title and revocation can.
create function private.shares_immutable() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.token is distinct from old.token
     or new.owner_id is distinct from old.owner_id
     or new.kind is distinct from old.kind
     or new.payload is distinct from old.payload
     or new.created_at is distinct from old.created_at then
    raise exception 'shares: only title and revoked_at can change'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger shares_immutable
  before update on public.shares
  for each row execute function private.shares_immutable();

create table public.share_comments (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references public.shares (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  anchor jsonb,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index share_comments_share_created_idx on public.share_comments (share_id, created_at);
create index share_comments_author_idx on public.share_comments (author_id);

create table public.class_posts (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('circuit', 'challenge', 'note')),
  title text not null check (char_length(title) between 1 and 120),
  body text check (char_length(body) <= 4000),
  share_id uuid references public.shares (id) on delete set null,
  challenge_id text check (char_length(challenge_id) <= 64),
  created_at timestamptz not null default now(),
  check (kind <> 'challenge' or challenge_id is not null)
);
create index class_posts_class_created_idx on public.class_posts (class_id, created_at desc);
create index class_posts_author_idx on public.class_posts (author_id);
-- on delete set null on share_id scans this column
create index class_posts_share_idx on public.class_posts (share_id);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  -- same alphabet as classes.join_code (no 0 O 1 I)
  invite_code text not null unique check (invite_code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'),
  -- Yjs state (Y.encodeStateAsUpdate), at most 512 KiB
  snapshot bytea check (octet_length(snapshot) <= 524288),
  snapshot_seq bigint not null default 0,
  snapshot_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rooms_owner_idx on public.rooms (owner_id);

create trigger rooms_touch_updated_at
  before update on public.rooms
  for each row execute function private.touch_updated_at();

create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'editor')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
-- the primary key leads with room_id; the membership checks filter on user_id
create index room_members_user_idx on public.room_members (user_id);

-- ---------------------------------------------------------------------------
-- Policy helpers (security definer, so a policy can read another table without
-- re-entering that table's policies)
-- ---------------------------------------------------------------------------

create function private.is_room_member(rid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = rid and m.user_id = (select auth.uid())
  );
$$;

create function private.owns_share(sid uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shares s
    where s.id = sid and s.owner_id = (select auth.uid())
  );
$$;

-- True when a Realtime channel topic is `room:<lowercase uuid>` and the caller is a member
-- of that room. CASE keeps the uuid cast from running on a topic that is not shaped like one.
-- Anything else (null, wrong prefix, extra text, upper case) is false.
create function private.room_topic_allowed(topic text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when topic ~ '^room:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.is_room_member(substr(topic, 6)::uuid)
    else false
  end;
$$;

-- ---------------------------------------------------------------------------
-- Grants (policies never remove grants, so start from nothing)
-- ---------------------------------------------------------------------------

revoke all on public.shares, public.share_comments, public.class_posts,
  public.rooms, public.room_members
  from anon, authenticated;

grant select on public.shares, public.share_comments, public.class_posts,
  public.rooms, public.room_members
  to authenticated;

grant all on public.shares, public.share_comments, public.class_posts,
  public.rooms, public.room_members
  to service_role;

revoke all on function private.shares_immutable() from public, anon, authenticated, service_role;
revoke all on function private.is_room_member(uuid) from public, anon, authenticated, service_role;
revoke all on function private.owns_share(uuid) from public, anon, authenticated, service_role;
revoke all on function private.room_topic_allowed(text) from public, anon, authenticated, service_role;
grant execute on function private.is_room_member(uuid) to authenticated;
grant execute on function private.owns_share(uuid) to authenticated;
grant execute on function private.room_topic_allowed(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security (select only; node-backend writes with the service role)
-- ---------------------------------------------------------------------------

alter table public.shares enable row level security;
alter table public.share_comments enable row level security;
alter table public.class_posts enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;

create policy shares_select on public.shares
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- A comment is visible to its author and to the owner of the shared circuit.
create policy share_comments_select on public.share_comments
  for select to authenticated
  using (author_id = (select auth.uid()) or (select private.owns_share(share_id)));

-- A class's posts are visible to its members and its instructor.
create policy class_posts_select on public.class_posts
  for select to authenticated
  using ((select private.is_member(class_id)) or (select private.owns_class(class_id)));

-- Room members see the room (including its snapshot) and the roster.
create policy rooms_select on public.rooms
  for select to authenticated
  using ((select private.is_room_member(id)));
create policy room_members_select on public.room_members
  for select to authenticated
  using ((select private.is_room_member(room_id)));

-- ---------------------------------------------------------------------------
-- Realtime authorization: a private channel `room:<id>` is open to that room's members,
-- for broadcast and presence only. Realtime evaluates these policies as the signed-in user
-- with the channel's topic available through realtime.topic().
--
-- Never `alter table realtime.messages enable row level security` here: RLS is already on,
-- and the statement fails with 42501 and aborts the whole migration.
--
-- HUMAN: compare with supabase.com/docs/guides/realtime/authorization before applying
-- (written from a note, not copied from that page).
-- ---------------------------------------------------------------------------

create policy room_members_receive on realtime.messages
  for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and (select private.room_topic_allowed((select realtime.topic())))
  );

create policy room_members_send on realtime.messages
  for insert to authenticated
  with check (
    extension in ('broadcast', 'presence')
    and (select private.room_topic_allowed((select realtime.topic())))
  );

commit;
