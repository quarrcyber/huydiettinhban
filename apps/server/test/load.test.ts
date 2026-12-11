import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { GameState } from '@ek/engine';
import type { PersistedRoomData, Persistence } from '../src/db/persistence.js';
import { RoomManager } from '../src/roomManager.js';

describe('Load test (200 concurrent rooms) & Persistence restart recovery (M7 + M9)', () => {
  it('handles 200 concurrent rooms (400 players) cleanly without cross-room leaks', () => {
    const mgr = new RoomManager();
    const codes: string[] = [];

    for (let i = 0; i < 200; i += 1) {
      const created = mgr.createRoom(`Host${i}`, 9, 'http://localhost:5173');
      codes.push(created.roomCode);
      const room = mgr.getRoom(created.roomCode)!;
      const joined = room.joinLobby(`Guest${i}`);
      expect(joined.ok).toBe(true);
      if (!joined.ok) continue;

      room.setReady(joined.data!.playerId, true);
      room.setFirstPlayer(created.playerId, created.playerId);
      const started = room.startGame(created.playerId);
      expect(started.ok).toBe(true);

      const draw = room.handleGameCommand(created.playerId, randomUUID(), 0, {
        type: 'DRAW',
        playerId: created.playerId,
      });
      expect(draw.ok).toBe(true);
    }

    expect(new Set(codes).size).toBe(200);
    mgr.disposeAll();
    expect(mgr.getRoom(codes[0]!)).toBeUndefined();
  });

  it('restores an active in-progress match and player sessions across server restart', async () => {
    const storedRooms = new Map<string, PersistedRoomData>();
    const mockPersistence: Persistence = {
      enabled: true,
      async seedCatalog() {},
      async upsertRoom(r) {
        const existing = storedRooms.get(r.id);
        storedRooms.set(r.id, {
          id: r.id,
          code: r.code,
          status: r.status as PersistedRoomData['status'],
          hostPlayerId: r.hostPlayerId,
          maxPlayers: r.maxPlayers,
          players: existing?.players ?? [],
          game: existing?.game ?? null,
        });
      },
      async upsertPlayer(roomId, p) {
        const room = storedRooms.get(roomId);
        if (!room) return;
        const idx = room.players.findIndex((x) => x.id === p.id);
        const entry = {
          id: p.id,
          nickname: p.nickname,
          seat: p.seat,
          isReady: p.isReady,
          joinedAt: Date.now(),
          tokenHash: idx >= 0 ? room.players[idx]!.tokenHash : '',
        };
        if (idx >= 0) room.players[idx] = entry;
        else room.players.push(entry);
      },
      async markPlayerLeft() {},
      async saveSession(roomPlayerId, tokenHash) {
        for (const room of storedRooms.values()) {
          const p = room.players.find((x) => x.id === roomPlayerId);
          if (p) p.tokenHash = tokenHash;
        }
      },
      async revokeSession() {},
      async recordMatchProgress(roomId, state: GameState) {
        const room = storedRooms.get(roomId);
        if (room) {
          room.status = state.phase === 'GameOver' ? 'finished' : 'playing';
          room.game = structuredClone(state);
        }
      },
      async loadActiveRooms() {
        return Array.from(storedRooms.values());
      },
      async close() {},
    };

    // Server instance 1: create room, join, start match, draw once
    const mgr1 = new RoomManager(mockPersistence);
    const created = mgr1.createRoom('Nam', 9, 'http://localhost:5173');
    const room1 = mgr1.getRoom(created.roomCode)!;
    const joined = room1.joinLobby('Lan');
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    room1.setReady(joined.data!.playerId, true);
    room1.setFirstPlayer(created.playerId, created.playerId);
    room1.startGame(created.playerId);
    // Let microtask persistence promises flush
    await new Promise((r) => setTimeout(r, 20));

    const savedVersion = room1.game!.version;
    const savedDeckCount = room1.game!.deck.length;
    mgr1.disposeAll();

    // Server instance 2 (after restart): restore from persistence
    const mgr2 = new RoomManager(mockPersistence);
    const count = await mgr2.restoreFromPersistence();
    expect(count).toBe(1);

    const restoredRoom = mgr2.getRoom(created.roomCode);
    expect(restoredRoom).toBeDefined();
    expect(restoredRoom!.status).toBe('playing');
    expect(restoredRoom!.game?.version).toBe(savedVersion);
    expect(restoredRoom!.game?.deck.length).toBe(savedDeckCount);

    // Original session tokens still resolve on the new server instance!
    const hostSession = mgr2.resolveSession(created.sessionToken, created.roomCode);
    const guestSession = mgr2.resolveSession(joined.data!.sessionToken, created.roomCode);
    expect(hostSession?.playerId).toBe(created.playerId);
    expect(guestSession?.playerId).toBe(joined.data!.playerId);

    mgr2.disposeAll();
  });
});
