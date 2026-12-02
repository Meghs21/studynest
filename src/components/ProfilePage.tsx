import { useCallback, useEffect, useState } from 'react';
import {
  acceptFriend, blockUser, fetchSessions, fetchTodos, followUser, getFollowInfo, getProfileByUsername, listFollows,
  removeFollower, removeFriendship, sendFriendRequest, unfollowUser,
  type FollowInfo, type Profile, type PublicProfile, type Visibility,
} from '../lib/api';
import { MEDALS, TIERS } from '../lib/medals';
import { computeStats, fmtMin, type Stats } from '../lib/stats';
import type { Todo } from '../lib/types';
import type { FriendsState } from '../lib/useFriends';
import { Avatar } from './AuthPage';

const EMOJIS = ['🦊', '🐼', '🐱', '🐻', '🦉', '🐸', '🐧', '🦄', '🐯', '🐨', '🌸', '🌙', '⭐', '🔥', '📚', '🎧', '☕', '🧠', '🚀', '🌿'];
const openProfile = (username: string) => { location.hash = `#/u/${username}`; };

interface Props {
  me: Profile;
  username?: string; // undefined = my own profile
  myStats: Stats;
  myEarned: Record<string, number>;
  friends: FriendsState;
  saveProfile: (p: Partial<Profile>) => Promise<Profile>;
  onSignOut: () => void;
}

