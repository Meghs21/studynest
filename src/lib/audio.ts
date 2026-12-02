// Every ambient sound is synthesized in the browser with the Web Audio API:
// no audio files to host, no bandwidth per user, no copyright questions.

export type SoundId = 'white' | 'pink' | 'brown' | 'rain' | 'waves' | 'fire' | 'hum';

export const SOUNDS: { id: SoundId; name: string; icon: string; hint: string }[] = [
  { id: 'rain', name: 'Rain', icon: '🌧️', hint: 'Steady rainfall' },
  { id: 'waves', name: 'Ocean', icon: '🌊', hint: 'Slow rolling waves' },
  { id: 'fire', name: 'Fireplace', icon: '🔥', hint: 'Low rumble with crackles' },
  { id: 'white', name: 'White noise', icon: '⚪', hint: 'Bright, masks chatter' },
  { id: 'pink', name: 'Pink noise', icon: '🌸', hint: 'Softer, balanced' },
  { id: 'brown', name: 'Brown noise', icon: '🟤', hint: 'Deep, popular for ADHD focus' },
  { id: 'hum', name: 'Calm drone', icon: '🎐', hint: 'Warm meditative tone' },
];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const channels = new Map<SoundId, GainNode>();
const buffers: Partial<Record<'white' | 'pink' | 'brown' | 'crackle', AudioBuffer>> = {};

function context() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
  }
  return ctx;
}

function noiseBuffer(kind: 'white' | 'pink' | 'brown' | 'crackle') {
  if (buffers[kind]) return buffers[kind]!;
  const c = context();
  const len = c.sampleRate * 8;
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.5;
      else if (kind === 'pink') {
        // Paul Kellet's pink-noise filter
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else {
        // sparse decaying clicks = fire crackle
        if (Math.random() < 0.00012) last = 0.6 + Math.random() * 0.4;
        last *= 0.993;
        d[i] = w * last;
      }
    }
  }
  buffers[kind] = buf;
  return buf;
}

function loop(kind: 'white' | 'pink' | 'brown' | 'crackle') {
  const src = context().createBufferSource();
  src.buffer = noiseBuffer(kind);
  src.loop = true;
  src.start();
  return src;
}

function build(id: SoundId): GainNode {
  const c = context();
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(master!);

  if (id === 'white' || id === 'pink' || id === 'brown') {
    loop(id).connect(out);
  } else if (id === 'rain') {
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
    loop('pink').connect(hp).connect(lp).connect(out);
    const drops = c.createBiquadFilter(); drops.type = 'bandpass'; drops.frequency.value = 3000;
    const dropGain = c.createGain(); dropGain.gain.value = 0.5;
    loop('crackle').connect(drops).connect(dropGain).connect(out);
  } else if (id === 'waves') {
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const swell = c.createGain(); swell.gain.value = 0.55;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09;
    const depth = c.createGain(); depth.gain.value = 0.45;
    lfo.connect(depth).connect(swell.gain);
    lfo.start();
    loop('brown').connect(lp).connect(swell).connect(out);
  } else if (id === 'fire') {
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const rumble = c.createGain(); rumble.gain.value = 0.7;
    loop('brown').connect(lp).connect(rumble).connect(out);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
    loop('crackle').connect(hp).connect(out);
  } else if (id === 'hum') {
    // A soft chord with slow beating between slightly detuned tones.
    [110, 110.6, 164.8, 220.4].forEach((f, i) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = c.createGain(); g.gain.value = i < 2 ? 0.12 : 0.06;
      o.connect(g).connect(out);
      o.start();
    });
  }
  return out;
}

/** Set a sound's volume (0..1). Builds the sound graph on first use. */
export function setVolume(id: SoundId, v: number) {
  const c = context();
  if (c.state === 'suspended') c.resume();
  let ch = channels.get(id);
  if (!ch) {
    if (v <= 0) return;
    ch = build(id);
    channels.set(id, ch);
  }
  ch.gain.setTargetAtTime(v * v, c.currentTime, 0.15); // squared = more natural slider feel
}

export function setMaster(v: number) {
  const c = context();
  master!.gain.setTargetAtTime(v, c.currentTime, 0.1);
}

export async function setPaused(paused: boolean) {
  if (!ctx && paused) return;
  const c = context();
  if (paused) await c.suspend();
  else await c.resume();
}

/** Short two-note bell for phase changes. */
export function chime(up = true) {
  const c = context();
  if (c.state === 'suspended') c.resume();
  const notes = up ? [659.25, 987.77] : [987.77, 659.25];
  notes.forEach((f, i) => {
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = c.createGain();
    const t0 = c.currentTime + i * 0.22;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.25, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
    o.connect(g).connect(c.destination);
    o.start(t0);
    o.stop(t0 + 1.3);
  });
}
