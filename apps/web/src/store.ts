import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import type { CardType, DomainEvent } from '@ek/engine';
import type { AckResponse, GameUpdatePacket, RoomView } from '@ek/protocol';
import { cardName, formatPlayedLabel } from './lib/cards';
import { clearSession, touchSession, type StoredSession } from './lib/session';

export type Route = { name: 'home' } | { name: 'room'; code: string };
export type Connection = 'idle' | 'connecting' | 'connected' | 'lost' | 'replaced' | 'unauthorized';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error' | 'good';
}

export type Fx = { id: number; kind: 'nope' | 'yup' | 'explode' | 'defuse' };

interface State {
  route: Route;
  room: RoomView | null;
  connection: Connection;
  /** Private See the Future result, shown until dismissed. */
  future: CardType[] | null;
  /** Players who already passed in the current reaction window (local only). */
  passedFor: string | null;
  toasts: Toast[];
  fx: Fx | null;
  /** Increments when the Pair target shuffles their hand while you are picking. */
  targetShuffleSeq: number;
  /** Increments whenever the draw pile is shuffled to trigger the in-place spin animation. */
  deckShuffleSeq: number;

  navigate(path: string, replace?: boolean): void;
  connect(code: string, session: StoredSession): void;
  disconnect(): void;
  emit(event: string, payload?: unknown): Promise<AckResponse>;
  command(event: string, payload?: Record<string, unknown>): Promise<AckResponse>;
  /** Fire-and-forget throttled activity heartbeat (no ACK/timeout timer). */
  pingActivity(): void;
  toast(text: string, tone?: Toast['tone']): void;
  dismissFuture(): void;
  markPassed(key: string): void;
}

let socket: Socket | null = null;
let seq = 0;
let lastActivityPingAt = 0;
const ACTIVITY_THROTTLE_MS = 3000;

export function parseRoute(pathname: string): Route {
  const code = pathname.replace(/^\/+|\/+$/g, '');
  if (/^[A-Za-z0-9]{6}$/.test(code)) return { name: 'room', code: code.toUpperCase() };
  return { name: 'home' };
}

export const useGame = create<State>((set, get) => ({
  route: parseRoute(window.location.pathname),
  room: null,
  connection: 'idle',
  future: null,
  passedFor: null,
  toasts: [],
  fx: null,
  targetShuffleSeq: 0,
  deckShuffleSeq: 0,

  navigate(path, replace = false) {
    if (replace) window.history.replaceState(null, '', path);
    else window.history.pushState(null, '', path);
    set({ route: parseRoute(path) });
  },

  connect(code, session) {
    get().disconnect();
    set({ connection: 'connecting' });
    const s = io({ auth: { roomCode: code, sessionToken: session.sessionToken }, transports: ['websocket', 'polling'] });
    socket = s;

    s.on('connect', () => {
      touchSession(code);
      set({ connection: 'connected' });
      s.emit('sync:request');
    });
    s.on('disconnect', (reason) => {
      if (socket !== s) return;
      // Server-side kicks/replacements arrive as explicit events first.
      if (get().connection === 'replaced') return;
      set({ connection: reason === 'io server disconnect' ? 'lost' : 'connecting' });
    });
    s.on('connect_error', (err) => {
      if (err.message === 'UNAUTHORIZED') {
        clearSession(code);
        s.disconnect();
        set({ connection: 'unauthorized', room: null });
      } else {
        set({ connection: 'connecting' });
      }
    });

    s.on('room:state', (room: RoomView) => {
      touchSession(code);
      set({ room });
    });
    s.on('game:update', (packet: GameUpdatePacket) => {
      touchSession(code);
      const room = get().room;
      if (!room) return;
      set({
        room: {
          ...room,
          status: packet.view.phase === 'GameOver' ? 'finished' : 'playing',
          game: packet.view,
        },
      });
      handleEvents(packet.events, room, set, get);
    });
    s.on('session:replaced', () => {
      set({ connection: 'replaced' });
      s.disconnect();
    });
    s.on('hand:shuffled', () => {
      set((st) => ({ targetShuffleSeq: st.targetShuffleSeq + 1 }));
    });
    s.on('room:kicked', () => {
      clearSession(code);
      s.disconnect();
      set({ room: null, connection: 'idle' });
      get().toast('Bạn đã bị chủ phòng mời ra.', 'error');
      get().navigate('/', true);
    });
    s.on('room:closed', (payload: { message?: string } | undefined) => {
      clearSession(code);
      s.disconnect();
      set({ room: null, connection: 'idle' });
      get().toast(payload?.message ?? 'Phòng đã bị hủy vì chỉ còn 1 người.', 'error');
      get().navigate('/', true);
    });
  },

  disconnect() {
    if (socket) {
      const s = socket;
      socket = null;
      s.removeAllListeners();
      s.disconnect();
    }
    set({ connection: 'idle', room: null, future: null, passedFor: null });
  },

  emit(event, payload) {
    return new Promise((resolve) => {
      if (!socket || !socket.connected) {
        resolve({ ok: false, code: 'OFFLINE', message: 'Đang mất kết nối.' });
        return;
      }
      socket.timeout(8000).emit(event, payload ?? {}, (err: Error | null, res: AckResponse) => {
        if (err) resolve({ ok: false, code: 'TIMEOUT', message: 'Máy chủ không phản hồi.' });
        else resolve(res);
      });
    });
  },

  async command(event, payload = {}) {
    const version = get().room?.game?.version ?? 0;
    const res = await get().emit(event, {
      ...payload,
      commandId: crypto.randomUUID(),
      expectedVersion: version,
    });
    if (!res.ok) {
      if (res.code === 'STALE') void get().emit('sync:request');
      else get().toast(res.message, 'error');
    }
    return res;
  },

  pingActivity() {
    if (!socket || !socket.connected) return;
    const now = Date.now();
    if (now - lastActivityPingAt < ACTIVITY_THROTTLE_MS) return;
    lastActivityPingAt = now;
    socket.emit('game:activity');
  },

  toast(text, tone = 'info') {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3500);
  },

  dismissFuture() {
    set({ future: null });
  },

  markPassed(key) {
    set({ passedFor: key });
  },
}));

