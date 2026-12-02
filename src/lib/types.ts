// Data shapes are kept close to the future Supabase tables (sessions, todos, profiles)
// so step 2 can swap localStorage for the database without reshaping anything.

export type Mode = 'focus' | 'short' | 'long';

export interface Session {
  id: string;
  start: number; // epoch ms
  end: number; // epoch ms
  minutes: number; // focused minutes (pauses excluded)
}

export interface Todo {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
  doneAt?: number;
}

export interface TodoList {
  visibility: 'private' | 'public';
  items: Todo[];
}

export interface TodoStats {
  completedTotal: number; // survives deleting tasks
  perfectDays: string[]; // day keys where every task (3+) was finished
}

export interface TimerSettings {
  focus: number; // minutes
  short: number;
  long: number;
  longEvery: number; // long break after N focus rounds
  autoStart: boolean;
  chime: boolean;
  dailyGoal: number; // minutes
}

export interface TimerState {
  mode: Mode;
  duration: number; // ms, of the current phase
  remaining: number; // ms, used while paused
  endAt: number | null; // ms; set while running
  round: number; // completed focus rounds
  focusStartedAt: number | null;
}

export const DEFAULT_SETTINGS: TimerSettings = {
  focus: 25,
  short: 5,
  long: 15,
  longEvery: 4,
  autoStart: false,
  chime: true,
  dailyGoal: 120,
};

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
