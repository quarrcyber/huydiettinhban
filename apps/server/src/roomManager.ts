import type { CreateRoomResponse, RoomCheckResponse } from '@ek/protocol';
import type { Persistence } from './db/persistence.js';
import { RoomActor } from './roomActor.js';
import { generateRoomCode, hashToken } from './rng.js';

export interface SessionRecord {
  roomCode: string;
  playerId: string;
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomActor>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly persistence: Persistence | undefined;

  constructor(persistence?: Persistence) {
    this.persistence = persistence;
  }

  createRoom(nickname: string, maxPlayers: number, publicOrigin: string): CreateRoomResponse {
    const code = generateRoomCode((c) => this.rooms.has(c));
    const room = new RoomActor({
      code,
      maxPlayers,
      hostNickname: nickname,
      persistence: this.persistence,
      onExpired: (expiredCode) => {
        this.rooms.delete(expiredCode);
      },
      onSessionRegistered: (tokenHash, roomCode, playerId) => {
        this.sessions.set(tokenHash, { roomCode, playerId });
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
      maxPlayers: room.maxPlayers,
    };
  }

  resolveSession(sessionToken: string, roomCode: string): SessionRecord | null {
    const rec = this.sessions.get(hashToken(sessionToken));
    if (!rec) return null;
    if (rec.roomCode !== roomCode.trim().toUpperCase()) return null;
    return rec;
  }

  disposeAll(): void {
    for (const room of this.rooms.values()) room.dispose();
    this.rooms.clear();
    this.sessions.clear();
  }
}