export function ProfilePage({ me, username, myStats, myEarned, friends, saveProfile, onSignOut }: Props) {
  const isMe = !username || username === me.username;
  const [other, setOther] = useState<PublicProfile | null | undefined>(undefined);
  const [otherStats, setOtherStats] = useState<Stats | null>(null);
  const [otherTodos, setOtherTodos] = useState<Todo[]>([]);
  const [editing, setEditing] = useState(false);
  const [follow, setFollow] = useState<FollowInfo | null>(null);
  const [listKind, setListKind] = useState<'followers' | 'following' | null>(null);

  useEffect(() => {
    if (isMe) return;
    let gone = false;
    setOther(undefined); setOtherStats(null); setOtherTodos([]); setEditing(false);
    (async () => {
      const p = await getProfileByUsername(username!).catch(() => null);
      if (gone) return;
      setOther(p);
      if (!p) return;
      const [sessions, todos] = await Promise.all([fetchSessions(p.id).catch(() => []), fetchTodos(p.id).catch(() => [])]);
      if (gone) return;
      const ts = { completedTotal: p.progress?.completedTotal ?? 0, perfectDays: p.progress?.perfectDays ?? [] };
      setOtherStats(sessions.length ? computeStats(sessions, { visibility: 'private', items: [] }, ts, 120) : null);
      setOtherTodos(todos);
    })();
    return () => { gone = true; };
  }, [username, isMe]);

  const p = isMe ? me : other;
  const pid = p?.id;
  const reloadFollow = useCallback(() => {
    if (!pid) return;
    getFollowInfo(me.id, pid).then(setFollow).catch(() => setFollow(null));
  }, [me.id, pid]);
  useEffect(() => { setFollow(null); reloadFollow(); }, [reloadFollow]);

  if (!isMe && other === undefined) return <div className="page"><p className="muted center">Loading profile…</p></div>;
  if (!p) return <div className="page"><p className="muted center">No one with the username @{username}.</p></div>;

  const earned = isMe ? myEarned : p.progress?.earned ?? {};
  const stats = isMe ? myStats : otherStats;
  const rel = isMe ? undefined : friends.withUser(p.id);
  const blocked = rel?.status === 'blocked';
  const hasAbout = !!(p.about || p.university || p.subject || p.interests?.length || p.goals);

  return (
    <div className="page">
      <section className="panel-card profile-head">
        <Avatar emoji={p.avatar_emoji} color={p.avatar_color} size={84} />
        <div className="profile-id">
          <h1>{p.display_name}</h1>
          <span className="muted">
            @{p.username} · joined {new Date(p.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
            {follow?.followsMe && !isMe && <span className="follows-you">Follows you</span>}
          </span>
          {p.bio && <p>{p.bio}</p>}
          {follow && (
            <div className="follow-counts">
              <button onClick={() => setListKind('followers')}><strong>{follow.followers}</strong> follower{follow.followers === 1 ? '' : 's'}</button>
              <button onClick={() => setListKind('following')}><strong>{follow.following}</strong> following</button>
            </div>
          )}
        </div>
        <div className="profile-actions">
          {isMe ? (
            <>
              <button className="ghost bordered" onClick={() => setEditing(!editing)}>{editing ? 'Close' : '✏️ Edit profile'}</button>
              <button className="ghost" onClick={onSignOut}>Sign out</button>
            </>
          ) : (
            <>
              {!blocked && follow && <FollowButton meId={me.id} otherId={p.id} following={follow.iFollow} followsMe={follow.followsMe} onChange={reloadFollow} />}
              <FriendButton meId={me.id} otherId={p.id} rel={rel} friends={friends} />
            </>
          )}
        </div>
      </section>

      {isMe && editing && <EditProfile me={me} save={saveProfile} onDone={() => setEditing(false)} />}

      {(hasAbout || isMe) && (
        <section className="panel-card about-card">
          <h2>👋 About</h2>
          {!hasAbout && isMe && (
            <p className="muted">Tell people about yourself: your university, what you study, your interests and goals. <button className="link" onClick={() => setEditing(true)}>Add details</button></p>
          )}
          {p.about && <p className="about-text">{p.about}</p>}
          <dl className="about-grid">
            {p.university && <><dt>🎓 University</dt><dd>{p.university}</dd></>}
            {p.subject && <><dt>📘 Studying</dt><dd>{p.subject}</dd></>}
            {p.goals && <><dt>🎯 Goals</dt><dd className="pre">{p.goals}</dd></>}
          </dl>
          {p.interests?.length > 0 && (
            <div className="interest-row">
              <span className="muted">✨ Interests</span>
              <div className="tags">{p.interests.map((t) => <span key={t} className="tag">{t}</span>)}</div>
            </div>
          )}
        </section>
      )}

      <section className="lobby-section">
        <h2>📊 Stats</h2>
        {stats ? (
          <div className="tiles wide">
            <Tile label="Today" value={fmtMin(stats.todayMin)} />
            <Tile label="This week" value={fmtMin(stats.weekMin)} />
            <Tile label="Streak" value={`${stats.streak}d`} sub={`best ${stats.bestStreak}d`} />
            <Tile label="Consistency" value={`${Math.round((stats.activeLast30 / 30) * 100)}%`} sub="last 30 days" />
            <Tile label="All time" value={fmtMin(stats.totalMin)} sub={`${stats.pomodoros} pomodoros`} />
            <Tile label="Tasks done" value={`${stats.todoCompletedTotal}`} sub="all time" />
          </div>
        ) : (
          <p className="muted">{p.stats_visibility === 'private' ? '🔒 Stats are private.' : p.stats_visibility === 'friends' && rel?.status !== 'accepted' ? '🔒 Stats are visible to friends only.' : 'No study sessions yet.'}</p>
        )}
      </section>

      <section className="lobby-section">
        <h2>🏅 Medals</h2>
        <div className="medal-shelf">
          {MEDALS.map((m) => {
            const t = earned[m.id] ?? -1;
            return (
              <div key={m.id} className={`shelf-medal medal tier-${t}`} title={`${m.name}: ${m.desc}`}>
                <div className="medal-badge">{m.icon}</div>
                <small>{m.name}</small>
                <span className="tier-tag">{t >= 0 ? TIERS[t] : 'Locked'}</span>
              </div>
            );
          })}
        </div>
      </section>

      {!isMe && otherTodos.length > 0 && (
        <section className="lobby-section">
          <h2>📋 {p.display_name}'s to-do list</h2>
          <ul className="todos readonly">
            {otherTodos.map((t) => <li key={t.id} className={t.done ? 'done' : ''}><label><span>{t.done ? '✅' : '⬜'} {t.text}</span></label></li>)}
          </ul>
        </section>
      )}

      {listKind && (
        <FollowList
          me={me}
          userId={p.id}
          kind={listKind}
          isMine={isMe}
          onClose={() => { setListKind(null); reloadFollow(); }}
        />
      )}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="tile-stat">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {sub && <span className="tile-sub">{sub}</span>}
    </div>
  );
}

export function FollowButton({ meId, otherId, following, followsMe, onChange }: { meId: string; otherId: string; following: boolean; followsMe?: boolean; onChange?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(following);
  useEffect(() => setOn(following), [following]);
  const toggle = async () => {
    setBusy(true);
    try {
      if (on) await unfollowUser(meId, otherId); else await followUser(meId, otherId);
      setOn(!on);
      onChange?.();
    } catch (e) { alert((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <button className={on ? 'ghost bordered' : 'primary'} disabled={busy} onClick={toggle}>
      {on ? '✓ Following' : followsMe ? 'Follow back' : 'Follow'}
    </button>
  );
}

function FollowList({ me, userId, kind, isMine, onClose }: { me: Profile; userId: string; kind: 'followers' | 'following'; isMine: boolean; onClose: () => void }) {
  const [people, setPeople] = useState<PublicProfile[] | null>(null);
  const load = useCallback(() => { listFollows(userId, kind).then(setPeople).catch(() => setPeople([])); }, [userId, kind]);
  useEffect(load, [load]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="modal panel-card" role="dialog" aria-label={kind}>
        <div className="modal-head">
          <h2>{kind === 'followers' ? 'Followers' : 'Following'}</h2>
          <button className="icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {people === null ? <p className="muted">Loading…</p> : people.length === 0 ? (
          <p className="muted">{kind === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}</p>
        ) : (
          <ul className="people">
            {people.map((p) => (
              <li key={p.id} className="person">
                <button className="person-main" onClick={() => { onClose(); openProfile(p.username); }}>
                  <Avatar emoji={p.avatar_emoji} color={p.avatar_color} size={38} />
                  <span className="person-text"><strong>{p.display_name}</strong><small className="muted">@{p.username}{p.university ? ` · ${p.university}` : ''}</small></span>
                </button>
                {isMine && kind === 'followers' && (
                  <button className="ghost bordered small-btn" onClick={() => removeFollower(me.id, p.id).then(load).catch((e) => alert(e.message))}>Remove</button>
                )}
                {isMine && kind === 'following' && (
                  <button className="ghost bordered small-btn" onClick={() => unfollowUser(me.id, p.id).then(load).catch((e) => alert(e.message))}>Unfollow</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export function FriendButton({ meId, otherId, rel, friends }: { meId: string; otherId: string; rel: FriendsState['list'][number] | undefined; friends: FriendsState }) {
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); await friends.reload(); } catch (e) { alert((e as Error).message); } finally { setBusy(false); }
  };
  const block = () => {
    if (confirm('Block this person? They won\'t be able to see your profile, stats or lists, follow you, or send you requests.')) act(() => blockUser(meId, otherId, rel));
  };

  if (rel?.status === 'blocked') {
    return rel.blocked_by === meId
      ? <button className="ghost bordered" disabled={busy} onClick={() => act(() => removeFriendship(rel.id))}>Unblock</button>
      : null;
  }
  return (
    <div className="friend-btns">
      {!rel && <button className="ghost bordered" disabled={busy} onClick={() => act(() => sendFriendRequest(meId, otherId))}>➕ Add friend</button>}
      {rel?.status === 'pending' && rel.requester === meId && <button className="ghost bordered" disabled={busy} onClick={() => act(() => removeFriendship(rel.id))}>Request sent · Cancel</button>}
      {rel?.status === 'pending' && rel.addressee === meId && <>
        <button className="primary" disabled={busy} onClick={() => act(() => acceptFriend(rel.id))}>Accept friend</button>
        <button className="ghost bordered" disabled={busy} onClick={() => act(() => removeFriendship(rel.id))}>Decline</button>
      </>}
      {rel?.status === 'accepted' && <button className="ghost bordered" disabled={busy} onClick={() => { if (confirm('Remove this friend?')) act(() => removeFriendship(rel.id)); }}>✓ Friends · Remove</button>}
      <button className="ghost danger-text" disabled={busy} onClick={block} title="Block">🚫</button>
    </div>
  );
}

function EditProfile({ me, save, onDone }: { me: Profile; save: Props['saveProfile']; onDone: () => void }) {
  const [f, setF] = useState({
    display_name: me.display_name, username: me.username, bio: me.bio,
    about: me.about ?? '', university: me.university ?? '', subject: me.subject ?? '',
    interests: me.interests ?? [], goals: me.goals ?? '',
    avatar_emoji: me.avatar_emoji, avatar_color: me.avatar_color,
    stats_visibility: me.stats_visibility, todo_visibility: me.todo_visibility,
  });
  const [tag, setTag] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const addTag = () => {
    const t = tag.trim().replace(/,/g, '').slice(0, 30);
    if (t && !f.interests.some((x) => x.toLowerCase() === t.toLowerCase()) && f.interests.length < 10) setF({ ...f, interests: [...f.interests, t] });
    setTag('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[a-z0-9_]{3,20}$/.test(f.username)) { setErr('Username: 3–20 lowercase letters, numbers or _'); return; }
    setBusy(true); setErr('');
    try {
      await save({
        ...f,
        display_name: f.display_name.trim() || me.display_name,
        about: f.about.trim(), university: f.university.trim(), subject: f.subject.trim(), goals: f.goals.trim(), bio: f.bio.trim(),
      });
      onDone();
    } catch (e) {
      const m = (e as Error).message;
      setErr(m.includes('duplicate') ? 'That username is taken.' : m.includes('column') ? 'The database needs an update before these fields can be saved.' : m);
    } finally { setBusy(false); }
  };

  return (
    <form className="panel-card edit-profile" onSubmit={submit}>
      <div className="edit-avatar">
        <Avatar emoji={f.avatar_emoji} color={f.avatar_color} size={64} />
        <div className="emoji-grid">
          {EMOJIS.map((e) => <button type="button" key={e} className={f.avatar_emoji === e ? 'on' : ''} onClick={() => setF({ ...f, avatar_emoji: e })}>{e}</button>)}
        </div>
      </div>
      <label className="field"><span>Avatar colour</span>
        <input type="range" min={0} max={359} value={f.avatar_color} onChange={(e) => setF({ ...f, avatar_color: +e.target.value })} />
      </label>
      <div className="two-fields">
        <label className="field"><span>Display name</span><input maxLength={40} value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></label>
        <label className="field"><span>Username</span><input maxLength={20} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} /></label>
      </div>
      <label className="field"><span>Short bio <small className="muted">(one line under your name)</small></span><input maxLength={200} value={f.bio} placeholder="B.Tech CSE '27 · grinding DSA" onChange={(e) => setF({ ...f, bio: e.target.value })} /></label>

      <h3>About you</h3>
      <label className="field"><span>About me</span>
        <textarea rows={4} maxLength={1000} value={f.about} placeholder="Who you are, how you like to study, what you're working towards…" onChange={(e) => setF({ ...f, about: e.target.value })} />
        <small className="muted right">{f.about.length}/1000</small>
      </label>
      <div className="two-fields">
        <label className="field"><span>🎓 University / college</span><input maxLength={100} value={f.university} placeholder="e.g. VIT Vellore" onChange={(e) => setF({ ...f, university: e.target.value })} /></label>
        <label className="field"><span>📘 Subject / course</span><input maxLength={100} value={f.subject} placeholder="e.g. Computer Science" onChange={(e) => setF({ ...f, subject: e.target.value })} /></label>
      </div>
      <div className="field">
        <span>✨ Interests <small className="muted">(up to 10)</small></span>
        <div className="tag-input">
          {f.interests.map((t) => (
            <span key={t} className="tag">{t}<button type="button" aria-label={`Remove ${t}`} onClick={() => setF({ ...f, interests: f.interests.filter((x) => x !== t) })}>×</button></span>
          ))}
          {f.interests.length < 10 && (
            <input
              value={tag}
              maxLength={30}
              placeholder={f.interests.length ? 'Add another…' : 'e.g. AI, DSA, Music — press Enter'}
              onChange={(e) => setTag(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }}
              onBlur={addTag}
            />
          )}
        </div>
      </div>
      <label className="field"><span>🎯 Goals</span>
        <textarea rows={3} maxLength={500} value={f.goals} placeholder={'e.g. Crack GATE 2027\nStudy 4 hours every day'} onChange={(e) => setF({ ...f, goals: e.target.value })} />
      </label>

      <h3>Privacy</h3>
      <label className="setting"><span>Who can see my stats?</span>
        <select value={f.stats_visibility} onChange={(e) => setF({ ...f, stats_visibility: e.target.value as Visibility })}>
          <option value="everyone">Everyone</option><option value="friends">Friends only</option><option value="private">Only me</option>
        </select>
      </label>
      <label className="setting"><span>My to-do list is</span>
        <select value={f.todo_visibility} onChange={(e) => setF({ ...f, todo_visibility: e.target.value as 'public' | 'private' })}>
          <option value="private">Private</option><option value="public">Public</option>
        </select>
      </label>
      <p className="note">Your name, username, avatar, bio and About section are visible to signed-in StudyNest users (except people you block).</p>
      {err && <p className="form-error">{err}</p>}
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
    </form>
  );
}
