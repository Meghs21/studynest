import type { Session, TodoList, TodoStats } from './types';

/** A day "counts" for streaks and consistency once you focus this many minutes. */
export const ACTIVE_DAY_MIN = 15;

export const dayKey = (ts: number | Date) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** Monday-based week key, e.g. the day key of that week's Monday. */
const weekKey = (ts: number) => {
  const d = new Date(ts);
  const offset = (d.getDay() + 6) % 7;
  return dayKey(addDays(d, -offset));
};

export interface Stats {
  todayMin: number;
  weekMin: number; // this calendar week (Mon–Sun)
  totalMin: number;
  bestDayMin: number;
  bestWeekMin: number;
  last7: { key: string; label: string; minutes: number }[];
  streak: number;
  bestStreak: number;
  activeLast7: number;
  activeLast30: number;
  goalDays: number; // days where the daily goal was met
  pomodoros: number; // focus sessions of 25+ min
  earlyBird: number; // sessions started before 7am
  nightOwl: number; // sessions started at/after 10pm
  todoDone: number;
  todoTotal: number;
  todoPct: number;
  todoCompletedTotal: number;
  perfectDays: number;
}

export function computeStats(
  sessions: Session[],
  todos: TodoList,
  todoStats: TodoStats,
  dailyGoal: number,
  now = Date.now(),
): Stats {
  const byDay = new Map<string, number>();
  const byWeek = new Map<string, number>();
  let totalMin = 0, pomodoros = 0, earlyBird = 0, nightOwl = 0;
  for (const s of sessions) {
    const k = dayKey(s.start);
    byDay.set(k, (byDay.get(k) ?? 0) + s.minutes);
    const w = weekKey(s.start);
    byWeek.set(w, (byWeek.get(w) ?? 0) + s.minutes);
    totalMin += s.minutes;
    if (s.minutes >= 25) pomodoros++;
    const h = new Date(s.start).getHours();
    if (h < 7) earlyBird++;
    if (h >= 22) nightOwl++;
  }

  const today = new Date(now);
  const isActive = (d: Date) => (byDay.get(dayKey(d)) ?? 0) >= ACTIVE_DAY_MIN;

  // Current streak: today counts if already active, otherwise the streak is still alive from yesterday.
  let streak = 0;
  let cursor = isActive(today) ? today : addDays(today, -1);
  while (isActive(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }

  // Best streak across all history.
  const activeKeys = [...byDay.entries()].filter(([, m]) => m >= ACTIVE_DAY_MIN).map(([k]) => k).sort();
  let bestStreak = 0, run = 0, prev: string | null = null;
  for (const k of activeKeys) {
    const expected = prev ? dayKey(addDays(new Date(prev + 'T12:00:00'), 1)) : null;
    run = prev && k === expected ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    prev = k;
  }

  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return {
      key: dayKey(d),
      label: i === 6 ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' }),
      minutes: Math.round(byDay.get(dayKey(d)) ?? 0),
    };
  });

  let activeLast30 = 0;
  for (let i = 0; i < 30; i++) if (isActive(addDays(today, -i))) activeLast30++;

  const todoTotal = todos.items.length;
  const todoDone = todos.items.filter((t) => t.done).length;

  return {
    todayMin: byDay.get(dayKey(today)) ?? 0,
    weekMin: byWeek.get(weekKey(now)) ?? 0,
    totalMin,
    bestDayMin: Math.max(0, ...byDay.values()),
    bestWeekMin: Math.max(0, ...byWeek.values()),
    last7,
    streak,
    bestStreak: Math.max(bestStreak, streak),
    activeLast7: last7.filter((d) => d.minutes >= ACTIVE_DAY_MIN).length,
    activeLast30,
    goalDays: [...byDay.values()].filter((m) => m >= dailyGoal).length,
    pomodoros,
    earlyBird,
    nightOwl,
    todoDone,
    todoTotal,
    todoPct: todoTotal ? Math.round((todoDone / todoTotal) * 100) : 0,
    todoCompletedTotal: todoStats.completedTotal,
    perfectDays: todoStats.perfectDays.length,
  };
}

export const fmtMin = (min: number) => {
  const m = Math.round(min);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
};
