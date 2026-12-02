import { useEffect, useRef, useState } from 'react';
import { fetchSessions, fetchTodos, saveTodos, uploadSessions, type Profile } from './api';
import type { Session, TimerSettings, TodoList, TodoStats } from './types';

// Keeps localStorage (fast, works offline) and the user's account in step.
//  • On sign-in: merge. Anything studied as a guest on this device is uploaded,
//    anything from other devices is pulled down.
//  • After that: new sessions are uploaded, to-do/settings/medal changes are
//    saved a moment after they happen.

type Set<T> = (fn: (v: T) => T) => void;

interface Args {
  profile: Profile | null;
  saveProfile: (p: Partial<Profile>) => Promise<Profile>;
  sessions: Session[]; setSessions: Set<Session[]>;
  todos: TodoList; setTodos: Set<TodoList>;
  settings: TimerSettings; setSettings: Set<TimerSettings>;
  earned: Record<string, number>; setEarned: Set<Record<string, number>>;
  todoStats: TodoStats; setTodoStats: Set<TodoStats>;
}

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'error';

function useDebounced(fn: () => void, deps: unknown[], ms: number, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);
}

export function useCloudSync(a: Args): SyncStatus {
  const userId = a.profile?.id ?? null;
  const [ready, setReady] = useState<string | null>(null); // user id whose initial merge finished
  const [status, setStatus] = useState<SyncStatus>('off');
  const uploaded = useRef(new Set<string>());
  const latest = useRef(a);
  latest.current = a;

  // Initial merge on sign-in
  useEffect(() => {
    if (!userId) { setReady(null); setStatus('off'); return; }
    let cancelled = false;
    (async () => {
      setStatus('syncing');
      const cur = latest.current;
      const p = cur.profile!;
      const [remoteSessions, remoteTodos] = await Promise.all([fetchSessions(userId), fetchTodos(userId)]);
      if (cancelled) return;

      // Sessions: union by id, upload local-only ones.
      const remoteIds = new Set(remoteSessions.map((s) => s.id));
      const localOnly = cur.sessions.filter((s) => !remoteIds.has(s.id));
      await uploadSessions(localOnly);
      uploaded.current = new Set([...remoteIds, ...localOnly.map((s) => s.id)]);
      cur.setSessions(() => [...remoteSessions, ...localOnly].sort((x, y) => x.start - y.start));

      // To-dos: the account wins if it has any; otherwise keep (and upload) this device's list.
      if (remoteTodos.length) cur.setTodos(() => ({ visibility: p.todo_visibility, items: remoteTodos }));
      else {
        cur.setTodos((t) => ({ ...t, visibility: p.todo_visibility }));
        await saveTodos(userId, cur.todos.items);
      }

      // Settings + medals: account wins if set, otherwise upload this device's.
      const hasSettings = p.settings && Object.keys(p.settings).length > 0;
      if (hasSettings) cur.setSettings((s) => ({ ...s, ...p.settings }));
      const pe = p.progress?.earned ?? {};
      cur.setEarned((e) => {
        const merged = { ...e };
        for (const [k, v] of Object.entries(pe)) merged[k] = Math.max(merged[k] ?? -1, v);
        return merged;
      });
      cur.setTodoStats((s) => ({
        completedTotal: Math.max(s.completedTotal, p.progress?.completedTotal ?? 0),
        perfectDays: [...new Set([...s.perfectDays, ...(p.progress?.perfectDays ?? [])])],
      }));
      if (!cancelled) { setReady(userId); setStatus('synced'); }
    })().catch(() => !cancelled && setStatus('error'));
    return () => { cancelled = true; };
  }, [userId]);

  const live = !!userId && ready === userId;
  const guard = (p: Promise<unknown>) => { setStatus('syncing'); p.then(() => setStatus('synced'), () => setStatus('error')); };

  // New sessions → upload
  useEffect(() => {
    if (!live) return;
    const fresh = a.sessions.filter((s) => !uploaded.current.has(s.id));
    if (!fresh.length) return;
    fresh.forEach((s) => uploaded.current.add(s.id));
    guard(uploadSessions(fresh));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.sessions, live]);

  // To-dos
  useDebounced(() => guard(saveTodos(userId!, a.todos.items)), [a.todos.items], 800, live);
  useDebounced(() => {
    if (a.profile && a.profile.todo_visibility !== a.todos.visibility) guard(a.saveProfile({ todo_visibility: a.todos.visibility }));
  }, [a.todos.visibility], 300, live);

  // Settings + progress
  useDebounced(() => guard(a.saveProfile({ settings: a.settings })), [JSON.stringify(a.settings)], 1500, live);
  useDebounced(() => guard(a.saveProfile({
    progress: { earned: a.earned, completedTotal: a.todoStats.completedTotal, perfectDays: a.todoStats.perfectDays },
  })), [JSON.stringify(a.earned), a.todoStats.completedTotal, a.todoStats.perfectDays.length], 1500, live);

  return status;
}
