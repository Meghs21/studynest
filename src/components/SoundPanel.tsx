import { SOUNDS, type SoundId } from '../lib/audio';

export type Volumes = Record<SoundId, number>;

const PRESETS: { name: string; mix: Partial<Volumes> }[] = [
  { name: '☕ Rainy café', mix: { rain: 0.6, fire: 0.3, pink: 0.15 } },
  { name: '🏝️ Beach day', mix: { waves: 0.7, pink: 0.2 } },
  { name: '🧠 Deep focus', mix: { brown: 0.6, hum: 0.25 } },
  { name: '🏕️ Cabin night', mix: { fire: 0.6, rain: 0.35 } },
];

interface Props {
  volumes: Volumes;
  setVolumes: (v: Volumes) => void;
  master: number;
  setMaster: (v: number) => void;
  playing: boolean;
  setPlaying: (p: boolean) => void;
}

export function SoundPanel({ volumes, setVolumes, master, setMaster, playing, setPlaying }: Props) {
  const zero = Object.fromEntries(SOUNDS.map((s) => [s.id, 0])) as Volumes;
  const anyOn = Object.values(volumes).some((v) => v > 0);

  return (
    <div className="panel-body">
      <div className="sound-top">
        <button className="primary" disabled={!anyOn} onClick={() => setPlaying(!playing)}>
          {playing ? '⏸ Pause all' : '▶ Play'}
        </button>
        <label className="slider-row master">
          <span>Master</span>
          <input type="range" min={0} max={1} step={0.01} value={master} onChange={(e) => setMaster(+e.target.value)} />
        </label>
      </div>

      <div className="presets">
        {PRESETS.map((p) => (
          <button key={p.name} className="chip" onClick={() => { setVolumes({ ...zero, ...p.mix }); setPlaying(true); }}>
            {p.name}
          </button>
        ))}
        <button className="chip" onClick={() => setVolumes(zero)}>Silence</button>
      </div>

      <ul className="sounds">
        {SOUNDS.map((s) => (
          <li key={s.id} className={volumes[s.id] > 0 ? 'on' : ''}>
            <span className="sound-icon" aria-hidden>{s.icon}</span>
            <div className="sound-info">
              <strong>{s.name}</strong>
              <small>{s.hint}</small>
            </div>
            <input
              type="range" min={0} max={1} step={0.01}
              aria-label={`${s.name} volume`}
              value={volumes[s.id]}
              onChange={(e) => { setVolumes({ ...volumes, [s.id]: +e.target.value }); if (!playing) setPlaying(true); }}
            />
          </li>
        ))}
      </ul>
      <p className="note">All sounds are generated live in your browser, so they work offline and use no data. Music streaming (lo-fi playlists) can be added later.</p>
    </div>
  );
}
