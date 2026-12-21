-- Reverse of supabase/migrations/20261211130000_collaboration.sql.
-- Kept outside migrations/ so the Supabase CLI never runs it. Run by a human, by hand.
-- DESTRUCTIVE: drops five tables and their data (shares, comments, class posts, rooms with
-- their snapshots, room members). The core tables and realtime.messages are not touched.

begin;

-- Only our two policies; realtime.messages itself is never altered.
drop policy if exists room_members_receive on realtime.messages;
drop policy if exists room_members_send on realtime.messages;

-- Dependency order: children first. Policies and triggers go with their tables.
drop table if exists public.class_posts;
drop table if exists public.share_comments;
drop table if exists public.room_members;
drop table if exists public.rooms;
drop table if exists public.shares;

drop function if exists private.room_topic_allowed(text);
drop function if exists private.owns_share(uuid);
drop function if exists private.is_room_member(uuid);
drop function if exists private.shares_immutable();

commit;
