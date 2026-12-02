import { useEffect, useState } from 'react';
import * as audio from '../../src/lib/audio';
import { SOUNDS, type SoundId } from '../../src/lib/audio';
import { audible, loadSound, saveSound, SOUND_DEFAULT, type SoundState } from './sound';

const PRESETS: { name: string; mix: Partial<Record<SoundId, number>> }[] = [
  { name: '☕ Rainy café', mix: { rain: 0.6, fire: 0.3, pink: 0.15 } },
  { name: '🏝️ Beach', mix: { waves: 0.7, pink: 0.2 } },
  { name: '🧠 Deep focus', mix: { brown: 0.6, hum: 0.25 } },
  { name: '🏕️ Cabin', mix: { fire: 0.6, rain: 0.35 } },
];

/** True inside the real extension; false when the popup is previewed as a plain web page. */
const inExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id;

export function useSound() {
  const [s, setS] = useState<SoundState | null>(null);
  useEffect(() => {
    loadSound().then(setS);
    const on = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && c.sound?.newValue) setS(c.sound.newValue as SoundState);
    };
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }, []);
  // Preview mode only: there is no background page, so play right here.
  useEffect(() => {
    if (inExtension || !s) return;
    SOUNDS.forEach((x) => audio.setVolume(x.id, s.playing ? s.volumes[x.id] ?? 0 : 0));
    if (s.playing) audio.setMaster(s.master);
  }, [s]);
  const update = (next: SoundState) => { setS(next); saveSound(next); };
  return [s, update] as const;
}

export function SoundsTab({ s, update }: { s: SoundState; update: (s: SoundState) => void }) {
  const zero = SOUND_DEFAULT.volumes;
  const anyOn = Object.values(s.volumes).some((v) => v > 0);
  return (
    <section className="sounds">
      <div className="sound-top">
        <button className="primary" disabled={!anyOn} onClick={() => update({ ...s, playing: !s.playing })}>
          {s.playing ? '⏸ Pause' : '▶ Play'}
        </button>
        <label className="master"><span>Volume</span>
          <input type="range" min={0} max={1} step={0.01} value={s.master} onChange={(e) => update({ ...s, master: +e.target.value })} />
        </label>
      </div>
      <div className="presets">
        {PRESETS.map((p) => (
          <button key={p.name} onClick={() => update({ ...s, volumes: { ...zero, ...p.mix }, playing: true })}>{p.name}</button>
        ))}
      </div>
      <ul>
        {SOUNDS.map((x) => (
          <li key={x.id} className={s.volumes[x.id] > 0 ? 'on' : ''}>
            <span className="s-icon" aria-hidden>{x.icon}</span>
            <span className="s-name">{x.name}</span>
            <input
              type="range" min={0} max={1} step={0.01} aria-label={`${x.name} volume`}
              value={s.volumes[x.id]}
              onChange={(e) => update({ ...s, volumes: { ...s.volumes, [x.id]: +e.target.value }, playing: true })}
            />
          </li>
        ))}
      </ul>
      <div className="sound-foot">
        <span className="hint">{audible(s) ? '🔊 Keeps playing when the popup is closed' : 'Pick a mix or move a slider to start'}</span>
        {anyOn && <button className="link" onClick={() => update({ ...s, volumes: zero, playing: false })}>Silence</button>}
      </div>
    </section>
  );
}
