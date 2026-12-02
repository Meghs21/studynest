import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import type { Mode } from './types';
import { uid } from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Live rooms, version 1: peer-to-peer.
//
// The first person to open a room code claims the peer id "studynest-v1-<code>"
// on the free PeerJS broker and becomes the room's *host*. Everyone else
// connects to the host for room state (members, chat, shared clock) and calls
// every other member directly for video (a "mesh"). Video never touches a server.
// If the host leaves, everyone rejoins and the fastest one becomes the new host.
//
// Mesh video is fine for small rooms (≤ 8). For big public rooms we swap this
// class for LiveKit (an SFU) in a later step; the UI only uses the snapshot API.
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_MEMBERS = 8;
const PREFIX = 'studynest-v1-';
const MAX_CHAT = 60;

export interface Member {
  id: string;
  name: string;
  task: string;
  todayMin: number;
  cam: boolean;
  mic: boolean;
  joinedAt: number;
  list?: { text: string; done: boolean }[] | null; // only when their to-do list is public
}

export interface ChatMsg { id: string; from: string; name: string; text: string; at: number; system?: boolean }

/** Shared clock. Timestamps are in the host's clock; clients correct with `offset`. */
export interface RoomClock {
  mode: Mode;
  endAt: number | null;
  remaining: number;
  duration: number;
  round: number;
  focus: number; // minutes
  short: number;
  long: number;
}

export type ClockCmd =
  | { k: 'start' } | { k: 'pause' } | { k: 'reset' } | { k: 'skip' }
  | { k: 'preset'; focus: number; short: number; long: number };

type Wire =
  | { t: 'hello'; member: Member }
  | { t: 'state'; members: Member[]; clock: RoomClock; chat: ChatMsg[]; hostNow: number }
  | { t: 'update'; member: Partial<Member> }
  | { t: 'chat'; text: string }
  | { t: 'cmd'; cmd: ClockCmd }
  | { t: 'full' };

export type RoomStatus = 'connecting' | 'live' | 'reconnecting' | 'full' | 'error';

export interface RoomSnapshot {
  status: RoomStatus;
  error?: string;
  isHost: boolean;
  selfId: string;
  members: Member[];
  chat: ChatMsg[];
  clock: RoomClock;
  offset: number; // add to Date.now() to get host time
  streams: Record<string, MediaStream>;
}

export const normalizeCode = (c: string) =>
  c.toLowerCase().trim().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 32);

export const randomCode = () => {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  const pick = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => a[b % a.length]).join('');
  return `${pick(4)}-${pick(4)}`;
};

// ── Clock maths (pure) ──────────────────────────────────────────────────────
const durOf = (c: RoomClock, m: Mode) => (m === 'focus' ? c.focus : m === 'short' ? c.short : c.long) * 60_000;

export const clockRemaining = (c: RoomClock, hostNow: number) =>
  c.endAt ? Math.min(c.duration, Math.max(0, c.endAt - hostNow)) : c.remaining;

function nextPhase(c: RoomClock, now: number, completed: boolean): RoomClock {
  let round = c.round;
  let mode: Mode = 'focus';
  if (c.mode === 'focus') {
    if (completed) round++;
    mode = completed && round % 4 === 0 ? 'long' : 'short';
  }
  const d = durOf(c, mode);
  // Rooms keep cycling on their own, like a real study hall.
  return { ...c, mode, round, duration: d, remaining: d, endAt: c.endAt ? now + d : null };
}

function applyCmd(c: RoomClock, cmd: ClockCmd, now: number): RoomClock {
  switch (cmd.k) {
    case 'start': return c.endAt ? c : { ...c, endAt: now + c.remaining };
    case 'pause': return c.endAt ? { ...c, endAt: null, remaining: Math.max(0, c.endAt - now) } : c;
    case 'reset': return { ...c, endAt: null, remaining: c.duration };
    case 'skip': return nextPhase(c, now, false);
    case 'preset': {
      const clamp = (n: number, max: number) => Math.min(max, Math.max(1, Math.round(+n || 1)));
      const next = { ...c, focus: clamp(cmd.focus, 180), short: clamp(cmd.short, 60), long: clamp(cmd.long, 90) };
      const d = durOf(next, next.mode);
      return { ...next, duration: d, remaining: d, endAt: c.endAt ? now + d : null };
    }
  }
}

