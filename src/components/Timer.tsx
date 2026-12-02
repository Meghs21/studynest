import type { Mode } from '../lib/types';
import { fmtClock, useTimer } from '../lib/useTimer';

const LABELS: Record<Mode, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' };

interface Props {
  timer: ReturnType<typeof useTimer>;
  longEvery: number;
  currentTask?: string;
  onOpenSettings: () => void;
}

export function Timer({ timer, longEvery, currentTask, onOpenSettings }: Props) {
  const { mode, remaining, duration, running, round } = timer;
  const progress = duration ? 1 - remaining / duration : 0;
  const R = 140;
  const C = 2 * Math.PI * R;
  const inCycle = round % longEvery;

  return (
    <section className={`timer-card mode-${mode}`}>
      <div className="mode-tabs" role="tablist">
        {(Object.keys(LABELS) as Mode[]).map((m) => (
          <button key={m} role="tab" aria-selected={m === mode} className={m === mode ? 'active' : ''} onClick={() => timer.switchMode(m)}>
            {LABELS[m]}
          </button>
        ))}
      </div>

      <div className="ring-wrap">
        <svg viewBox="0 0 320 320" className="ring" aria-hidden>
          <circle cx="160" cy="160" r={R} className="ring-track" />
          <circle
            cx="160" cy="160" r={R}
            className="ring-progress"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - progress)}
            transform="rotate(-90 160 160)"
          />
        </svg>
        <div className="ring-center">
          <div className="clock" aria-live="off">{fmtClock(remaining)}</div>
          <div className="clock-sub">{running ? (mode === 'focus' ? 'Stay with it' : 'Breathe & stretch') : 'Paused'}</div>
        </div>
      </div>

      <div className="rounds" title={`Long break after ${longEvery} focus rounds`}>
        {Array.from({ length: longEvery }, (_, i) => (
          <span key={i} className={`dot ${i < inCycle ? 'filled' : ''}`} />
        ))}
        <span className="rounds-label">Round {inCycle + 1} of {longEvery}</span>
      </div>

      {currentTask && mode === 'focus' && (
        <div className="current-task">Working on: <strong>{currentTask}</strong></div>
      )}

      <div className="controls">
        <button className="ghost" onClick={timer.reset} title="Reset this phase">↺ Reset</button>
        <button className="primary big" onClick={timer.toggle}>{running ? 'Pause' : 'Start'}</button>
        <button className="ghost" onClick={timer.skip} title="Skip to the next phase">Skip ⏭</button>
      </div>
      <button className="link" onClick={onOpenSettings}>⚙ Timer settings</button>
    </section>
  );
}
