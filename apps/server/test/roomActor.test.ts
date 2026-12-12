import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RoomManager } from '../src/roomManager.js';
import { RoomActor, type SocketSender } from '../src/roomActor.js';

function fakeSocket(id: string): SocketSender & { sent: Array<{ event: string; payload: unknown }>; disconnected: boolean } {
  const sock = {
    id,
    sent: [] as Array<{ event: string; payload: unknown }>,
    disconnected: false,
    emit(event: string, payload: unknown) {
      sock.sent.push({ event, payload });
    },
    disconnect() {
      sock.disconnected = true;
    },
  };
  return sock;
}

describe('RoomManager & RoomActor', () => {
  it('handles create, join, duplicate nickname suggestion, ready, start, and idempotent draw', async () => {
    const mgr = new RoomManager();
    const created = mgr.createRoom('Nam', 4, 'http://localhost:5173');
    const room = mgr.getRoom(created.roomCode)!;

    // Duplicate nickname rejected with suggestion
    const dup = room.joinLobby('nam ');
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.code).toBe('NICKNAME_TAKEN');
      expect(dup.suggestedNickname).toBe('nam (2)');
    }

    const joined = room.joinLobby('Lan');
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    const s1 = fakeSocket('s1');
    const s2 = fakeSocket('s2');
    room.attachSocket(created.playerId, s1);
    room.attachSocket(joined.data!.playerId, s2);

    // Cannot start before everyone is ready
    const earlyStart = room.startGame(created.playerId);
    expect(earlyStart.ok).toBe(false);
    if (!earlyStart.ok) expect(earlyStart.code).toBe('PLAYERS_NOT_READY');

    room.setReady(joined.data!.playerId, true);
    room.setFirstPlayer(created.playerId, created.playerId);

    const started = room.startGame(created.playerId);
    expect(started.ok).toBe(true);
    expect(room.status).toBe('playing');

    // New player joining mid-match waits in the lobby without disturbing the active game
    const lateJoin = room.joinLobby('Minh');
    expect(lateJoin.ok).toBe(true);
    if (lateJoin.ok) {
      expect(lateJoin.data!.room.youInLobby).toBe(true);
      expect(room.game?.players).toHaveLength(2);
    }

    // Idempotent commandId replay
    const cmdId = randomUUID();
    const firstDraw = room.handleGameCommand(created.playerId, cmdId, 0, {
      type: 'DRAW',
      playerId: created.playerId,
    });
    expect(firstDraw.ok).toBe(true);
    const replayDraw = room.handleGameCommand(created.playerId, cmdId, 0, {
      type: 'DRAW',
      playerId: created.playerId,
    });
    expect(replayDraw).toEqual(firstDraw);

    // Stale expectedVersion rejected
    const stale = room.handleGameCommand(created.playerId, randomUUID(), 0, {
      type: 'DRAW',
      playerId: created.playerId,
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.code).toBe('STALE');

    // Second socket for same session replaces old socket
    const s1New = fakeSocket('s1-new');
    room.attachSocket(created.playerId, s1New);
    expect(s1.disconnected).toBe(true);

    // Leaving during match when only 1 connected player remains cancels the room immediately
    room.leaveRoom(joined.data!.playerId);
    expect(mgr.getRoom(created.roomCode)).toBeUndefined();
    expect(s1New.sent.some((m) => m.event === 'room:closed')).toBe(true);

    mgr.disposeAll();
  });

  it('auto-closes an unstarted lobby after lobbyIdleTimeoutMs and disconnects players', async () => {
    let expiredCode: string | null = null;
    const revoked: string[] = [];
    const room = new RoomActor({
      code: 'IDLE01',
      maxPlayers: 5,
      hostNickname: 'Host',
      lobbyIdleTimeoutMs: 40,
      onExpired: (c) => {
        expiredCode = c;
      },
      onSessionRegistered: () => {},
      onSessionRevoked: (h) => {
        revoked.push(h);
      },
    });
    const hostId = room.players[0]!.id;
    const sock = fakeSocket('idle-host');
    room.attachSocket(hostId, sock);
    expect(room.buildRoomView(hostId).lobbyExpiresAt).not.toBeNull();

    await new Promise((r) => setTimeout(r, 90));

    expect(expiredCode).toBe('IDLE01');
    expect(sock.disconnected).toBe(true);
    expect(
      sock.sent.some(
        (m) => m.event === 'room:closed' && (m.payload as { reason?: string })?.reason === 'LOBBY_TIMEOUT',
      ),
    ).toBe(true);
    expect(revoked.length).toBe(1);
  });

  it('cancels lobbyIdleTimeoutMs once the game starts', async () => {
    let expired = false;
    const room = new RoomActor({
      code: 'PLAY01',
      maxPlayers: 5,
      hostNickname: 'Host',
      lobbyIdleTimeoutMs: 50,
      onExpired: () => {
        expired = true;
      },
      onSessionRegistered: () => {},
      onSessionRevoked: () => {},
    });
    const hostId = room.players[0]!.id;
    const joined = room.joinLobby('Guest');
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    room.attachSocket(hostId, fakeSocket('h'));
    room.attachSocket(joined.data!.playerId, fakeSocket('g'));
    room.setReady(joined.data!.playerId, true);
    expect(room.startGame(hostId).ok).toBe(true);
    expect(room.buildRoomView(hostId).lobbyExpiresAt).toBeNull();

    await new Promise((r) => setTimeout(r, 90));
    expect(expired).toBe(false);
    expect(room.status).toBe('playing');
    room.dispose();
  });
});