// ── Input hygiene: never trust what arrives over the wire ───────────────────
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
function cleanMember(m: Partial<Member>, id: string, prev?: Member): Member {
  return {
    id,
    name: str(m.name, 40) || prev?.name || 'Guest',
    task: m.task !== undefined ? str(m.task, 100) : prev?.task ?? '',
    todayMin: typeof m.todayMin === 'number' ? Math.min(1440, Math.max(0, m.todayMin)) : prev?.todayMin ?? 0,
    cam: typeof m.cam === 'boolean' ? m.cam : prev?.cam ?? false,
    mic: typeof m.mic === 'boolean' ? m.mic : prev?.mic ?? false,
    joinedAt: prev?.joinedAt ?? Date.now(),
    list: 'list' in m
      ? Array.isArray(m.list) ? m.list.slice(0, 30).map((x) => ({ text: str(x?.text, 200), done: !!x?.done })) : null
      : prev?.list,
  };
}

const FATAL = new Set(['browser-incompatible', 'invalid-id', 'invalid-key', 'ssl-unavailable', 'server-error', 'socket-error', 'network']);

export class Room {
  private peer?: Peer;
  private hostConn?: DataConnection;
  private conns = new Map<string, DataConnection>(); // host only
  private calls = new Map<string, MediaConnection>();
  private listeners = new Set<() => void>();
  private hostTimer?: ReturnType<typeof setInterval>;
  private retry?: ReturnType<typeof setTimeout>;
  private destroyed = false;
  private gotState = false;
  private attempts = 0;
  private me: Omit<Member, 'id' | 'joinedAt'>;
  private snap: RoomSnapshot;

  constructor(
    readonly code: string,
    me: Omit<Member, 'id' | 'joinedAt'>,
    private local: MediaStream,
    defaults: { focus: number; short: number; long: number },
  ) {
    this.me = me;
    const d = defaults.focus * 60_000;
    this.snap = {
      status: 'connecting', isHost: false, selfId: '', members: [], chat: [], offset: 0, streams: {},
      clock: { mode: 'focus', endAt: null, remaining: d, duration: d, round: 0, ...defaults },
    };
  }

  // ── React plumbing (useSyncExternalStore) ──
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getSnapshot = () => this.snap;
  private set(p: Partial<RoomSnapshot>) {
    this.snap = { ...this.snap, ...p };
    this.listeners.forEach((l) => l());
  }

  start() { this.join(); }

  destroy() {
    this.destroyed = true;
    clearTimeout(this.retry);
    this.teardown();
  }

  // ── Public actions ──
  updateSelf(p: Partial<Omit<Member, 'id' | 'joinedAt'>>) {
    if ('list' in p && !p.list) p = { ...p, list: null }; // explicit null so making a list private reaches others
    const changed = (Object.keys(p) as (keyof typeof p)[]).some((k) => JSON.stringify(p[k]) !== JSON.stringify(this.me[k]));
    if (!changed) return;
    this.me = { ...this.me, ...p };
    if (this.snap.isHost) {
      this.hostUpsert(this.snap.selfId, p);
      this.broadcast();
    } else this.hostConn?.open && this.hostConn.send({ t: 'update', member: p } satisfies Wire);
  }

  sendChat(text: string) {
    const t = text.trim().slice(0, 500);
    if (!t) return;
    if (this.snap.isHost) { this.hostChat(this.snap.selfId, t); this.broadcast(); }
    else this.hostConn?.open && this.hostConn.send({ t: 'chat', text: t } satisfies Wire);
  }

  clock(cmd: ClockCmd) {
    if (this.snap.isHost) { this.set({ clock: applyCmd(this.snap.clock, cmd, Date.now()) }); this.broadcast(); }
    else this.hostConn?.open && this.hostConn.send({ t: 'cmd', cmd } satisfies Wire);
  }

