// Background service worker: owns phase changes while the popup is closed.
//  • "phase-end" alarm fires at the timer's end time → advance + notify
//  • "badge" alarm every 30 s keeps the toolbar badge (minutes left) fresh
import { advance, LABEL, load, pause, remainingOf, save, start, type ExtState } from './shared';
import { audible, loadSound, type SoundMsg, type SoundState } from './sound';

// ── Audio via an offscreen document ─────────────────────────────────────────
const OFFSCREEN = 'offscreen.html';
let creating: Promise<void> | null = null;

async function hasOffscreen() {
  const ctxs = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] });
  return ctxs.length > 0;
}
async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  creating ??= chrome.offscreen.createDocument({
    url: OFFSCREEN,
    reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
    justification: 'Play focus sounds and the end-of-phase chime while the popup is closed.',
  }).finally(() => { creating = null; });
  await creating;
}
async function applySound(state: SoundState) {
  if (audible(state)) {
    await ensureOffscreen();
    chrome.runtime.sendMessage({ target: 'offscreen', type: 'sound', state } satisfies SoundMsg).catch(() => {});
  } else if (await hasOffscreen()) {
    chrome.runtime.sendMessage({ target: 'offscreen', type: 'sound', state } satisfies SoundMsg).catch(() => {});
  }
}
async function playChime(up: boolean) {
  await ensureOffscreen();
  chrome.runtime.sendMessage({ target: 'offscreen', type: 'chime', up } satisfies SoundMsg).catch(() => {});
}
chrome.runtime.onMessage.addListener((m: SoundMsg) => {
  if (m?.target === 'background' && m.type === 'offscreen-ready') loadSound().then(applySound);
});

const PHASE = 'phase-end';
const BADGE = 'badge';

async function sync(s?: ExtState) {
  const state = s ?? (await load());
  const t = state.timer;
  await chrome.alarms.clear(PHASE);
  if (t.endAt) {
    chrome.alarms.create(PHASE, { when: Math.max(Date.now() + 500, t.endAt) });
    chrome.alarms.create(BADGE, { periodInMinutes: 0.5 });
  } else {
    await chrome.alarms.clear(BADGE);
  }
  updateBadge(state);
}

function updateBadge(s: ExtState) {
  const t = s.timer;
  const color = t.mode === 'focus' ? '#ff8a65' : t.mode === 'short' ? '#4fd1c5' : '#7aa2ff';
  chrome.action.setBadgeBackgroundColor({ color });
  if (!t.endAt) {
    chrome.action.setBadgeText({ text: t.remaining < t.duration ? '||' : '' });
    chrome.action.setTitle({ title: 'StudyNest Focus' });
    return;
  }
  const mins = Math.ceil(remainingOf(t) / 60_000);
  chrome.action.setBadgeText({ text: `${mins}m` });
  chrome.action.setTitle({ title: `StudyNest · ${LABEL[t.mode]} · ${mins} min left` });
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  const s = await load();
  if (alarm.name === BADGE) { updateBadge(s); return; }
  if (alarm.name !== PHASE || !s.timer.endAt || Date.now() < s.timer.endAt - 1000) return;
  const finished = s.timer.mode;
  const next = advance(s, true);
  await save(next); // storage listener below re-syncs alarms + badge
  if (s.settings.notify) playChime(finished !== 'focus').catch(() => {});
  if (s.settings.notify) {
    const msg = finished === 'focus'
      ? `Nice work! Time for a ${next.timer.mode === 'long' ? 'long' : 'short'} break.`
      : 'Break over. Back to focus 💪';
    chrome.notifications.create(`phase-${Date.now()}`, {
      type: 'basic', iconUrl: 'icons/128.png', title: 'StudyNest', message: msg, priority: 2,
      requireInteraction: !s.settings.autoStart,
    });
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.state) sync(changes.state.newValue as ExtState);
  if (changes.sound) applySound(changes.sound.newValue as SoundState);
});

chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== 'toggle-timer') return;
  const s = await load();
  await save(s.timer.endAt ? pause(s) : start(s));
});

chrome.notifications.onClicked.addListener((id) => chrome.notifications.clear(id));
chrome.runtime.onStartup.addListener(() => sync());
chrome.runtime.onInstalled.addListener(() => sync());
