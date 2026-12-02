import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Session, Todo, TodoStats, TimerSettings } from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Supabase client + every database call the app makes, in one place.
// When no keys are configured the app runs in guest mode (localStorage only).
// ─────────────────────────────────────────────────────────────────────────────

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const sb: SupabaseClient | null = url && key ? createClient(url, key) : null;
export const backendReady = !!sb;

const db = () => {
  if (!sb) throw new Error('Accounts are not set up yet (missing Supabase keys).');
  return sb;
};
const check = <T>(r: { data: T; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

export type Visibility = 'everyone' | 'friends' | 'private';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  about: string;
  university: string;
  subject: string;
  interests: string[];
  goals: string;
  avatar_emoji: string;
  avatar_color: number;
  stats_visibility: Visibility;
  todo_visibility: 'public' | 'private';
  settings: Partial<TimerSettings>;
  progress: { earned?: Record<string, number> } & Partial<TodoStats>;
  created_at: string;
}

export type PublicProfile = Pick<Profile, 'id' | 'username' | 'display_name' | 'bio' | 'about' | 'university' | 'subject' | 'interests' | 'goals' | 'avatar_emoji' | 'avatar_color' | 'created_at' | 'stats_visibility' | 'progress'>;
const PUBLIC_COLS = 'id, username, display_name, bio, about, university, subject, interests, goals, avatar_emoji, avatar_color, created_at, stats_visibility, progress';

// ── Auth ────────────────────────────────────────────────────────────────────
export async function signUp(email: string, password: string, displayName: string, username: string) {
  const r = await db().auth.signUp({
    email, password,
    options: { data: { display_name: displayName, username }, emailRedirectTo: location.origin },
  });
  if (r.error) throw new Error(r.error.message);
  return { needsConfirm: !r.data.session };
}
export async function signIn(email: string, password: string) {
  const r = await db().auth.signInWithPassword({ email, password });
  if (r.error) throw new Error(r.error.message);
}
export async function signInWithGoogle() {
  const r = await db().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
  if (r.error) throw new Error(r.error.message);
}
export async function sendPasswordReset(email: string) {
  const r = await db().auth.resetPasswordForEmail(email, { redirectTo: location.origin });
  if (r.error) throw new Error(r.error.message);
}
export const signOut = () => db().auth.signOut();

/** Is Google sign-in switched on in Supabase? (Avoids sending people to an error page.) */
export async function googleEnabled(): Promise<boolean> {
  if (!url || !key) return false;
  try {
    const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    return !!(await r.json())?.external?.google;
  } catch { return false; }
}

// ── Profiles ────────────────────────────────────────────────────────────────
export async function getMyProfile(id: string): Promise<Profile | null> {
  return check(await db().from('profiles').select('*').eq('id', id).maybeSingle());
}
export async function updateMyProfile(id: string, patch: Partial<Profile>) {
  const { id: _i, created_at: _c, ...safe } = patch;
  return check(await db().from('profiles').update(safe).eq('id', id).select('*').single()) as Profile;
}
export async function getProfileByUsername(username: string): Promise<PublicProfile | null> {
  return check(await db().from('profiles').select(PUBLIC_COLS).eq('username', username.toLowerCase()).maybeSingle());
}
export async function searchProfiles(q: string, excludeId: string): Promise<PublicProfile[]> {
  // Only letters, digits, underscore and spaces reach the filter (no filter injection).
  const clean = q.toLowerCase().replace(/[^a-z0-9_ ]/g, '').trim();
  if (clean.length < 2) return [];
  return check(
    await db().from('profiles').select(PUBLIC_COLS)
      .or(`username.ilike.${clean.replace(/ /g, '')}%,display_name.ilike.%${clean}%,university.ilike.%${clean}%,subject.ilike.%${clean}%`)
      .neq('id', excludeId).limit(12),
  ) ?? [];
}

// ── Friends ─────────────────────────────────────────────────────────────────
export interface Friendship {
  id: number;
  requester: string;
  addressee: string;
  status: 'pending' | 'accepted' | 'blocked';
  blocked_by: string | null;
  created_at: string;
  other: PublicProfile;
}

export async function listFriendships(me: string): Promise<Friendship[]> {
  const rows = check(
    await db().from('friendships').select(
      `id, requester, addressee, status, blocked_by, created_at,
       req:profiles!friendships_requester_fkey(${PUBLIC_COLS}),
       adr:profiles!friendships_addressee_fkey(${PUBLIC_COLS})`,
    ),
  ) as unknown as (Omit<Friendship, 'other'> & { req: PublicProfile; adr: PublicProfile })[];
  return (rows ?? []).map(({ req, adr, ...f }) => ({ ...f, other: f.requester === me ? adr : req }));
}
export async function sendFriendRequest(me: string, to: string) {
  check(await db().from('friendships').insert({ requester: me, addressee: to }));
}
export async function acceptFriend(id: number) {
  check(await db().from('friendships').update({ status: 'accepted' }).eq('id', id));
}
export async function removeFriendship(id: number) {
  check(await db().from('friendships').delete().eq('id', id));
}
export async function blockUser(me: string, other: string, existing?: Friendship) {
  // Blocking also removes follows in both directions.
  await db().from('follows').delete().or(`and(follower.eq.${me},followee.eq.${other}),and(follower.eq.${other},followee.eq.${me})`);
  if (existing) check(await db().from('friendships').update({ status: 'blocked', blocked_by: me }).eq('id', existing.id));
  else check(await db().from('friendships').insert({ requester: me, addressee: other, status: 'blocked', blocked_by: me }));
}

// ── Follows (one-way) ───────────────────────────────────────────────────────
export async function followUser(me: string, other: string) {
  check(await db().from('follows').insert({ follower: me, followee: other }));
}
export async function unfollowUser(me: string, other: string) {
  check(await db().from('follows').delete().eq('follower', me).eq('followee', other));
}
export async function removeFollower(me: string, follower: string) {
  check(await db().from('follows').delete().eq('follower', follower).eq('followee', me));
}
export interface FollowInfo { followers: number; following: number; iFollow: boolean; followsMe: boolean }
export async function getFollowInfo(me: string, userId: string): Promise<FollowInfo> {
  const c = db();
  const [a, b, mine, theirs] = await Promise.all([
    c.from('follows').select('follower', { count: 'exact', head: true }).eq('followee', userId),
    c.from('follows').select('followee', { count: 'exact', head: true }).eq('follower', userId),
    c.from('follows').select('follower').eq('follower', me).eq('followee', userId).maybeSingle(),
    c.from('follows').select('follower').eq('follower', userId).eq('followee', me).maybeSingle(),
  ]);
  return { followers: a.count ?? 0, following: b.count ?? 0, iFollow: !!mine.data, followsMe: !!theirs.data };
}
export async function listFollows(userId: string, kind: 'followers' | 'following'): Promise<PublicProfile[]> {
  const rows = kind === 'followers'
    ? check(await db().from('follows').select(`p:profiles!follows_follower_fkey(${PUBLIC_COLS})`).eq('followee', userId).order('created_at', { ascending: false }).limit(200))
    : check(await db().from('follows').select(`p:profiles!follows_followee_fkey(${PUBLIC_COLS})`).eq('follower', userId).order('created_at', { ascending: false }).limit(200));
  return ((rows ?? []) as unknown as { p: PublicProfile }[]).map((r) => r.p).filter(Boolean);
}

// ── Sessions ────────────────────────────────────────────────────────────────
interface SessionRow { id: string; started_at: string; ended_at: string; minutes: number }
const toSession = (r: SessionRow): Session => ({ id: r.id, start: Date.parse(r.started_at), end: Date.parse(r.ended_at), minutes: Number(r.minutes) });

export async function fetchSessions(userId: string, sinceMs?: number): Promise<Session[]> {
  let q = db().from('sessions').select('id, started_at, ended_at, minutes').eq('user_id', userId).order('started_at', { ascending: false }).limit(5000);
  if (sinceMs) q = q.gte('started_at', new Date(sinceMs).toISOString());
  return ((check(await q) ?? []) as SessionRow[]).map(toSession);
}
/** Minutes focused since `sinceMs`, per user, for the given users (RLS hides what you can't see). */
export async function minutesSince(userIds: string[], sinceMs: number): Promise<Record<string, number>> {
  if (!userIds.length) return {};
  const rows = check(await db().from('sessions').select('user_id, minutes').in('user_id', userIds).gte('started_at', new Date(sinceMs).toISOString())) as { user_id: string; minutes: number }[];
  const out: Record<string, number> = {};
  for (const r of rows ?? []) out[r.user_id] = (out[r.user_id] ?? 0) + Number(r.minutes);
  return out;
}
export async function uploadSessions(list: Session[]) {
  if (!list.length) return;
  const rows = list.filter((s) => s.minutes > 0 && s.minutes <= 600).map((s) => ({
    id: s.id, started_at: new Date(s.start).toISOString(), ended_at: new Date(s.end).toISOString(), minutes: s.minutes,
  }));
  check(await db().from('sessions').upsert(rows, { onConflict: 'id', ignoreDuplicates: true }));
}

// ── To-dos ──────────────────────────────────────────────────────────────────
interface TodoRow { id: string; text: string; done: boolean; created_at: string; done_at: string | null; position: number }
export async function fetchTodos(userId: string): Promise<Todo[]> {
  const rows = check(await db().from('todos').select('id, text, done, created_at, done_at, position').eq('user_id', userId).order('position')) as TodoRow[];
  return (rows ?? []).map((r) => ({ id: r.id, text: r.text, done: r.done, createdAt: Date.parse(r.created_at), doneAt: r.done_at ? Date.parse(r.done_at) : undefined }));
}
/** Make the server list match `items` exactly (upsert all, delete the rest). */
export async function saveTodos(userId: string, items: Todo[]) {
  if (items.length) {
    check(await db().from('todos').upsert(items.map((t, i) => ({
      id: t.id, text: t.text.slice(0, 200), done: t.done, created_at: new Date(t.createdAt).toISOString(),
      done_at: t.doneAt ? new Date(t.doneAt).toISOString() : null, position: i,
    }))));
  }
  let del = db().from('todos').delete().eq('user_id', userId);
  if (items.length) del = del.not('id', 'in', `(${items.map((t) => `"${t.id.replace(/[^a-z0-9]/gi, '')}"`).join(',')})`);
  check(await del);
}
