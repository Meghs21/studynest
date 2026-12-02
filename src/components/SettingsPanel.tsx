import type { TimerSettings } from '../lib/types';

interface Props {
  settings: TimerSettings;
  setSettings: (s: TimerSettings) => void;
  onResetData: () => void;
}

export function SettingsPanel({ settings, setSettings, onResetData }: Props) {
  const num = (key: keyof TimerSettings, label: string, min: number, max: number, unit = 'min') => (
    <label className="setting">
      <span>{label}</span>
      <span className="num">
        <input
          type="number" min={min} max={max} value={settings[key] as number}
          onChange={(e) => {
            const v = Math.round(+e.target.value);
            if (v >= min && v <= max) setSettings({ ...settings, [key]: v });
          }}
        />
        {unit}
      </span>
    </label>
  );
  const toggle = (key: 'autoStart' | 'chime', label: string) => (
    <label className="setting">
      <span>{label}</span>
      <input type="checkbox" checked={settings[key]} onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })} />
    </label>
  );

  return (
    <div className="panel-body">
      <h3>Pomodoro</h3>
      {num('focus', 'Focus length', 1, 180)}
      {num('short', 'Short break', 1, 60)}
      {num('long', 'Long break', 1, 90)}
      {num('longEvery', 'Long break after', 2, 10, 'rounds')}
      {toggle('autoStart', 'Auto-start next phase')}
      {toggle('chime', 'Chime + notification when a phase ends')}
      <div className="presets">
        <button className="chip" onClick={() => setSettings({ ...settings, focus: 25, short: 5, long: 15, longEvery: 4 })}>Classic 25/5</button>
        <button className="chip" onClick={() => setSettings({ ...settings, focus: 50, short: 10, long: 30, longEvery: 3 })}>Deep 50/10</button>
        <button className="chip" onClick={() => setSettings({ ...settings, focus: 90, short: 20, long: 30, longEvery: 2 })}>Marathon 90/20</button>
      </div>

      <h3>Goals</h3>
      {num('dailyGoal', 'Daily focus goal', 15, 960)}

      <h3>Data</h3>
      <p className="note">Signed in? Everything syncs to your account. As a guest, it's saved on this device only. Reset only clears this device.</p>
      <button className="danger" onClick={() => { if (confirm('Delete all your sessions, tasks and medals on this device? This cannot be undone.')) onResetData(); }}>
        Reset all data
      </button>
    </div>
  );
}
