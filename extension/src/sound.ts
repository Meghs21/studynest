import { SOUNDS, type SoundId } from '../../src/lib/audio';

export interface SoundState {
  volumes: Record<SoundId, number>;
  master: number;
  playing: boolean;
}

export const SOUND_DEFAULT: SoundState = {
  volumes: Object.fromEntries(SOUNDS.map((s) => [s.id, 0])) as Record<SoundId, number>,
  master: 0.8,
  playing: false,
};

export type SoundMsg =
  | { target: 'offscreen'; type: 'sound'; state: SoundState }
  | { target: 'offscreen'; type: 'chime'; up: boolean }
  | { target: 'background'; type: 'offscreen-ready' };

export const audible = (s: SoundState) => s.playing && Object.values(s.volumes).some((v) => v > 0);

export async function loadSound(): Promise<SoundState> {
  const raw = (await chrome.storage.local.get('sound')).sound as Partial<SoundState> | undefined;
  return { ...SOUND_DEFAULT, ...raw, volumes: { ...SOUND_DEFAULT.volumes, ...raw?.volumes } };
}
export const saveSound = (s: SoundState) => chrome.storage.local.set({ sound: s });