  /** Swap the outgoing camera track (camera on/off) on every live call. */
  replaceVideoTrack(track: MediaStreamTrack) {
    for (const call of this.calls.values()) {
      const sender = call.peerConnection?.getSenders().find((s) => s.track?.kind === 'video');
      sender?.replaceTrack(track).catch(() => {});
    }
  }

  // ── Joining ──
  private join() {
    if (this.destroyed) return;
    this.gotState = false;
    const hostId = PREFIX + this.code;
    const p = new Peer(hostId, { debug: 0 });
    this.peer = p;
    p.on('open', () => this.becomeHost(hostId));
    p.on('error', (e: { type: string }) => {
      if (this.peer !== p) return;
      if (e.type === 'unavailable-id') { p.destroy(); this.joinAsGuest(hostId); }
      else if (FATAL.has(e.type)) this.scheduleRejoin(`Connection problem (${e.type})`);
    });
  }

  private becomeHost(hostId: string) {
    this.attempts = 0;
    const self = cleanMember(this.me, hostId);
    // Taking over a running room: convert the old host's timestamps to our own clock.
    const c = this.snap.clock;
    const clock = c.endAt ? { ...c, endAt: c.endAt - this.snap.offset } : c;
    this.set({ status: 'live', isHost: true, selfId: hostId, offset: 0, members: [self], clock });
    this.gotState = true;
    this.peer!.on('connection', (conn) => this.hostAccept(conn));
    this.peer!.on('call', (call) => this.answer(call));
    this.peer!.on('disconnected', () => this.peer?.reconnect());
    this.hostTimer = setInterval(() => {
      const c = this.snap.clock;
      if (c.endAt && Date.now() >= c.endAt) {
        this.set({ clock: nextPhase(c, c.endAt, true) });
        this.broadcast();
      }
    }, 500);
  }

