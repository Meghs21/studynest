import { useEffect, useMemo, useRef, useState } from 'react';
import { AuthPage, Avatar } from './components/AuthPage';
import { FriendsPage } from './components/FriendsPage';
import { Lobby } from './components/Lobby';
import { ProfilePage } from './components/ProfilePage';
import { backendReady, signOut } from './lib/api';
import { useAuth } from './lib/useAuth';
import { useCloudSync } from './lib/useCloudSync';
import { useFriends } from './lib/useFriends';
import { RoomView } from './components/RoomView';
import { MedalsPanel } from './components/MedalsPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { SoundPanel, type Volumes } from './components/SoundPanel';
import { StatsPanel } from './components/StatsPanel';
import { Timer } from './components/Timer';
import { TodoPanel } from './components/TodoPanel';
import * as audio from './lib/audio';
import { MEDALS, TIERS, tierFor } from './lib/medals';
import { computeStats, dayKey, fmtMin } from './lib/stats';
import { useLocal } from './lib/storage';
import { DEFAULT_SETTINGS, uid, type Session, type TimerSettings, type TodoList, type TodoStats } from './lib/types';
import { fmtClock, useTimer } from './lib/useTimer';

type PanelId = 'todo' | 'sounds' | 'stats' | 'medals' | 'settings';

const PANELS: { id: PanelId; icon: string; label: string; key: string }[] = [
  { id: 'todo', icon: '📝', label: 'To-do', key: 't' },
  { id: 'sounds', icon: '🎧', label: 'Sounds', key: 'm' },
  { id: 'stats', icon: '📊', label: 'Stats', key: 's' },
  { id: 'medals', icon: '🏅', label: 'Medals', key: 'a' },
  { id: 'settings', icon: '⚙️', label: 'Settings', key: ',' },
];

const ZERO_VOLUMES = Object.fromEntries(audio.SOUNDS.map((s) => [s.id, 0])) as Volumes;

interface Toast { id: string; text: string }

type Route =
  | { page: 'lobby' } | { page: 'solo' } | { page: 'room'; code: string }
  | { page: 'login' } | { page: 'friends' } | { page: 'profile'; username?: string };
