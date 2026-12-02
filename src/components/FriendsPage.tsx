import { useEffect, useState } from 'react';
import { minutesSince, searchProfiles, type Profile, type PublicProfile } from '../lib/api';
import { fmtMin } from '../lib/stats';
import type { FriendsState } from '../lib/useFriends';
import { Avatar } from './AuthPage';
import { FriendButton } from './ProfilePage';

interface Props { me: Profile; friends: FriendsState; openProfile: (username: string) => void }

export function FriendsPage({ me, friends, openProfile }: Props) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PublicProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [today, setToday] = useState<Record<string, number>>({});

  // Debounced search
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    setSearching(true);
    const id = setTimeout(() => {
      searchProfiles(q, me.id).then(setResults).catch(() => setResults([])).finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(id);
  }, [q, me.id]);

  // Friends' focus time today (only for friends whose stats you're allowed to see)
  const friendIds = friends.friends.map((f) => f.other.id).join(',');
  useEffect(() => {
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    minutesSince(friendIds ? friendIds.split(',') : [], midnight.getTime()).then(setToday).catch(() => {});
  }, [friendIds]);

  const Row = ({ p, children }: { p: PublicProfile; children?: React.ReactNode }) => (
    <li className="person">
      <button className="person-main" onClick={() => openProfile(p.username)}>
        <Avatar emoji={p.avatar_emoji} color={p.avatar_color} size={42} />
        <span className="person-text">
          <strong>{p.display_name}</strong>
          <small className="muted">@{p.username}{p.university ? ` · ${p.university}` : ''}{p.subject ? ` · ${p.subject}` : ''}</small>
        </span>
      </button>
      {children}
    </li>
  );

  const ranked = [...friends.friends].sort((a, b) => (today[b.other.id] ?? 0) - (today[a.other.id] ?? 0));

  return (
    <div className="page">
      <section className="lobby-section">
        <h2>🔎 Find people</h2>
        <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, @username, university or subject" />
        {searching && <p className="muted">Searching…</p>}
        {!searching && q.trim().length >= 2 && results.length === 0 && <p className="muted">No one found.</p>}
        <ul className="people">
          {results.map((p) => (
            <Row key={p.id} p={p}>
              <FriendButton meId={me.id} otherId={p.id} rel={friends.withUser(p.id)} friends={friends} />
            </Row>
          ))}
        </ul>
      </section>

      {friends.incoming.length > 0 && (
        <section className="lobby-section">
          <h2>📬 Friend requests ({friends.incoming.length})</h2>
          <ul className="people">
            {friends.incoming.map((f) => (
              <Row key={f.id} p={f.other}><FriendButton meId={me.id} otherId={f.other.id} rel={f} friends={friends} /></Row>
            ))}
          </ul>
        </section>
      )}

      <section className="lobby-section">
        <div className="section-head">
          <h2>👥 Friends ({friends.friends.length})</h2>
          {friends.friends.length > 1 && <span className="muted">Sorted by focus time today</span>}
        </div>
        {friends.loading && friends.list.length === 0 && <p className="muted">Loading…</p>}
        {friends.error && <p className="form-error">{friends.error}</p>}
        {!friends.loading && friends.friends.length === 0 && <p className="muted">No friends yet. Search above and send a request!</p>}
        <ul className="people">
          {ranked.map((f, i) => (
            <Row key={f.id} p={f.other}>
              <span className="today-pill">
                {i === 0 && (today[f.other.id] ?? 0) > 0 && '👑 '}
                {f.other.id in today ? `⏱ ${fmtMin(today[f.other.id])} today` : f.other.stats_visibility === 'private' ? '🔒' : '⏱ 0m today'}
              </span>
            </Row>
          ))}
        </ul>
      </section>

      {friends.outgoing.length > 0 && (
        <section className="lobby-section">
          <h2>📤 Sent requests</h2>
          <ul className="people">
            {friends.outgoing.map((f) => (
              <Row key={f.id} p={f.other}><FriendButton meId={me.id} otherId={f.other.id} rel={f} friends={friends} /></Row>
            ))}
          </ul>
        </section>
      )}

      {friends.blocked.length > 0 && (
        <section className="lobby-section">
          <h2>🚫 Blocked</h2>
          <ul className="people">
            {friends.blocked.map((f) => (
              <Row key={f.id} p={f.other}><FriendButton meId={me.id} otherId={f.other.id} rel={f} friends={friends} /></Row>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
