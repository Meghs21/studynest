import { useState } from 'react';
import type { TodoList } from '../lib/types';
import { uid } from '../lib/types';

interface Props {
  list: TodoList;
  setList: (fn: (l: TodoList) => TodoList) => void;
  currentTaskId: string | null;
  setCurrentTaskId: (id: string | null) => void;
  onCompleted: () => void;
}

export function TodoPanel({ list, setList, currentTaskId, setCurrentTaskId, onCompleted }: Props) {
  const [text, setText] = useState('');
  const done = list.items.filter((t) => t.done).length;
  const pct = list.items.length ? Math.round((done / list.items.length) * 100) : 0;

  const add = () => {
    const v = text.trim();
    if (!v) return;
    setList((l) => ({ ...l, items: [...l.items, { id: uid(), text: v.slice(0, 200), done: false, createdAt: Date.now() }] }));
    setText('');
  };

  const toggle = (id: string) => {
    const item = list.items.find((t) => t.id === id);
    if (item && !item.done) onCompleted();
    if (item && !item.done && currentTaskId === id) setCurrentTaskId(null);
    setList((l) => ({
      ...l,
      items: l.items.map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: !t.done ? Date.now() : undefined } : t)),
    }));
  };

  return (
    <div className="panel-body">
      <div className="visibility">
        <span>Who can see this list?</span>
        <div className="seg">
          {(['private', 'public'] as const).map((v) => (
            <button key={v} className={list.visibility === v ? 'active' : ''} onClick={() => setList((l) => ({ ...l, visibility: v }))}>
              {v === 'private' ? '🔒 Only me' : '🌍 Public'}
            </button>
          ))}
        </div>
      </div>
      {list.visibility === 'public' && (
        <p className="note">Your friends, anyone viewing your profile, and people in your study rooms can see this list.</p>
      )}

      <div className="progress-row">
        <div className="bar"><div style={{ width: `${pct}%` }} /></div>
        <span>{done}/{list.items.length} done · {pct}%</span>
      </div>

      <form className="add-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task… (e.g. Revise Unit 3 notes)" maxLength={200} autoFocus />
        <button className="primary" type="submit">Add</button>
      </form>

      {list.items.length === 0 ? (
        <p className="empty">No tasks yet. Add what you want to get done this session.</p>
      ) : (
        <ul className="todos">
          {list.items.map((t) => (
            <li key={t.id} className={`${t.done ? 'done' : ''} ${currentTaskId === t.id ? 'current' : ''}`}>
              <label>
                <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} />
                <span>{t.text}</span>
              </label>
              {!t.done && (
                <button
                  className={`icon ${currentTaskId === t.id ? 'on' : ''}`}
                  title={currentTaskId === t.id ? 'Stop focusing on this' : 'Focus on this task'}
                  onClick={() => setCurrentTaskId(currentTaskId === t.id ? null : t.id)}
                >🎯</button>
              )}
              <button className="icon" title="Delete" onClick={() => {
                if (currentTaskId === t.id) setCurrentTaskId(null);
                setList((l) => ({ ...l, items: l.items.filter((x) => x.id !== t.id) }));
              }}>✕</button>
            </li>
          ))}
        </ul>
      )}

      {done > 0 && (
        <button className="link" onClick={() => setList((l) => ({ ...l, items: l.items.filter((t) => !t.done) }))}>
          Clear completed
        </button>
      )}
    </div>
  );
}
