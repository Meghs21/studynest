import './shim';
import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { chime } from '../../src/lib/audio';
import { computeStats, dayKey, fmtMin } from '../../src/lib/stats';
import type { Mode } from '../../src/lib/types';
import { uid } from '../../src/lib/types';
import {
  advance, applySettings, fmtClock, LABEL, load, pause, remainingOf, reset, save, start, switchMode,
  type ExtSettings, type ExtState,
} from './shared';
import { SoundsTab, useSound } from './SoundsTab';
import { audible } from './sound';
import './popup.css';

/** Opens (or focuses) the small always-visible timer window. */
async function openMini() {
  if (!chrome.runtime?.id) { window.open('mini.html', 'studynest-mini', 'width=300,height=150'); return; }
  const url = chrome.runtime.getURL('mini.html');
  const open = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB], documentUrls: [url] });
  const wid = open.find((c) => c.windowId >= 0)?.windowId;
  if (wid != null) await chrome.windows.update(wid, { focused: true, state: 'normal' });
  else await chrome.windows.create({ url, type: 'popup', width: 300, height: 190, focused: true });
  window.close();
}

function useExtState() {
  const [s, setS] = useState<ExtState | null>(null);
  useEffect(() => {
    load().then(setS);
    const on = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && c.state?.newValue) setS(c.state.newValue as ExtState);
    };
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }, []);
  const update = (fn: (s: ExtState) => ExtState) => setS((cur) => {
    if (!cur) return cur;
    const next = fn(cur);
    save(next);
    return next;
  });
  return [s, update] as const;
}

