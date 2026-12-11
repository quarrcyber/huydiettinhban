import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import type { AckResponse, CreateRoomResponse, JoinRoomResponse, RoomView } from '@ek/protocol';
import { createServer, type ServerBundle } from '../src/server.js';

function waitForEvent<T>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 4000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onData);
      reject(new Error(`Timeout waiting for ${event}`));
    }, timeoutMs);
    const onData = (data: T) => {
      if (predicate && !predicate(data)) return;
      clearTimeout(timer);
      socket.off(event, onData);
      resolve(data);
    };
    socket.on(event, onData);
  });
}

function emitAck<T = undefined>(socket: Socket, event: string, payload?: unknown): Promise<AckResponse<T>> {
  return new Promise((resolve, reject) => {
    socket.timeout(4000).emit(event, payload ?? {}, (err: Error | null, res: AckResponse<T>) => {
      if (err) reject(err);
      else resolve(res);
    });
  });
}

describe('Live HTTP + Socket.IO multiplayer E2E (M9)', () => {
  let bundle: ServerBundle;
  let baseUrl: string;

  beforeAll(async () => {
    bundle = await createServer({ publicOrigin: 'http://localhost:5173', corsOrigin: true });
    await bundle.app.listen({ port: 0, host: '127.0.0.1' });
    const addr = bundle.app.server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind ephemeral port');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    bundle.io.disconnectSockets(true);
    await bundle.app.close();
  });

  it('completes create -> join -> sync editions -> ready -> start -> draw -> reconnect without leaking hidden cards', async () => {
    // 1. Host creates room via REST
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'HostNam' }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as CreateRoomResponse;
    expect(created.roomCode).toHaveLength(6);

    // 2. Guest joins room via REST
    const joinRes = await fetch(`${baseUrl}/api/rooms/${created.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'GuestLan' }),
    });
    expect(joinRes.status).toBe(200);
    const joined = (await joinRes.json()) as JoinRoomResponse;

    // 3. Connect both via Socket.IO
    const s1 = createClient(baseUrl, {
      auth: { roomCode: created.roomCode, sessionToken: created.sessionToken },
      transports: ['websocket'],
    });
    const s2 = createClient(baseUrl, {
      auth: { roomCode: created.roomCode, sessionToken: joined.sessionToken },
      transports: ['websocket'],
    });
    let s1Reconnect: Socket | null = null;

    try {
      await Promise.all([waitForEvent<RoomView>(s1, 'room:state'), waitForEvent<RoomView>(s2, 'room:state')]);

      // 4. Host unticks Original edition -> guest immediately sees editions: []
      const guestSeesEmpty = waitForEvent<RoomView>(s2, 'room:state', (v) => v.editions.length === 0);
      expect((await emitAck(s1, 'lobby:setEditions', { editions: [] })).ok).toBe(true);
      expect((await guestSeesEmpty).editions).toEqual([]);

      // Re-enable Original edition
      const guestSeesOriginal = waitForEvent<RoomView>(s2, 'room:state', (v) => v.editions.includes('original'));
      expect((await emitAck(s1, 'lobby:setEditions', { editions: ['original'] })).ok).toBe(true);
      expect((await guestSeesOriginal).editions).toEqual(['original']);

      // 5. Guest readies up, Host sets first player and starts
      expect((await emitAck(s2, 'lobby:ready', { ready: true })).ok).toBe(true);
      expect((await emitAck(s1, 'lobby:setFirstPlayer', { firstPlayerId: created.playerId })).ok).toBe(true);

      const p1StateP = waitForEvent<RoomView>(s1, 'room:state', (v) => v.status === 'playing' && v.game !== null);
      const p2StateP = waitForEvent<RoomView>(s2, 'room:state', (v) => v.status === 'playing' && v.game !== null);
      expect((await emitAck(s1, 'lobby:start')).ok).toBe(true);

      const [p1View, p2View] = await Promise.all([p1StateP, p2StateP]);
      expect(p1View.status).toBe('playing');
      expect(p1View.game?.yourHand).toHaveLength(8);
      expect(p2View.game?.yourHand).toHaveLength(8);
      expect(p1View.game?.deckCount).toBe(35);

      // Security check: p1's view contains none of p2's card IDs
      const p1Json = JSON.stringify(p1View);
      for (const card of p2View.game!.yourHand) {
        expect(p1Json).not.toContain(`"${card.id}"`);
      }

      // 6. Host draws a card -> version increments
      const drawAck = await emitAck(s1, 'game:draw', {
        commandId: randomUUID(),
        expectedVersion: p1View.game!.version,
      });
      expect(drawAck.ok).toBe(true);

      // 7. Reconnect test: new socket for Host replaces old socket and receives live RoomView
      const s1Replaced = waitForEvent(s1, 'session:replaced');
      s1Reconnect = createClient(baseUrl, {
        auth: { roomCode: created.roomCode, sessionToken: created.sessionToken },
        transports: ['websocket'],
      });
      const reconnectedView = await waitForEvent<RoomView>(s1Reconnect, 'room:state');
      await s1Replaced;
      expect(reconnectedView.status).toBe('playing');
      expect(reconnectedView.game?.version).toBeGreaterThanOrEqual(1);
    } finally {
      s1.disconnect();
      s1Reconnect?.disconnect();
      s2.disconnect();
    }
  });
});
