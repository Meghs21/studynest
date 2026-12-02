import { useState } from 'react';
import { ACTIVE_DAY_MIN, fmtMin, type Stats } from '../lib/stats';

export function StatsPanel({ stats, dailyGoal }: { stats: Stats; dailyGoal: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(dailyGoal, ...stats.last7.map((d) => d.minutes), 1);
  const H = 140;

  const tiles = [
    { label: 'Today', value: fmtMin(stats.todayMin), sub: `goal ${fmtMin(dailyGoal)}` },
    { label: 'This week', value: fmtMin(stats.weekMin), sub: 'Mon–Sun' },
    { label: 'Streak', value: `${stats.streak}d`, sub: `best ${stats.bestStreak}d` },
    { label: 'Consistency', value: `${Math.round((stats.activeLast30 / 30) * 100)}%`, sub: `${stats.activeLast30}/30 days active` },
    { label: 'To-dos done', value: `${stats.todoPct}%`, sub: `${stats.todoDone}/${stats.todoTotal} on list` },
    { label: 'All time', value: fmtMin(stats.totalMin), sub: `${stats.pomodoros} pomodoros` },
  ];

  return (
    <div className="panel-body">
      <div className="tiles">
        {tiles.map((t) => (
          <div className="tile" key={t.label}>
            <span className="tile-label">{t.label}</span>
            <span className="tile-value">{t.value}</span>
            <span className="tile-sub">{t.sub}</span>
          </div>
        ))}
      </div>

      <div className="chart-head">
        <h3>Focus time, last 7 days</h3>
        <button className="link" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</button>
      </div>

      {table ? (
        <table className="data-table">
          <thead><tr><th>Day</th><th>Focused</th></tr></thead>
          <tbody>{stats.last7.map((d) => <tr key={d.key}><td>{d.label}</td><td>{fmtMin(d.minutes)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="chart" role="img" aria-label={`Focus minutes per day: ${stats.last7.map((d) => `${d.label} ${d.minutes}`).join(', ')}`}>
          <div className="chart-plot" style={{ height: H }}>
            <div className="goal-line" style={{ bottom: (dailyGoal / max) * H }}>
              <span>goal</span>
            </div>
            {stats.last7.map((d, i) => (
              <div
                key={d.key}
                className="bar-slot"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                {hover === i && <div className="tip">{d.label}: <strong>{fmtMin(d.minutes)}</strong></div>}
                <div className={`bar-fill ${hover === i ? 'hl' : ''}`} style={{ height: Math.max(d.minutes ? 3 : 0, (d.minutes / max) * H) }} />
              </div>
            ))}
          </div>
          <div className="chart-x">
            {stats.last7.map((d) => <span key={d.key}>{d.label}</span>)}
          </div>
        </div>
      )}
      <p className="note">A day counts toward your streak and consistency after {ACTIVE_DAY_MIN}+ focused minutes.</p>
    </div>
  );
}