function parseRoute(hash: string): Route {
  const m = hash.match(/^#\/room\/([a-z0-9-]{3,32})$/);
  if (m) return { page: 'room', code: m[1] };
  const u = hash.match(/^#\/u\/([a-z0-9_]{3,20})$/);
  if (u) return { page: 'profile', username: u[1] };
  if (hash === '#/solo') return { page: 'solo' };
  if (hash === '#/login') return { page: 'login' };
  if (hash === '#/friends') return { page: 'friends' };
  if (hash === '#/profile') return { page: 'profile' };
  return { page: 'lobby' };
}
function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parseRoute(hash);
}
const go = (h: string) => { location.hash = h; };

export default function App() {
  const [settings, setSettings] = useLocal<TimerSettings>('sn.settings', DEFAULT_SETTINGS);
  const [sessions, setSessions] = useLocal<Session[]>('sn.sessions', []);
  const [todos, setTodos] = useLocal<TodoList>('sn.todos', { visibility: 'private', items: [] });
  const [todoStats, setTodoStats] = useLocal<TodoStats>('sn.todoStats', { completedTotal: 0, perfectDays: [] });
  const [earned, setEarned] = useLocal<Record<string, number>>('sn.medals', {});
  const [currentTaskId, setCurrentTaskId] = useLocal<string | null>('sn.currentTask', null);
  const [volumes, setVolumes] = useLocal<Volumes>('sn.volumes', ZERO_VOLUMES);
  const [master, setMaster] = useLocal('sn.master', 0.8);
  const [playing, setPlaying] = useState(false); // browsers need a click before audio can start
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [localName, setName] = useLocal('sn.name', '');
  const auth = useAuth();
  const me = auth.profile;
  const name = me?.display_name ?? localName;
  const friends = useFriends(me?.id ?? null);
  const route = useRoute();
  const routeRef = useRef(route);
  routeRef.current = route;
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = (text: string) => {
    const id = uid();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const notify = (title: string, body: string) => {
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      new Notification(title, { body });
    }
  };

  const timer = useTimer(settings, {
    onFocusLogged: (start, end, minutes) => setSessions((s) => [...s, { id: uid(), start, end, minutes }]),
    onPhaseComplete: (finished, next) => {
      if (settings.chime) audio.chime(finished !== 'focus');
      const msg = finished === 'focus' ? `Nice work! Time for a ${next === 'long' ? 'long' : 'short'} break.` : 'Break over, back to focus.';
      toast(msg);
      notify('StudyNest', msg);
    },
  });

  const syncStatus = useCloudSync({
    profile: me, saveProfile: auth.saveProfile,
    sessions, setSessions, todos, setTodos, settings, setSettings, earned, setEarned, todoStats, setTodoStats,
  });

  // Privacy edits on the profile page drive the local to-do visibility.
  useEffect(() => {
    if (me) setTodos((t) => (t.visibility === me.todo_visibility ? t : { ...t, visibility: me.todo_visibility }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.todo_visibility]);

  const doSignOut = async () => {
    await signOut();
    // Don't leave one person's study data on a shared device.
    ['sn.sessions', 'sn.todos', 'sn.todoStats', 'sn.medals', 'sn.currentTask'].forEach((k) => localStorage.removeItem(k));
    location.hash = '#/';
    location.reload();
  };

  const stats = useMemo(
    () => computeStats(sessions, todos, todoStats, settings.dailyGoal),
    [sessions, todos, todoStats, settings.dailyGoal],
  );

  // Award medals. Earned tiers are kept forever, even if the underlying number drops.
  const mountedAt = useRef(Date.now());
  useEffect(() => {
    const updates: Record<string, number> = {};
    for (const m of MEDALS) {
      const tier = tierFor(m, stats);
      if (tier > (earned[m.id] ?? -1)) updates[m.id] = tier;
    }
    if (Object.keys(updates).length) {
      setEarned((e) => ({ ...e, ...updates }));
      if (Date.now() - mountedAt.current > 1500) {
        for (const [id, tier] of Object.entries(updates)) {
          const m = MEDALS.find((x) => x.id === id)!;
          toast(`${m.icon} Medal unlocked: ${m.name} (${TIERS[tier]})`);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats]);

  // Clean Sweep: every task on a list of 3+ done today.
  useEffect(() => {
    const today = dayKey(Date.now());
    if (todos.items.length >= 3 && todos.items.every((t) => t.done) && !todoStats.perfectDays.includes(today)) {
      setTodoStats((s) => ({ ...s, perfectDays: [...s.perfectDays, today] }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todos]);

  // Sounds
  useEffect(() => {
    if (!playing) return;
    audio.SOUNDS.forEach((s) => audio.setVolume(s.id, volumes[s.id] ?? 0));
  }, [volumes, playing]);
  useEffect(() => { if (playing) audio.setMaster(master); }, [master, playing]);
  useEffect(() => { if (playing) audio.setPaused(false); else audio.setPaused(true).catch(() => {}); }, [playing]);

  // Tab title shows the countdown
  useEffect(() => {
    document.title = timer.running ? `${fmtClock(timer.remaining)} · ${timer.mode === 'focus' ? 'Focus' : 'Break'} | StudyNest` : 'StudyNest';
  }, [timer.remaining, timer.running, timer.mode]);

  // Keyboard shortcuts
  const timerRef = useRef(timer);
  timerRef.current = timer;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') { if (routeRef.current.page === 'solo') { e.preventDefault(); timerRef.current.toggle(); } }
      else if (e.key === 'Escape') setPanel(null);
      else {
        const p = PANELS.find((x) => x.key === e.key.toLowerCase());
        if (p) { e.preventDefault(); setPanel((cur) => (cur === p.id ? null : p.id)); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startWithPermission = () => {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  };

  const currentTask = todos.items.find((t) => t.id === currentTaskId && !t.done)?.text;
  const publicList = todos.visibility === 'public' ? todos.items.slice(0, 30).map((t) => ({ text: t.text, done: t.done })) : undefined;
  const goalPct = Math.min(100, (stats.todayMin / settings.dailyGoal) * 100);
  const openPanel = PANELS.find((p) => p.id === panel);

  return (
    <div className={`app page-${route.page} mode-${route.page === 'solo' ? timer.mode : 'focus'}`} onClickCapture={startWithPermission}>
      <header className="topbar">
        <div className="brand-nav">
          <button className="brand" onClick={() => go('#/')}>🪺 StudyNest</button>
          <nav className="nav">
            <button className={route.page === 'lobby' ? 'active' : ''} onClick={() => go('#/')}>Rooms</button>
            <button className={route.page === 'solo' ? 'active' : ''} onClick={() => go('#/solo')}>Solo</button>
            {me && (
              <button className={route.page === 'friends' ? 'active' : ''} onClick={() => go('#/friends')}>
                Friends{friends.incoming.length > 0 && <span className="nav-badge">{friends.incoming.length}</span>}
              </button>
            )}
          </nav>
        </div>
        <div className="chips">
          <span className="chip stat" title="Current streak">🔥 {stats.streak} day{stats.streak === 1 ? '' : 's'}</span>
          <span className="chip stat goal" title="Today's focus vs. daily goal">
            <span className="mini-bar"><span style={{ width: `${goalPct}%` }} /></span>
            {fmtMin(stats.todayMin)} / {fmtMin(settings.dailyGoal)}
          </span>
          {me ? (
            <button className="me-btn" onClick={() => go('#/profile')} title={`Signed in as @${me.username}${syncStatus === 'error' ? ' · sync problem, will retry' : ''}`}>
              <Avatar emoji={me.avatar_emoji} color={me.avatar_color} size={30} />
              {syncStatus === 'syncing' && <span className="sync-dot" />}
              {syncStatus === 'error' && <span className="sync-dot err" />}
            </button>
          ) : !auth.loading && (
            <button className="chip signin" onClick={() => go('#/login')}>{backendReady ? 'Sign in' : 'Sign in (setup)'}</button>
          )}
        </div>
      </header>

      {route.page === 'lobby' && (
        <main className="scroll-main">
          <Lobby name={name} setName={setName} onJoin={(code) => go(`#/room/${code}`)} onSolo={() => go('#/solo')} />
        </main>
      )}
      {route.page === 'login' && (
        <main className="scroll-main">
          {me ? <p className="muted center">You're signed in as @{me.username}.</p> : <AuthPage onDone={() => go('#/')} />}
        </main>
      )}
      {(route.page === 'friends' || route.page === 'profile') && (
        <main className="scroll-main">
          {auth.loading ? <p className="muted center">Loading…</p> : !me ? <AuthPage onDone={() => {}} /> : route.page === 'friends' ? (
            <FriendsPage me={me} friends={friends} openProfile={(u) => go(`#/u/${u}`)} />
          ) : (
            <ProfilePage
              me={me}
              username={route.username}
              myStats={stats}
              myEarned={earned}
              friends={friends}
              saveProfile={auth.saveProfile}
              onSignOut={doSignOut}
            />
          )}
        </main>
      )}
      {route.page === 'solo' && (
        <main className="stage">
          <Timer timer={timer} longEvery={settings.longEvery} currentTask={currentTask} onOpenSettings={() => setPanel('settings')} />
        </main>
      )}
      {route.page === 'room' && (
        name.trim() ? (
          <main className="room-wrap">
            <RoomView
              key={route.code}
              code={route.code}
              name={name.trim()}
              task={currentTask ?? ''}
              list={publicList}
              todayMin={stats.todayMin}
              settings={settings}
              onLeave={() => go('#/')}
              onFocusLogged={(start, end, minutes) => setSessions((s) => [...s, { id: uid(), start, end, minutes }])}
              onPhaseChange={(from, to) => {
                if (settings.chime) audio.chime(from !== 'focus');
                const msg = to === 'focus' ? 'Room break over, back to focus 💪' : `Focus block done! ${to === 'long' ? 'Long' : 'Short'} break for the room.`;
                toast(msg);
                notify('StudyNest room', msg);
              }}
            />
          </main>
        ) : (
          <main className="scroll-main">
            <NamePrompt onDone={setName} />
          </main>
        )
      )}

      <nav className="dock" aria-label="Tools">
        {PANELS.map((p) => (
          <button
            key={p.id}
            className={`dock-btn ${panel === p.id ? 'active' : ''}`}
            onClick={() => setPanel(panel === p.id ? null : p.id)}
            title={`${p.label} (${p.key === ',' ? ',' : p.key.toUpperCase()})`}
          >
            <span className="dock-icon">{p.icon}</span>
            <span className="dock-label">{p.label}</span>
            {p.id === 'todo' && todos.items.some((t) => !t.done) && <span className="badge">{todos.items.filter((t) => !t.done).length}</span>}
            {p.id === 'sounds' && playing && Object.values(volumes).some((v) => v > 0) && <span className="badge dot-badge" />}
          </button>
        ))}
      </nav>

      {panel && <div className="scrim" onClick={() => setPanel(null)} />}
      <aside className={`drawer ${panel ? 'open' : ''}`} aria-hidden={!panel}>
        {openPanel && (
          <>
            <div className="drawer-head">
              <h2>{openPanel.icon} {openPanel.label}</h2>
              <button className="icon" onClick={() => setPanel(null)} aria-label="Close">✕</button>
            </div>
            {panel === 'todo' && (
              <TodoPanel
                list={todos}
                setList={setTodos}
                currentTaskId={currentTaskId}
                setCurrentTaskId={setCurrentTaskId}
                onCompleted={() => setTodoStats((s) => ({ ...s, completedTotal: s.completedTotal + 1 }))}
              />
            )}
            {panel === 'sounds' && (
              <SoundPanel volumes={volumes} setVolumes={setVolumes} master={master} setMaster={setMaster} playing={playing} setPlaying={setPlaying} />
            )}
            {panel === 'stats' && <StatsPanel stats={stats} dailyGoal={settings.dailyGoal} />}
            {panel === 'medals' && <MedalsPanel stats={stats} earned={earned} />}
            {panel === 'settings' && (
              <SettingsPanel
                settings={settings}
                setSettings={setSettings}
                onResetData={() => {
                  Object.keys(localStorage).filter((k) => k.startsWith('sn.')).forEach((k) => localStorage.removeItem(k));
                  location.reload();
                }}
              />
            )}
          </>
        )}
      </aside>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}
      </div>
    </div>
  );
}

function NamePrompt({ onDone }: { onDone: (n: string) => void }) {
  const [v, setV] = useState('');
  return (
    <form className="name-prompt panel-card" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onDone(v.trim()); }}>
      <h2>You've been invited to study 👋</h2>
      <p className="muted">Pick a display name so the room knows who you are.</p>
      <input autoFocus value={v} maxLength={40} onChange={(e) => setV(e.target.value)} placeholder="Your name" />
      <button className="primary" type="submit" disabled={!v.trim()}>Join room</button>
    </form>
  );
}
