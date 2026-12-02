// State + pure timer logic shared by the popup and the background service worker.
// Everything lives in chrome.storage.local, so the timer keeps running when the
// popup is closed: the background worker sets an alarm for the end time.

import type { Mode, Session, Todo, TodoStats } from '../../src/lib/types';
import { uid } from '../../src/lib/types';

export interface ExtSettings {
  focus: number;
  short: number;
  long: number;
  longEvery: number;
  autoStart: boolean;
  notify: boolean;
  dailyGoal: number;
  webAppUrl: string;
}

export interface ExtTimer {
  mode: Mode;
  duration: number;
  remaining: number;
  endAt: number | null;
  round: number;
  focusStartedAt: number | null;
}

export interface ExtState {
  settings: ExtSettings;
  timer: ExtTimer;
  sessions: Session[];
  todos: Todo[];
  todoStats: TodoStats;
  currentTaskId: string | null;
}

export const DEFAULTS: ExtSettings = {
  focus: 25, short: 5, long: 15, longEvery: 4, autoStart: false, notify: true, dailyGoal: 120,
  webAppUrl: 'http://localhost:5173',
};

export const durOf = (m: Mode, s: ExtSettings) => (m === 'focus' ? s.focus : m === 'short' ? s.short : s.long) * 60_000;

export function initialState(): ExtState {
  const d = durOf('focus', DEFAULTS);
  return {
    settings: DEFAULTS,
    timer: { mode: 'focus', duration: d, remaining: d, endAt: null, round: 0, focusStartedAt: null },
    sessions: [],
    todos: [],
    todoStats: { completedTotal: 0, perfectDays: [] },
    currentTaskId: null,
  };
}

export async function load(): Promise<ExtState> {
  const raw = (await chrome.storage.local.get('state')).state as Partial<ExtState> | undefined;
  const base = initialState();
  if (!raw) return base;
  return { ...base, ...raw, settings: { ...base.settings, ...raw.settings }, timer: { ...base.timer, ...raw.timer } };
}

export const save = (s: ExtState) => chrome.storage.local.set({ state: s });

export const remainingOf = (t: ExtTimer, now = Date.now()) =>
  t.endAt ? Math.min(t.duration, Math.max(0, t.endAt - now)) : t.remaining;

/** Log focused time of the current focus phase (≥ 1 minute). */
function logFocus(s: ExtState, at: number): ExtState {
  const t = s.timer;
  if (t.mode !== 'focus' || !t.focusStartedAt) return s;
  const focusedMs = t.duration - remainingOf(t, at);
  if (focusedMs < 60_000) return s;
  const minutes = Math.round(focusedMs / 6000) / 10;
  return { ...s, sessions: [...s.sessions, { id: uid(), start: t.focusStartedAt, end: at, minutes }].slice(-5000) };
}

function goTo(s: ExtState, mode: Mode, round: number, autoStart: boolean, now: number): ExtState {
  const d = durOf(mode, s.settings);
  return {
    ...s,
    timer: { mode, duration: d, remaining: d, round, endAt: autoStart ? now + d : null, focusStartedAt: autoStart && mode === 'focus' ? now : null },
  };
}

export function advance(s: ExtState, completed: boolean, now = Date.now()): ExtState {
  const t = s.timer;
  const at = completed && t.endAt ? Math.min(now, t.endAt) : now;
  let next = logFocus(s, at);
  let round = t.round;
  let mode: Mode = 'focus';
  if (t.mode === 'focus') {
    if (completed) round += 1;
    mode = completed && round % s.settings.longEvery === 0 ? 'long' : 'short';
  }
  next = goTo(next, mode, round, completed && s.settings.autoStart, now);
  return next;
}

export function start(s: ExtState, now = Date.now()): ExtState {
  const t = s.timer;
  if (t.endAt) return s;
  return { ...s, timer: { ...t, endAt: now + t.remaining, focusStartedAt: t.focusStartedAt ?? now } };
}
export function pause(s: ExtState, now = Date.now()): ExtState {
  const t = s.timer;
  if (!t.endAt) return s;
  return { ...s, timer: { ...t, endAt: null, remaining: Math.max(0, t.endAt - now) } };
}
export function reset(s: ExtState, now = Date.now()): ExtState {
  const next = logFocus(s, now);
  return { ...next, timer: { ...next.timer, endAt: null, remaining: next.timer.duration, focusStartedAt: null } };
}
export function switchMode(s: ExtState, mode: Mode, now = Date.now()): ExtState {
  if (mode === s.timer.mode) return s;
  return goTo(logFocus(s, now), mode, s.timer.round, false, now);
}
/** Settings changed: update idle phase length. */
export function applySettings(s: ExtState, settings: ExtSettings): ExtState {
  const next = { ...s, settings };
  const t = s.timer;
  const d = durOf(t.mode, settings);
  if (!t.endAt && t.remaining === t.duration && d !== t.duration) next.timer = { ...t, duration: d, remaining: d };
  return next;
}

export const fmtClock = (ms: number) => {
  const total = Math.ceil(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

export const LABEL: Record<Mode, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' };
