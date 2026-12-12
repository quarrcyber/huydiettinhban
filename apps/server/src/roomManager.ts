import type { CreateRoomResponse, RoomCheckResponse } from '@ek/protocol';
import type { Persistence } from './db/persistence.js';
import { RoomActor } from './roomActor.js';
import { generateRoomCode, hashToken } from './rng.js';

export const SESSION_TTL_MS = 10 * 60_000;

export interface SessionRecord {
  roomCode: string;
  playerId: string;
  expiresAt: number;
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomActor>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly persistence: Persistence | undefined;

  constructor(persistence?: Persistence) {
    this.persistence = persistence;
  }

  createRoom(nickname: string, maxPlayers: number, publicOrigin: string, avatar?: string): CreateRoomResponse {
    const code = generateRoomCode((c) => this.rooms.has(c));
    const room = new RoomActor({
      code,
      maxPlayers,
      hostNickname: nickname,
      hostAvatar: avatar ?? null,
      persistence: this.persistence,
      onExpired: (expiredCode) => {
        this.rooms.delete(expiredCode);
      },
      onSessionRegistered: (tokenHash, roomCode, playerId) => {
        this.sessions.set(tokenHash, {
          roomCode,
          playerId,
          expiresAt: Date.now() + SESSION_TTL_MS,
        });
      },
      onSessionTouched: (tokenHash) => {
        const rec = this.sessions.get(tokenHash);
        if (rec) rec.expiresAt = Date.now() + SESSION_TTL_MS;
      },
      onSessionRevoked: (tokenHash) => {
        this.sessions.delete(tokenHash);
      },
    });
    this.rooms.set(code, room);
    const { playerId, sessionToken } = room.consumeInitialHostCredentials();
    return {
      roomCode: code,
      joinUrl: `${publicOrigin.replace(/\/$/, '')}/${code}`,
      playerId,
      sessionToken,
      room: room.buildRoomView(playerId),
    };
  }

  getRoom(code: string): RoomActor | undefined {
    return this.rooms.get(code.trim().toUpperCase());
  }

  checkRoom(code: string): RoomCheckResponse {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) return { exists: false, roomCode: normalized };
    return {
      exists: true,
      roomCode: room.code,
      status: room.status,
      playerCount: room.players.length,
      maxPlayers: room.effectiveMaxPlayers(),
    };
  }

  resolveSession(sessionToken: string, roomCode: string): SessionRecord | null {
    const hash = hashToken(sessionToken);
    const rec = this.sessions.get(hash);
    if (!rec) return null;
    if (Date.now() > rec.expiresAt) {
      this.sessions.delete(hash);
      return null;
    }
    if (rec.roomCode !== roomCode.trim().toUpperCase()) return null;
    // Sliding 10-minute renewal on reconnect.
    rec.expiresAt = Date.now() + SESSION_TTL_MS;
    return rec;
  }

  async restoreFromPersistence(): Promise<number> {
    if (!this.persistence?.enabled) return 0;
    const saved = await this.persistence.loadActiveRooms();
    for (const data of saved) {
      if (this.rooms.has(data.code)) continue;
      const room = new RoomActor({
        code: data.code,
        maxPlayers: data.maxPlayers,
        restored: data,
        persistence: this.persistence,
        onExpired: (expiredCode) => {
          this.rooms.delete(expiredCode);
        },
        onSessionRegistered: (tokenHash, roomCode, playerId) => {
          this.sessions.set(tokenHash, {
            roomCode,
            playerId,
            expiresAt: Date.now() + SESSION_TTL_MS,
          });
        },
        onSessionTouched: (tokenHash) => {
          const rec = this.sessions.get(tokenHash);
          if (rec) rec.expiresAt = Date.now() + SESSION_TTL_MS;
        },
        onSessionRevoked: (tokenHash) => {
          this.sessions.delete(tokenHash);
        },
      });
      this.rooms.set(data.code, room);
    }
    return saved.length;
  }

  disposeAll(): void {
    for (const room of this.rooms.values()) room.dispose();
    this.rooms.clear();
    this.sessions.clear();
  }
}
