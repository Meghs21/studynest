// Hidden page that plays the ambient sounds, so they keep going after the popup closes.
// Offscreen documents can only use chrome.runtime, so the background worker sends us
// the sound settings as messages.
import * as audio from '../../src/lib/audio';
import type { SoundMsg } from './sound';

function apply(m: SoundMsg & { type: 'sound' }) {
  audio.SOUNDS.forEach((s) => audio.setVolume(s.id, m.state.playing ? m.state.volumes[s.id] ?? 0 : 0));
  audio.setMaster(m.state.master);
  audio.setPaused(!m.state.playing).catch(() => {});
}

chrome.runtime.onMessage.addListener((m: SoundMsg) => {
  if (m?.target !== 'offscreen') return;
  if (m.type === 'sound') apply(m);
  else if (m.type === 'chime') audio.chime(m.up);
});

chrome.runtime.sendMessage({ target: 'background', type: 'offscreen-ready' });
