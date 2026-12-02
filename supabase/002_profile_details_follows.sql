-- StudyNest update 002: richer profiles + follows.
-- Safe to run more than once. Run after schema.sql.

alter table public.profiles add column if not exists about text not null default '' check (char_length(about) <= 1000);
alter table public.profiles add column if not exists university text not null default '' check (char_length(university) <= 100);
alter table public.profiles add column if not exists subject text not null default '' check (char_length(subject) <= 100);
alter table public.profiles add column if not exists interests text[] not null default '{}' check (cardinality(interests) <= 10 and char_length(array_to_string(interests, ',')) <= 400);
alter table public.profiles add column if not exists goals text not null default '' check (char_length(goals) <= 500);

-- One-way follows (separate from two-way friendships).
create table if not exists public.follows (
  follower uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  followee uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists follows_followee on public.follows (followee);

alter table public.follows enable row level security;

-- Anyone signed in can see who follows whom, except where a block exists.
drop policy if exists "follows read" on public.follows;
create policy "follows read" on public.follows for select to authenticated
  using (not public.is_blocked(follower, auth.uid()) and not public.is_blocked(followee, auth.uid()));
-- You can only follow as yourself, and not someone who blocked you (or you blocked).
drop policy if exists "follows add" on public.follows;
create policy "follows add" on public.follows for insert to authenticated
  with check (follower = auth.uid() and not public.is_blocked(follower, followee));
-- You can unfollow; you can also remove a follower from your own profile.
drop policy if exists "follows remove" on public.follows;
create policy "follows remove" on public.follows for delete to authenticated
  using (auth.uid() in (follower, followee));

grant select, insert, delete on public.follows to authenticated;
revoke all on public.follows from anon;
