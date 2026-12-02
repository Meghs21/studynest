import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocal } from './storage';
import type { Mode, TimerSettings, TimerState } from './types';

// The timer stores an absolute end time instead of counting down tick by tick.
// That makes it accurate in background tabs and survives refreshes, and it is the
// same model the shared room clock will use in step 3 (everyone computes from endAt).

export const durationOf = (m: Mode, s: TimerSettings) =>
  (m === 'focus' ? s.focus : m === 'short' ? s.short : s.long) * 60_000;

function useNow(intervalMs: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!intervalMs) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

interface Callbacks {
  onFocusLogged: (start: number, end: number, minutes: number) => void;
  onPhaseComplete: (finished: Mode, next: Mode) => void;
}

export function useTimer(settings: TimerSettings, cb: Callbacks) {
  const [t, setT] = useLocal<TimerState>('sn.timer', {
    mode: 'focus',
    duration: durationOf('focus', settings),
    remaining: durationOf('focus', settings),
    endAt: null,
    round: 0,
    focusStartedAt: null,
  });
  const tRef = useRef(t);
  tRef.current = t;
  const cbRef = useRef(cb);
  cbRef.current = cb;

  const now = useNow(t.endAt ? 250 : null);
  const remaining = t.endAt ? Math.min(t.duration, Math.max(0, t.endAt - now)) : t.remaining;
  const running = t.endAt !== null;

  const commit = (next: TimerState) => {
    tRef.current = next;
    setT(next);
  };

  /** Log the focused part of the current phase, if it is a focus phase with ≥1 min done. */
  const logFocus = (cur: TimerState, at: number) => {
    if (cur.mode !== 'focus' || !cur.focusStartedAt) return;
    const left = cur.endAt ? Math.max(0, cur.endAt - at) : cur.remaining;
    const focusedMs = cur.duration - left;
    if (focusedMs >= 60_000) {
      cbRef.current.onFocusLogged(cur.focusStartedAt, at, Math.round(focusedMs / 6000) / 10);
    }
  };

  const goTo = (mode: Mode, opts: { round: number; autoStart: boolean }) => {
    const at = Date.now();
    const dur = durationOf(mode, settings);
    commit({
      mode,
      duration: dur,
      remaining: dur,
      endAt: opts.autoStart ? at + dur : null,
      round: opts.round,
      focusStartedAt: opts.autoStart && mode === 'focus' ? at : null,
    });
  };

  const advance = useCallback(
    (completed: boolean) => {
      const cur = tRef.current;
      logFocus(cur, completed && cur.endAt ? Math.min(Date.now(), cur.endAt) : Date.now());
      let round = cur.round;
      let next: Mode = 'focus';
      if (cur.mode === 'focus') {
        if (completed) round += 1;
        next = completed && round % settings.longEvery === 0 ? 'long' : 'short';
      }
      goTo(next, { round, autoStart: completed && settings.autoStart });
      if (completed) cbRef.current.onPhaseComplete(cur.mode, next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings],
  );

  // Phase finished?
  useEffect(() => {
    if (t.endAt && Date.now() >= t.endAt) advance(true);
  }, [now, t.endAt, advance]);

  // Settings changed while idle at the start of a phase → pick up the new length.
  useEffect(() => {
    const cur = tRef.current;
    const dur = durationOf(cur.mode, settings);
    if (!cur.endAt && cur.remaining === cur.duration && dur !== cur.duration) {
      commit({ ...cur, duration: dur, remaining: dur });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.focus, settings.short, settings.long]);

  const start = () => {
    const cur = tRef.current;
    if (cur.endAt) return;
    const at = Date.now();
    commit({ ...cur, endAt: at + cur.remaining, focusStartedAt: cur.focusStartedAt ?? at });
  };
  const pause = () => {
    const cur = tRef.current;
    if (!cur.endAt) return;
    commit({ ...cur, endAt: null, remaining: Math.max(0, cur.endAt - Date.now()) });
  };
  const reset = () => {
    const cur = tRef.current;
    logFocus(cur, Date.now());
    commit({ ...cur, endAt: null, remaining: cur.duration, focusStartedAt: null });
  };
  const skip = () => advance(false);
  const switchMode = (mode: Mode) => {
    const cur = tRef.current;
    if (mode === cur.mode) return;
    logFocus(cur, Date.now());
    goTo(mode, { round: cur.round, autoStart: false });
  };

  return {
    mode: t.mode,
    round: t.round,
    duration: t.duration,
    remaining,
    running,
    start,
    pause,
    toggle: () => (running ? pause() : start()),
    reset,
    skip,
    switchMode,
  };
}

export const fmtClock = (ms: number) => {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