function useNow(ms: number | null) {
  const [n, setN] = useState(Date.now());
  useEffect(() => {
    if (!ms) return;
    setN(Date.now());
    const id = setInterval(() => setN(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return n;
}

type Tab = 'timer' | 'todo' | 'sounds' | 'settings';

function Popup() {
  const [s, update] = useExtState();
  const [snd, setSnd] = useSound();
  const [tab, setTab] = useState<Tab>('timer');
  const now = useNow(s?.timer.endAt ? 250 : null);
  const lastMode = useRef<Mode | null>(null);

  // If the popup is open when a phase ends, advance here (and chime).
  useEffect(() => {
    if (s?.timer.endAt && now >= s.timer.endAt) update((x) => (x.timer.endAt && Date.now() >= x.timer.endAt ? advance(x, true) : x));
  }, [now, s?.timer.endAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!s) return;
    if (lastMode.current && lastMode.current !== s.timer.mode) { try { chime(lastMode.current !== 'focus'); } catch { /* audio blocked */ } }
    lastMode.current = s.timer.mode;
  }, [s?.timer.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(
    () => (s ? computeStats(s.sessions, { visibility: 'private', items: s.todos }, s.todoStats, s.settings.dailyGoal) : null),
    [s?.sessions, s?.todos, s?.todoStats, s?.settings.dailyGoal], // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (!s || !stats || !snd) return <div className="pop loading">Loading…</div>;

  const t = s.timer;
  const remaining = remainingOf(t, now);
  const running = !!t.endAt;
  const progress = 1 - remaining / t.duration;
  const R = 70, C = 2 * Math.PI * R;
  const currentTask = s.todos.find((x) => x.id === s.currentTaskId && !x.done)?.text;
  const openTodos = s.todos.filter((x) => !x.done).length;
  const goalPct = Math.min(100, (stats.todayMin / s.settings.dailyGoal) * 100);

  return (
    <div className={`pop mode-${t.mode}`}>
      <header className="pop-head">
        <span className="brand">🪺 StudyNest</span>
        <button className="pin-btn" title="Mini timer that stays on screen" onClick={openMini}>📌 Mini</button>
        <span className="chips">
          <span className="chip" title="Streak">🔥 {stats.streak}</span>
          <span className="chip" title="Today vs goal"><span className="mini"><span style={{ width: `${goalPct}%` }} /></span>{fmtMin(stats.todayMin)}</span>
        </span>
      </header>

      <nav className="pop-tabs">
        <button className={tab === 'timer' ? 'on' : ''} onClick={() => setTab('timer')}>⏱ Timer</button>
        <button className={tab === 'todo' ? 'on' : ''} onClick={() => setTab('todo')}>📝 To-do{openTodos > 0 && <span className="count">{openTodos}</span>}</button>
        <button className={tab === 'sounds' ? 'on' : ''} onClick={() => setTab('sounds')}>🎧{audible(snd) && <span className="live-dot" />}</button>
        <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>⚙️</button>
      </nav>

      {tab === 'timer' && (
        <section className="timer">
          <div className="modes">
            {(['focus', 'short', 'long'] as Mode[]).map((m) => (
              <button key={m} className={t.mode === m ? 'on' : ''} onClick={() => update((x) => switchMode(x, m))}>{LABEL[m]}</button>
            ))}
          </div>
          <div className="ring">
            <svg viewBox="0 0 160 160" aria-hidden>
              <circle cx="80" cy="80" r={R} className="track" />
              <circle cx="80" cy="80" r={R} className="prog" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 80 80)" />
            </svg>
            <div className="ring-c">
              <div className="clock">{fmtClock(remaining)}</div>
              <div className="sub">Round {(t.round % s.settings.longEvery) + 1} of {s.settings.longEvery}</div>
            </div>
          </div>
          {currentTask && t.mode === 'focus' && <div className="task">🎯 {currentTask}</div>}
          <div className="controls">
            <button className="ghost" onClick={() => update(reset)} title="Reset">↺</button>
            <button className="primary" onClick={() => update(running ? pause : start)}>{running ? 'Pause' : 'Start'}</button>
            <button className="ghost" onClick={() => update((x) => advance(x, false))} title="Skip">⏭</button>
          </div>
          <p className="hint">Keeps running when this popup is closed · Alt+Shift+P to start/pause</p>
          <button className="rooms-btn" onClick={() => { if (/^https?:\/\//.test(s.settings.webAppUrl)) chrome.tabs.create({ url: `${s.settings.webAppUrl.replace(/\/+$/, '')}/#/` }); }}>
            👥 Study live with people → open StudyNest rooms
          </button>
        </section>
      )}

      {tab === 'todo' && <Todos s={s} update={update} />}
      {tab === 'sounds' && <SoundsTab s={snd} update={setSnd} />}
      {tab === 'settings' && <Settings settings={s.settings} onChange={(v) => update((x) => applySettings(x, v))} />}
    </div>
  );
}

function Todos({ s, update }: { s: ExtState; update: (fn: (s: ExtState) => ExtState) => void }) {
  const [text, setText] = useState('');
  const done = s.todos.filter((t) => t.done).length;
  const pct = s.todos.length ? Math.round((done / s.todos.length) * 100) : 0;

  const add = () => {
    const v = text.trim().slice(0, 200);
    if (!v) return;
    update((x) => ({ ...x, todos: [...x.todos, { id: uid(), text: v, done: false, createdAt: Date.now() }] }));
    setText('');
  };
  const toggle = (id: string) => update((x) => {
    const item = x.todos.find((t) => t.id === id);
    const completing = !!item && !item.done;
    const todos = x.todos.map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: !t.done ? Date.now() : undefined } : t));
    let todoStats = completing ? { ...x.todoStats, completedTotal: x.todoStats.completedTotal + 1 } : x.todoStats;
    const today = dayKey(Date.now());
    if (todos.length >= 3 && todos.every((t) => t.done) && !todoStats.perfectDays.includes(today)) {
      todoStats = { ...todoStats, perfectDays: [...todoStats.perfectDays, today] };
    }
    return { ...x, todos, todoStats, currentTaskId: completing && x.currentTaskId === id ? null : x.currentTaskId };
  });

  return (
    <section className="todos">
      <div className="progress"><div className="bar"><div style={{ width: `${pct}%` }} /></div><span>{done}/{s.todos.length} · {pct}%</span></div>
      <form className="add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input autoFocus value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Add a task…" />
        <button className="primary" type="submit">Add</button>
      </form>
      {s.todos.length === 0 ? <p className="empty">Nothing yet. What do you want to get done?</p> : (
        <ul>
          {s.todos.map((t) => (
            <li key={t.id} className={`${t.done ? 'done' : ''} ${s.currentTaskId === t.id ? 'cur' : ''}`}>
              <label><input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} /><span>{t.text}</span></label>
              {!t.done && (
                <button className="icon" title="Focus on this" onClick={() => update((x) => ({ ...x, currentTaskId: x.currentTaskId === t.id ? null : t.id }))}>🎯</button>
              )}
              <button className="icon" title="Delete" onClick={() => update((x) => ({ ...x, todos: x.todos.filter((y) => y.id !== t.id), currentTaskId: x.currentTaskId === t.id ? null : x.currentTaskId }))}>✕</button>
            </li>
          ))}
        </ul>
      )}
      {done > 0 && <button className="link" onClick={() => update((x) => ({ ...x, todos: x.todos.filter((t) => !t.done) }))}>Clear completed</button>}
    </section>
  );
}

function Settings({ settings, onChange }: { settings: ExtSettings; onChange: (s: ExtSettings) => void }) {
  const num = (k: 'focus' | 'short' | 'long' | 'longEvery' | 'dailyGoal', label: string, min: number, max: number) => (
    <label className="row"><span>{label}</span>
      <input type="number" min={min} max={max} value={settings[k]} onChange={(e) => {
        const v = Math.round(+e.target.value);
        if (v >= min && v <= max) onChange({ ...settings, [k]: v });
      }} />
    </label>
  );
  return (
    <section className="settings">
      {num('focus', 'Focus (min)', 1, 180)}
      {num('short', 'Short break (min)', 1, 60)}
      {num('long', 'Long break (min)', 1, 90)}
      {num('longEvery', 'Long break after (rounds)', 2, 10)}
      {num('dailyGoal', 'Daily goal (min)', 15, 960)}
      <label className="row"><span>Auto-start next phase</span><input type="checkbox" checked={settings.autoStart} onChange={(e) => onChange({ ...settings, autoStart: e.target.checked })} /></label>
      <label className="row"><span>Notifications</span><input type="checkbox" checked={settings.notify} onChange={(e) => onChange({ ...settings, notify: e.target.checked })} /></label>
      <div className="presets">
        <button onClick={() => onChange({ ...settings, focus: 25, short: 5, long: 15, longEvery: 4 })}>25/5</button>
        <button onClick={() => onChange({ ...settings, focus: 50, short: 10, long: 30, longEvery: 3 })}>50/10</button>
        <button onClick={() => onChange({ ...settings, focus: 90, short: 20, long: 30, longEvery: 2 })}>90/20</button>
      </div>
      <label className="col"><span>StudyNest web app address</span>
        <input value={settings.webAppUrl} onChange={(e) => onChange({ ...settings, webAppUrl: e.target.value.trim() })} />
        <small>Change this once StudyNest is online (e.g. your Vercel link).</small>
      </label>
    </section>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Popup /></StrictMode>);