  private hostAccept(conn: DataConnection) {
    conn.on('data', (raw) => {
      const m = raw as Wire;
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') {
        if (this.snap.members.length >= MAX_MEMBERS) {
          conn.send({ t: 'full' } satisfies Wire);
          setTimeout(() => conn.close(), 500);
          return;
        }
        this.conns.set(conn.peer, conn);
        this.hostUpsert(conn.peer, m.member);
        this.systemMsg(`${this.memberName(conn.peer)} joined`);
      } else if (!this.conns.has(conn.peer)) return;
      else if (m.t === 'update') this.hostUpsert(conn.peer, m.member);
      else if (m.t === 'chat') this.hostChat(conn.peer, str(m.text, 500));
      else if (m.t === 'cmd' && m.cmd && typeof m.cmd === 'object') this.set({ clock: applyCmd(this.snap.clock, m.cmd, Date.now()) });
      else return;
      this.broadcast();
    });
    const drop = () => {
      if (!this.conns.has(conn.peer)) return;
      const name = this.memberName(conn.peer);
      this.conns.delete(conn.peer);
      this.dropPeer(conn.peer);
      this.set({ members: this.snap.members.filter((x) => x.id !== conn.peer) });
      this.systemMsg(`${name} left`);
      this.broadcast();
    };
    conn.on('close', drop);
    conn.on('error', drop);
  }

  private memberName(id: string) { return this.snap.members.find((x) => x.id === id)?.name ?? 'Someone'; }

  private hostUpsert(id: string, p: Partial<Member>) {
    const prev = this.snap.members.find((x) => x.id === id);
    const next = cleanMember(p, id, prev);
    this.set({ members: prev ? this.snap.members.map((x) => (x.id === id ? next : x)) : [...this.snap.members, next] });
  }

  private hostChat(from: string, text: string) {
    if (!text.trim()) return;
    const msg: ChatMsg = { id: uid(), from, name: this.memberName(from), text, at: Date.now() };
    this.set({ chat: [...this.snap.chat, msg].slice(-MAX_CHAT) });
  }

  private systemMsg(text: string) {
    this.set({ chat: [...this.snap.chat, { id: uid(), from: '', name: '', text, at: Date.now(), system: true }].slice(-MAX_CHAT) });
  }

  private broadcast() {
    const msg: Wire = { t: 'state', members: this.snap.members, clock: this.snap.clock, chat: this.snap.chat, hostNow: Date.now() };
    for (const c of this.conns.values()) if (c.open) c.send(msg);
  }

  private joinAsGuest(hostId: string) {
    const p = new Peer({ debug: 0 });
    this.peer = p;
    p.on('open', (id) => {
      this.set({ selfId: id, isHost: false });
      const conn = p.connect(hostId, { reliable: true });
      this.hostConn = conn;
      conn.on('open', () => conn.send({ t: 'hello', member: cleanMember(this.me, id) } satisfies Wire));
      conn.on('data', (raw) => this.onGuestData(raw as Wire));
      conn.on('close', () => this.scheduleRejoin());
      conn.on('error', () => this.scheduleRejoin());
    });
    p.on('call', (call) => this.answer(call));
    p.on('error', (e: { type: string }) => {
      if (this.peer !== p) return;
      if (e.type === 'peer-unavailable' && !this.gotState) this.scheduleRejoin(); // stale host id; try to claim it
      else if (FATAL.has(e.type)) this.scheduleRejoin(`Connection problem (${e.type})`);
    });
  }

  private onGuestData(m: Wire) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'full') {
      this.destroyed = true;
      this.teardown();
      this.set({ status: 'full' });
      return;
    }
    if (m.t !== 'state') return;
    const first = !this.gotState;
    this.gotState = true;
    this.attempts = 0;
    this.set({ status: 'live', members: m.members, chat: m.chat, clock: m.clock, offset: m.hostNow - Date.now() });
    const present = new Set(m.members.map((x) => x.id));
    for (const id of [...this.calls.keys()]) if (!present.has(id)) this.dropPeer(id);
    // Newcomers call everyone already in the room; later arrivals will call us.
    if (first) {
      for (const mem of m.members) {
        if (mem.id === this.snap.selfId || this.calls.has(mem.id)) continue;
        this.wireCall(this.peer!.call(mem.id, this.local));
      }
    }
  }

  // ── Media ──
  private answer(call: MediaConnection) {
    this.calls.get(call.peer)?.close();
    call.answer(this.local);
    this.wireCall(call);
  }

  private wireCall(call: MediaConnection | undefined) {
    if (!call) return;
    this.calls.set(call.peer, call);
    call.on('stream', (s) => this.set({ streams: { ...this.snap.streams, [call.peer]: s } }));
    const end = () => { if (this.calls.get(call.peer) === call) this.dropPeer(call.peer); };
    call.on('close', end);
    call.on('error', end);
  }

  private dropPeer(id: string) {
    const call = this.calls.get(id);
    this.calls.delete(id);
    call?.close();
    if (this.snap.streams[id]) {
      const { [id]: _, ...rest } = this.snap.streams;
      this.set({ streams: rest });
    }
  }

  // ── Recovery ──
  private teardown() {
    clearInterval(this.hostTimer);
    for (const c of this.calls.values()) c.close();
    this.calls.clear();
    for (const c of this.conns.values()) c.close();
    this.conns.clear();
    this.hostConn?.close();
    this.hostConn = undefined;
    const p = this.peer;
    this.peer = undefined;
    p?.destroy();
  }

  private scheduleRejoin(error?: string) {
    if (this.destroyed || this.retry) return;
    this.teardown();
    this.attempts++;
    if (this.attempts > 8) { this.set({ status: 'error', error: error ?? 'Could not reach the room.' }); return; }
    this.set({ status: 'reconnecting', isHost: false, streams: {} });
    const delay = Math.min(8000, 400 * this.attempts) + Math.random() * 1200; // jitter so one person wins host
    this.retry = setTimeout(() => { this.retry = undefined; this.join(); }, delay);
  }
}
