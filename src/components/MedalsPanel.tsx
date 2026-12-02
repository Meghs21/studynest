import { MEDALS, TIERS } from '../lib/medals';
import type { Stats } from '../lib/stats';

export function MedalsPanel({ stats, earned }: { stats: Stats; earned: Record<string, number> }) {
  const count = Object.values(earned).reduce((a, t) => a + t + 1, 0);
  return (
    <div className="panel-body">
      <p className="note">{count} of {MEDALS.length * 3} medal tiers earned. Medals you earn stay yours, even if a streak breaks later.</p>
      <ul className="medals">
        {MEDALS.map((m) => {
          const tier = earned[m.id] ?? -1;
          const v = m.value(stats);
          const nextGoal = m.goals[tier + 1];
          const prevGoal = tier >= 0 ? m.goals[tier] : 0;
          const pct = nextGoal ? Math.min(100, ((v - prevGoal) / (nextGoal - prevGoal)) * 100) : 100;
          const shown = Number.isInteger(v) ? v : v.toFixed(1);
          return (
            <li key={m.id} className={`medal tier-${tier}`}>
              <div className="medal-badge" aria-hidden>{m.icon}</div>
              <div className="medal-info">
                <div className="medal-title">
                  <strong>{m.name}</strong>
                  <span className="tier-tag">{tier >= 0 ? TIERS[tier] : 'Locked'}</span>
                </div>
                <small>{m.desc}</small>
                <div className="bar small"><div style={{ width: `${Math.max(0, pct)}%` }} /></div>
                <small className="muted">
                  {nextGoal ? `${shown} / ${nextGoal} ${m.unit} → ${TIERS[tier + 1]}` : `Maxed out: ${shown} ${m.unit}`}
                </small>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
