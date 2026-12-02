import type { Stats } from './stats';

export const TIERS = ['Bronze', 'Silver', 'Gold'] as const;

export interface MedalDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  unit: string;
  goals: [number, number, number]; // bronze, silver, gold thresholds
  value: (s: Stats) => number;
}

export const MEDALS: MedalDef[] = [
  { id: 'streak', name: 'On Fire', icon: '🔥', desc: 'Study 15+ min on consecutive days', unit: 'day streak', goals: [3, 7, 30], value: (s) => s.bestStreak },
  { id: 'daily', name: 'Deep Diver', icon: '🤿', desc: 'Hours focused in a single day', unit: 'hours in a day', goals: [2, 4, 6], value: (s) => s.bestDayMin / 60 },
  { id: 'weekly', name: 'Weekly Warrior', icon: '🗓️', desc: 'Hours focused in one week (Mon–Sun)', unit: 'hours in a week', goals: [5, 15, 30], value: (s) => s.bestWeekMin / 60 },
  { id: 'total', name: 'Scholar', icon: '🎓', desc: 'Total hours focused, ever', unit: 'total hours', goals: [10, 50, 200], value: (s) => s.totalMin / 60 },
  { id: 'consistency', name: 'Consistency', icon: '📅', desc: 'Active days in the last 30', unit: 'of 30 days', goals: [10, 20, 28], value: (s) => s.activeLast30 },
  { id: 'goal', name: 'Goal Getter', icon: '🎯', desc: 'Days you hit your daily goal', unit: 'goal days', goals: [3, 14, 50], value: (s) => s.goalDays },
  { id: 'tasks', name: 'Task Crusher', icon: '✅', desc: 'To-dos completed, ever', unit: 'tasks done', goals: [10, 50, 200], value: (s) => s.todoCompletedTotal },
  { id: 'sweep', name: 'Clean Sweep', icon: '🧹', desc: 'Days you finished every task (3+ on the list)', unit: 'perfect days', goals: [1, 7, 30], value: (s) => s.perfectDays },
  { id: 'pomodoro', name: 'Tomato Farmer', icon: '🍅', desc: 'Focus sessions of 25+ minutes', unit: 'sessions', goals: [10, 100, 500], value: (s) => s.pomodoros },
  { id: 'early', name: 'Early Bird', icon: '🌅', desc: 'Sessions started before 7 am', unit: 'sessions', goals: [5, 20, 50], value: (s) => s.earlyBird },
  { id: 'night', name: 'Night Owl', icon: '🦉', desc: 'Sessions started after 10 pm', unit: 'sessions', goals: [5, 20, 50], value: (s) => s.nightOwl },
];

/** -1 = locked, 0 = bronze, 1 = silver, 2 = gold */
export const tierFor = (m: MedalDef, s: Stats) => {
  const v = m.value(s);
  return m.goals.reduce((tier, g, i) => (v >= g ? i : tier), -1);
};
