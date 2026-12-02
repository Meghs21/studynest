import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LocalMedia } from '../lib/media';
import { clockRemaining, MAX_MEMBERS, Room, type Member, type RoomSnapshot } from '../lib/room';
import { fmtMin } from '../lib/stats';
import type { Mode, TimerSettings } from '../lib/types';
import { fmtClock } from '../lib/useTimer';
import { PUBLIC_ROOMS } from './Lobby';

const MODE_LABEL: Record<Mode, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' };
const PRESETS = [
  { label: '25 / 5', focus: 25, short: 5, long: 15 },
  { label: '50 / 10', focus: 50, short: 10, long: 30 },
  { label: '90 / 20', focus: 90, short: 20, long: 30 },
];

interface Props {
  code: string;
  name: string;
  task: string;
  list?: { text: string; done: boolean }[];
  todayMin: number;
  settings: TimerSettings;
  onLeave: () => void;
  onFocusLogged: (start: number, end: number, minutes: number) => void;
  onPhaseChange: (from: Mode, to: Mode) => void;
}

/** Sets up camera + room connection, then renders the live room. */
export function RoomView(props: Props) {
  const [media, setMedia] = useState<LocalMedia | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [mediaNote, setMediaNote] = useState('');

  useEffect(() => {
    let cancelled = false;
    let r: Room | null = null;
    let m: LocalMedia | null = null;
    LocalMedia.create(true).then((lm) => {
      if (cancelled) { lm.stop(); return; }
      m = lm;
      if (!lm.camOn) setMediaNote('Camera is off or blocked. You can still study here; others will see your avatar.');
      const pub = PUBLIC_ROOMS.find((x) => x.code === props.code);
      const defaults = pub?.code === 'chill-cafe' ? PRESETS[0] : pub ? PRESETS[1] : { focus: props.settings.focus, short: props.settings.short, long: props.settings.long };
      r = new Room(props.code, { name: props.name, task: props.task, todayMin: props.todayMin, cam: lm.camOn, mic: false }, lm.stream, defaults);
      r.start();
      setMedia(lm);
      setRoom(r);
    });
    return () => { cancelled = true; r?.destroy(); m?.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.code]);

  if (!room || !media) {
    return <div className="room-loading"><div className="spinner" /> Setting up your camera…</div>;
  }
  return <LiveRoom {...props} room={room} media={media} mediaNote={mediaNote} />;
}

function useNow(ms: number) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setN(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return n;
}

function LiveRoom({ code, name, task, list, todayMin, onLeave, onFocusLogged, onPhaseChange, room, media, mediaNote }: Props & { room: Room; media: LocalMedia; mediaNote: string }) {
  const snap = useSyncExternalStore(room.subscribe, room.getSnapshot);
  const now = useNow(250);
  const [camOn, setCamOn] = useState(media.camOn);
  const [micOn, setMicOn] = useState(false);
  const [chatOpen, setChatOpen] = useState(() => window.innerWidth >= 1000);
  const [copied, setCopied] = useState(false);
  const pub = PUBLIC_ROOMS.find((x) => x.code === code);

  // Keep my card in sync
  const listKey = JSON.stringify(list ?? null);
  useEffect(() => { room.updateSelf({ name, task, list }); }, [room, name, task, listKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Count focus time while the shared clock is in a running focus phase
  const focusMs = useRef(0);
  const last = useRef(Date.now());
  const clockRef = useRef(snap.clock);
  const flush = () => {
    if (focusMs.current >= 60_000) {
      const end = Date.now();
      onFocusLogged(end - focusMs.current, end, Math.round(focusMs.current / 6000) / 10);
    }
    focusMs.current = 0;
  };
  useEffect(() => {
    const dt = Math.min(2000, now - last.current);
    last.current = now;
    if (snap.status === 'live' && snap.clock.mode === 'focus' && snap.clock.endAt) focusMs.current += dt;
    room.updateSelf({ todayMin: Math.round(todayMin + focusMs.current / 60_000) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  useEffect(() => {
    const prev = clockRef.current;
    clockRef.current = snap.clock;
    if (prev.mode !== snap.clock.mode) {
      if (prev.mode === 'focus') flush();
      if (prev.endAt) onPhaseChange(prev.mode, snap.clock.mode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.clock.mode]);
  useEffect(() => {
    const onUnload = () => flush();
    window.addEventListener('beforeunload', onUnload);
    return () => { window.removeEventListener('beforeunload', onUnload); flush(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleCam = async () => {
    try {
      const track = await media.setCam(!camOn);
      room.replaceVideoTrack(track);
      setCamOn(media.camOn);
      room.updateSelf({ cam: media.camOn });
    } catch {
      alert('Could not turn on the camera. Check your browser permissions.');
    }
  };
  const toggleMic = () => {
    media.setMic(!micOn);
    setMicOn(!micOn);
    room.updateSelf({ mic: !micOn });
  };
  const copyInvite = () => {
    navigator.clipboard.writeText(`${location.origin}${location.pathname}#/room/${code}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (snap.status === 'full') {
    return <RoomMessage title="This room is full" body={`Rooms hold up to ${MAX_MEMBERS} people for now. Try another room.`} onLeave={onLeave} />;
  }
  if (snap.status === 'error') {
    return <RoomMessage title="Couldn't connect" body={snap.error ?? 'Check your internet and try again.'} onLeave={onLeave} />;
  }

  const c = snap.clock;
  const remaining = clockRemaining(c, now + snap.offset);
  const others = snap.members.filter((m) => m.id !== snap.selfId);

  return (
    <div className={`room ${chatOpen ? 'chat-open' : ''}`}>
      <div className="room-main">
        <div className="room-bar">
          <div className="room-title">
            <span className="room-icon sm">{pub?.icon ?? '🔒'}</span>
            <div>
              <strong>{pub?.name ?? 'Private room'}</strong>
              <small className="muted">
                {snap.status === 'live' ? `${snap.members.length}/${MAX_MEMBERS} studying` : snap.status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}
                {!pub && <> · code <code>{code}</code></>}
              </small>
            </div>
          </div>
          <div className="room-actions">
            <button className="ghost bordered" onClick={copyInvite}>{copied ? '✓ Link copied' : '🔗 Invite'}</button>
            <button className={`ghost bordered ${chatOpen ? 'on' : ''}`} onClick={() => setChatOpen(!chatOpen)}>💬 Chat</button>
            <button className="danger" onClick={onLeave}>Leave</button>
          </div>
        </div>

        <div className={`shared-clock mode-${c.mode}`}>
          <div className="sc-left">
            <span className="sc-mode">{MODE_LABEL[c.mode]}</span>
            <span className="sc-time">{fmtClock(remaining)}</span>
            <span className="sc-sub">{c.endAt ? 'Everyone in this room sees this clock' : 'Clock paused, anyone can start it'}</span>
          </div>
          <div className="sc-right">
            <button className="primary" onClick={() => room.clock({ k: c.endAt ? 'pause' : 'start' })}>{c.endAt ? 'Pause' : 'Start'}</button>
            <button className="ghost" onClick={() => room.clock({ k: 'skip' })} title="Skip to next phase">⏭</button>
            <button className="ghost" onClick={() => room.clock({ k: 'reset' })} title="Restart this phase">↺</button>
            <select
              aria-label="Room timer length"
              value={PRESETS.find((p) => p.focus === c.focus && p.short === c.short)?.label ?? ''}
              onChange={(e) => { const p = PRESETS.find((x) => x.label === e.target.value); if (p) room.clock({ k: 'preset', ...p }); }}
            >
              {!PRESETS.some((p) => p.focus === c.focus && p.short === c.short) && <option value="">{c.focus} / {c.short}</option>}
              {PRESETS.map((p) => <option key={p.label} value={p.label}>{p.label}</option>)}
            </select>
          </div>
          <div className="sc-progress"><div style={{ width: `${(1 - remaining / c.duration) * 100}%` }} /></div>
        </div>

        {mediaNote && <p className="note center">{mediaNote}</p>}

        <div className={`video-grid n${Math.min(snap.members.length || 1, 9)}`}>
          <Tile member={{ id: snap.selfId, name, task, list, todayMin, cam: camOn, mic: micOn, joinedAt: 0 }} stream={media.stream} self />
          {others.map((m) => <Tile key={m.id} member={m} stream={snap.streams[m.id]} />)}
          {snap.status === 'live' && others.length === 0 && (
            <div className="tile invite-tile">
              <p>You're the first one here.</p>
              <button className="ghost bordered" onClick={copyInvite}>{copied ? '✓ Copied' : 'Copy invite link'}</button>
            </div>
          )}
        </div>

        <div className="my-controls">
          <button className={`round-btn ${camOn ? 'on' : 'off'}`} onClick={toggleCam} title={camOn ? 'Turn camera off' : 'Turn camera on'}>
            {camOn ? '📷' : '🚫'}<span>{camOn ? 'Camera on' : 'Camera off'}</span>
          </button>
          <button className={`round-btn ${micOn ? 'on' : 'off'}`} onClick={toggleMic} disabled={!media.hasMic} title={media.hasMic ? (micOn ? 'Mute' : 'Unmute') : 'No microphone'}>
            {micOn ? '🎙️' : '🔇'}<span>{micOn ? 'Mic on' : 'Muted'}</span>
          </button>
        </div>
      </div>

      {chatOpen && <Chat snap={snap} onSend={(t) => room.sendChat(t)} onClose={() => setChatOpen(false)} />}
    </div>
  );
}

function hue(s: string) { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }

function Tile({ member, stream, self }: { member: Member; stream?: MediaStream; self?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [showList, setShowList] = useState(false);
  useEffect(() => {
    if (ref.current && stream && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream, member.cam]);
  const initials = member.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  return (
    <div className={`tile ${self ? 'self' : ''}`}>
      {/* Remote video stays mounted (it carries audio too); hidden when camera is off. */}
      {stream && <video ref={ref} autoPlay playsInline muted={self} className={member.cam ? '' : 'hidden'} />}
      {!member.cam && (
        <div className="avatar" style={{ background: `hsl(${hue(member.name)} 45% 35%)` }}>{initials}</div>
      )}
      {!self && member.cam && !stream && <div className="tile-wait">Connecting video…</div>}
      <div className="tile-info">
        <span className="tile-name">{member.name}{self && ' (you)'} {member.mic ? '🎙️' : ''}</span>
        {member.task && <span className="tile-task">📖 {member.task}</span>}
      </div>
      <div className="tile-badges">
        <span className="tile-time" title="Focused today">⏱ {fmtMin(member.todayMin)}</span>
        {member.list && member.list.length > 0 && (
          <button className="tile-time list-btn" onClick={() => setShowList(!showList)} title="See their public to-do list">
            📋 {member.list.filter((x) => x.done).length}/{member.list.length}
          </button>
        )}
      </div>
      {showList && member.list && (
        <div className="tile-list" onClick={() => setShowList(false)}>
          <strong>{self ? 'Your' : `${member.name}'s`} to-do list</strong>
          <ul>{member.list.map((x, i) => <li key={i} className={x.done ? 'done' : ''}>{x.done ? '✅' : '⬜'} {x.text}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Chat({ snap, onSend, onClose }: { snap: RoomSnapshot; onSend: (t: string) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [snap.chat.length]);
  return (
    <aside className="chat">
      <div className="chat-head">
        <strong>Room chat</strong>
        <button className="icon" onClick={onClose} aria-label="Close chat">✕</button>
      </div>
      <div className="chat-list" ref={list}>
        {snap.chat.length === 0 && <p className="muted center">Say hi 👋 and share what you're studying.</p>}
        {snap.chat.map((m) =>
          m.system ? (
            <div key={m.id} className="chat-sys">{m.text}</div>
          ) : (
            <div key={m.id} className={`chat-msg ${m.from === snap.selfId ? 'mine' : ''}`}>
              <span className="chat-name">{m.from === snap.selfId ? 'You' : m.name}</span>
              <span className="chat-text">{m.text}</span>
            </div>
          ),
        )}
      </div>
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); onSend(text); setText(''); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={snap.status === 'live' ? 'Message the room…' : 'Connecting…'} maxLength={500} disabled={snap.status !== 'live'} />
        <button className="primary" type="submit" disabled={!text.trim()}>Send</button>
      </form>
    </aside>
  );
}

function RoomMessage({ title, body, onLeave }: { title: string; body: string; onLeave: () => void }) {
  return (
    <div className="room-loading">
      <h2>{title}</h2>
      <p className="muted">{body}</p>
      <button className="primary" onClick={onLeave}>Back to lobby</button>
    </div>
  );
}
