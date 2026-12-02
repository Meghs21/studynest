-- StudyNest database schema
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
--
-- Security model: Row Level Security (RLS) is ON for every table. The browser only
-- ever holds the public "anon" key, so these policies are what actually protect data.

-- ─────────────────────────────────────────────────────────────────────────────
-- Profiles (one per user, created automatically on sign-up)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 200),
  avatar_emoji text not null default '🦊' check (char_length(avatar_emoji) <= 8),
  avatar_color int not null default 260 check (avatar_color between 0 and 359),
  -- who can see my stats/sessions: 'everyone' | 'friends' | 'private'
  stats_visibility text not null default 'friends' check (stats_visibility in ('everyone', 'friends', 'private')),
  todo_visibility text not null default 'private' check (todo_visibility in ('public', 'private')),
  settings jsonb not null default '{}'::jsonb,      -- timer settings
  progress jsonb not null default '{}'::jsonb,      -- earned medals, tasks completed, perfect days
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Friendships. One row per pair. status: pending → accepted, or blocked.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  blocked_by uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

-- ─────────────────────────────────────────────────────────────────────────────
-- Focus sessions and to-dos
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.sessions (
  id text primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  minutes numeric(6, 1) not null check (minutes > 0 and minutes <= 600),
  check (ended_at >= started_at)
);
create index if not exists sessions_user_time on public.sessions (user_id, started_at desc);

create table if not exists public.todos (
  id text primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 200),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  position int not null default 0
);
create index if not exists todos_user on public.todos (user_id, position);

-- ─────────────────────────────────────────────────────────────────────────────
-- Helpers (security definer so policies can check relationships)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

create or replace function public.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'blocked'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

create or replace function public.can_see_stats(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select owner = auth.uid() or exists (
    select 1 from profiles p
    where p.id = owner
      and not is_blocked(owner, auth.uid())
      and (p.stats_visibility = 'everyone'
           or (p.stats_visibility = 'friends' and are_friends(owner, auth.uid())))
  );
$$;

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text := lower(regexp_replace(coalesce(new.raw_user_meta_data ->> 'username',
                     split_part(new.email, '@', 1)), '[^a-zA-Z0-9_]', '', 'g'));
  uname text;
begin
  base := left(case when char_length(base) < 3 then 'user' || base else base end, 15);
  uname := base;
  while exists (select 1 from profiles where username = uname) loop
    uname := base || floor(random() * 10000)::text;
  end loop;
  insert into profiles (id, username, display_name)
  values (new.id, uname, left(coalesce(new.raw_user_meta_data ->> 'display_name',
                                       new.raw_user_meta_data ->> 'full_name',
                                       split_part(new.email, '@', 1)), 40));
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─────────────────────────────────────────────────────────────────────────────
-- Row Level Security policies
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.sessions enable row level security;
alter table public.todos enable row level security;

-- Profiles: signed-in users can find each other (name, username, avatar, bio),
-- except people who blocked each other. Only you can edit yours.
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or not public.is_blocked(id, auth.uid()));
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Friendships: you see rows you're part of. You can only send requests as yourself.
drop policy if exists "friendships read" on public.friendships;
create policy "friendships read" on public.friendships for select to authenticated
  using (auth.uid() in (requester, addressee));
drop policy if exists "friendships send" on public.friendships;
create policy "friendships send" on public.friendships for insert to authenticated
  with check (requester = auth.uid() and (
    (status = 'pending' and blocked_by is null and not public.is_blocked(requester, addressee))
    or (status = 'blocked' and blocked_by = auth.uid())  -- block someone you have no row with yet
  ));
-- Accepting: only the person who received the request. Blocking: either side, recorded in blocked_by.
drop policy if exists "friendships respond" on public.friendships;
create policy "friendships respond" on public.friendships for update to authenticated
  using (auth.uid() in (requester, addressee) and (status <> 'blocked' or blocked_by = auth.uid()))
  with check (
    (status = 'accepted' and addressee = auth.uid() and blocked_by is null)
    or (status = 'blocked' and blocked_by = auth.uid())
  );
-- Removing a friend / cancelling / unblocking: either side, except the blocked person can't unblock.
drop policy if exists "friendships delete" on public.friendships;
create policy "friendships delete" on public.friendships for delete to authenticated
  using (auth.uid() in (requester, addressee) and (status <> 'blocked' or blocked_by = auth.uid()));

-- Sessions: you manage your own; others can read them if your stats visibility allows.
drop policy if exists "sessions read" on public.sessions;
create policy "sessions read" on public.sessions for select to authenticated
  using (public.can_see_stats(user_id));
drop policy if exists "sessions write own" on public.sessions;
create policy "sessions write own" on public.sessions for insert to authenticated
  with check (user_id = auth.uid() and ended_at <= now() + interval '5 minutes');
drop policy if exists "sessions delete own" on public.sessions;
create policy "sessions delete own" on public.sessions for delete to authenticated
  using (user_id = auth.uid());

-- To-dos: yours to manage; others see them only if your list is public and you haven't blocked them.
drop policy if exists "todos read" on public.todos;
create policy "todos read" on public.todos for select to authenticated
  using (user_id = auth.uid() or exists (
    select 1 from public.profiles p
    where p.id = todos.user_id and p.todo_visibility = 'public' and not public.is_blocked(p.id, auth.uid())
  ));
drop policy if exists "todos insert own" on public.todos;
create policy "todos insert own" on public.todos for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "todos update own" on public.todos;
create policy "todos update own" on public.todos for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "todos delete own" on public.todos;
create policy "todos delete own" on public.todos for delete to authenticated using (user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────────────────────
-- API access. New Supabase projects may not expose new tables automatically.
-- Signed-in users get table access; RLS above still decides which rows.
-- Logged-out visitors (anon) get nothing.
-- ─────────────────────────────────────────────────────────────────────────────
grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert, delete on public.sessions to authenticated;
grant select, insert, update, delete on public.todos to authenticated;
grant execute on function public.are_friends(uuid, uuid), public.is_blocked(uuid, uuid), public.can_see_stats(uuid) to authenticated;
revoke all on public.profiles, public.friendships, public.sessions, public.todos from anon;