type Setter = (partial: Partial<State>) => void;

function handleEvents(events: DomainEvent[], room: RoomView, set: Setter, get: () => State): void {
  const nameOf = (id: unknown) => room.players.find((p) => p.id === id)?.nickname ?? '?';
  for (const e of events) {
    const p = e.payload;
    switch (e.type) {
      case 'cards:played':
        if (p.targetId === room.youId) {
          const label = formatPlayedLabel(String(p.effectKind ?? ''), (p.cardTypes as CardType[]) ?? []);
          get().toast(`${nameOf(p.actorId)} đã nhắm đến bạn bằng ${label}!`, 'error');
        }
        break;
      case 'effect:future':
        set({ future: p.cardTypes as CardType[] });
        break;
      case 'future:revealed':
        set({ future: p.cards as CardType[] });
        break;
      case 'effect:pair_prompt':
      case 'effect:mark_prompt':
        set({ targetShuffleSeq: 0 });
        break;
      case 'effect:shuffle':
        set({ deckShuffleSeq: get().deckShuffleSeq + 1 });
        break;
      case 'card:drawn':
        get().toast(`Bạn bốc được ${cardName((p.card as { type: CardType }).type)}`);
        break;
      case 'card:received':
        get().toast(`Nhận ${cardName((p.card as { type: CardType }).type)} từ ${nameOf(p.fromId)}`, 'good');
        break;
      case 'card:lost':
        get().toast(`Mất ${cardName((p.card as { type: CardType }).type)} cho ${nameOf(p.toId)}`, 'error');
        break;
      case 'garbage:gave_you':
        get().toast(`Bạn đã nhét ${cardName((p.card as { type: CardType }).type)} vào chồng bài rút`);
        break;
      case 'kitten:placed_you':
        get().toast(`Đã đặt Mèo Nổ ở vị trí ${Number(p.index) + 1}/${String(p.deckSize)}`);
        break;
      case 'nope:played':
        set({ fx: { id: ++seq, kind: (p.totalNopes as number) % 2 === 1 ? 'nope' : 'yup' }, passedFor: null });
        break;
      case 'kitten:drawn':
        set({ fx: { id: ++seq, kind: 'explode' } });
        break;
      case 'defuse:played':
        set({ fx: { id: ++seq, kind: 'defuse' } });
        break;
      case 'reaction:open':
        set({ passedFor: null });
        break;
      default:
        break;
    }
  }
}
