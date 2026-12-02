import { useState } from 'react';
import { MAX_MEMBERS, normalizeCode, randomCode } from '../lib/room';

export const PUBLIC_ROOMS = [
  { code: 'silent-library', name: 'Silent Library', icon: '📚', blurb: 'Cameras on, no talking. Classic 50/10.' },
  { code: 'exam-grind', name: 'Exam Grind', icon: '🔥', blurb: 'Crunch time. Long focus blocks.' },
  { code: 'night-owls', name: 'Night Owls', icon: '🦉', blurb: 'Late-night study crew.' },
  { code: 'early-birds', name: 'Early Birds', icon: '🌅', blurb: 'Get it done before breakfast.' },
  { code: 'coding-corner', name: 'Coding Corner', icon: '💻', blurb: 'DSA, projects, assignments.' },
  { code: 'chill-cafe', name: 'Chill Café', icon: '☕', blurb: 'Relaxed vibes, 25/5 pomodoros.' },
];

interface Props {
  name: string;
  setName: (n: string) => void;
  onJoin: (code: string) => void;
  onSolo: () => void;
}

export function Lobby({ name, setName, onJoin, onSolo }: Props) {
  const [code, setCode] = useState('');
  const [nameError, setNameError] = useState(false);

  const go = (c: string) => {
    if (!name.trim()) { setNameError(true); return; }
    const n = normalizeCode(c);
    if (n.length >= 3) onJoin(n);
  };

  return (
    <div className="lobby">
      <section className="hero">
        <h1>Study with people, live.</h1>
        <p>Join a room, turn on your camera, and focus together on one shared timer. Free, no sign-up.</p>
        <label className={`name-field ${nameError ? 'err' : ''}`}>
          <span>Your display name</span>
          <input
            value={name}
            maxLength={40}
            placeholder="e.g. Meghna"
            onChange={(e) => { setName(e.target.value); setNameError(false); }}
          />
          {nameError && <small>Add a name so others know who's studying.</small>}
        </label>
      </section>

      <section className="lobby-section">
        <div className="section-head">
          <h2>🌍 Public rooms</h2>
          <span className="muted">Anyone can join · up to {MAX_MEMBERS} per room</span>
        </div>
        <div className="room-grid">
          {PUBLIC_ROOMS.map((r) => (
            <button key={r.code} className="room-card" onClick={() => go(r.code)}>
              <span className="room-icon">{r.icon}</span>
              <strong>{r.name}</strong>
              <small>{r.blurb}</small>
              <span className="join-pill">Join →</span>
            </button>
          ))}
        </div>
      </section>

      <section className="lobby-section two-col">
        <div className="panel-card">
          <h2>🔒 Private room</h2>
          <p className="muted">Make a room for you and your friends. Only people with the link can get in.</p>
          <button className="primary" onClick={() => go(randomCode())}>Create private room</button>
          <form className="add-row" onSubmit={(e) => { e.preventDefault(); go(code); }}>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Have a code? e.g. kq7m-x2pd" />
            <button className="ghost bordered" type="submit" disabled={normalizeCode(code).length < 3}>Join</button>
          </form>
        </div>
        <div className="panel-card">
          <h2>🎧 Solo focus</h2>
          <p className="muted">Just you, a personal Pomodoro timer, and ambient sounds. Your hours still count toward streaks and medals.</p>
          <button className="ghost bordered" onClick={onSolo}>Start solo session</button>
        </div>
      </section>
    </div>
  );
}
