import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CARD_DEFINITIONS, type DomainEvent, type GameState } from '@ek/engine';
import type { RoomStatus } from '@ek/protocol';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import {
  assetMetadataTable,
  cardDefinitionsTable,
  gameEventsTable,
  matchesTable,
  matchPlayersTable,
  playerSessionsTable,
  roomPlayersTable,
  roomsTable,
} from './schema.js';
import { newId } from '../rng.js';

export interface PersistedPlayerData {
  id: string;
  nickname: string;
  seat: number;
  isReady: boolean;
  joinedAt: number;
  tokenHash: string;
}

export interface PersistedRoomData {
  id: string;
  code: string;
  status: RoomStatus;
  hostPlayerId: string;
  maxPlayers: number;
  players: PersistedPlayerData[];
  game: GameState | null;
}

export interface Persistence {
  readonly enabled: boolean;
  seedCatalog(manifestPath?: string): Promise<void>;
  upsertRoom(room: { id: string; code: string; status: string; hostPlayerId: string; maxPlayers: number }): Promise<void>;
  upsertPlayer(roomId: string, player: { id: string; nickname: string; seat: number; isReady: boolean; isConnected: boolean }): Promise<void>;
  markPlayerLeft(playerId: string): Promise<void>;
  saveSession(roomPlayerId: string, tokenHash: string): Promise<void>;
  revokeSession(tokenHash: string): Promise<void>;
  recordMatchProgress(roomId: string, state: GameState, events: readonly DomainEvent[]): Promise<void>;
  loadActiveRooms(): Promise<PersistedRoomData[]>;
  close(): Promise<void>;
}

const NOOP_PERSISTENCE: Persistence = {
  enabled: false,
  async seedCatalog() {},
  async upsertRoom() {},
  async upsertPlayer() {},
  async markPlayerLeft() {},
  async saveSession() {},
  async revokeSession() {},
  async recordMatchProgress() {},
  async loadActiveRooms() {
    return [];
  },
  async close() {},
};

const SNAPSHOT_INTERVAL = 20;

/**
 * Complete 8-table PostgreSQL persistence with startup recovery (M3 §5 & M7).
 * When DATABASE_URL is unset, returns a zero-overhead no-op store so local dev works out of the box.
 */
export function createPersistence(databaseUrl = process.env.DATABASE_URL): Persistence {
  if (!databaseUrl) return NOOP_PERSISTENCE;

  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool);

  return {
    enabled: true,

    async seedCatalog(manifestPath) {
      for (const def of CARD_DEFINITIONS) {
        await db
          .insert(cardDefinitionsTable)
          .values({
            cardType: def.type,
            icon: def.icon,
            nopeable: def.nopeable,
            playableAlone: def.playableAlone,
            expansion: 'original',
          })
          .onConflictDoNothing();
      }

      const mPath = manifestPath ?? resolve(process.cwd(), '../web/public/asset-manifest.json');
      if (existsSync(mPath)) {
        try {
          const raw = JSON.parse(readFileSync(mPath, 'utf-8')) as {
            assets?: Array<{
              assetId: string;
              cardType: string;
              filename: string;
              width: number;
              height: number;
              extractionStatus: string;
            }>;
          };
          const validTypes = new Set<string>(CARD_DEFINITIONS.map((d) => d.type));
          for (const a of raw.assets ?? []) {
            if (!validTypes.has(a.cardType)) continue;
            await db
              .insert(assetMetadataTable)
              .values({
                assetId: a.assetId,
                cardType: a.cardType,
                filename: a.filename,
                width: a.width,
                height: a.height,
                status: a.extractionStatus,
              })
              .onConflictDoNothing();
          }
        } catch (err) {
          console.error('[persistence] seed asset_metadata failed:', err);
        }
      }
    },

    async upsertRoom(room) {
      await db
        .insert(roomsTable)
        .values({
          id: room.id,
          code: room.code,
          status: room.status,
          hostPlayerId: room.hostPlayerId,
          maxPlayers: room.maxPlayers,
        })
        .onConflictDoUpdate({
          target: roomsTable.id,
          set: {
            status: room.status,
            hostPlayerId: room.hostPlayerId,
          },
        });
    },

    async upsertPlayer(roomId, player) {
      await db
        .insert(roomPlayersTable)
        .values({
          id: player.id,
          roomId,
          nickname: player.nickname,
          seat: player.seat,
          isReady: player.isReady,
          isConnected: player.isConnected,
        })
        .onConflictDoUpdate({
          target: roomPlayersTable.id,
          set: {
            isReady: player.isReady,
            isConnected: player.isConnected,
            leftAt: null,
          },
        });
    },

    async markPlayerLeft(playerId) {
      await db
        .update(roomPlayersTable)
        .set({ leftAt: new Date(), isConnected: false })
        .where(eq(roomPlayersTable.id, playerId));
    },

    async saveSession(roomPlayerId, tokenHash) {
      await db
        .insert(playerSessionsTable)
        .values({
          id: newId(),
          roomPlayerId,
          tokenHash,
        })
        .onConflictDoNothing();
    },

    async revokeSession(tokenHash) {
      await db
        .update(playerSessionsTable)
        .set({ revokedAt: new Date() })
        .where(eq(playerSessionsTable.tokenHash, tokenHash));
    },

    async recordMatchProgress(roomId, state, events) {
      const shouldSnapshot =
        state.version === 0 || state.phase === 'GameOver' || state.version % SNAPSHOT_INTERVAL === 0;

      if (shouldSnapshot) {
        await db
          .insert(matchesTable)
          .values({
            id: state.gameId,
            roomId,
            ruleProfile: state.profileId,
            status: state.phase === 'GameOver' ? 'finished' : 'playing',
            winnerPlayerId: state.winnerId,
            snapshot: state,
            version: state.version,
            endedAt: state.phase === 'GameOver' ? new Date() : null,
          })
          .onConflictDoUpdate({
            target: matchesTable.id,
            set: {
              status: state.phase === 'GameOver' ? 'finished' : 'playing',
              winnerPlayerId: state.winnerId,
              snapshot: state,
              version: state.version,
              endedAt: state.phase === 'GameOver' ? new Date() : null,
            },
          });

        for (const p of state.players) {
          const elimIdx = state.eliminatedOrder.indexOf(p.id);
          await db
            .insert(matchPlayersTable)
            .values({
              matchId: state.gameId,
              roomPlayerId: p.id,
              seat: p.seat,
              eliminatedOrder: elimIdx >= 0 ? elimIdx + 1 : null,
              eliminatedAt: elimIdx >= 0 ? new Date() : null,
            })
            .onConflictDoUpdate({
              target: [matchPlayersTable.matchId, matchPlayersTable.roomPlayerId],
              set: {
                eliminatedOrder: elimIdx >= 0 ? elimIdx + 1 : null,
                eliminatedAt: elimIdx >= 0 ? new Date() : null,
              },
            });
        }
      }

      if (events.length > 0) {
        await db.insert(gameEventsTable).values(
          events.map((e) => ({
            matchId: state.gameId,
            version: e.version,
            type: e.type,
            actorId:
              typeof e.payload.actorId === 'string'
                ? e.payload.actorId
                : typeof e.payload.playerId === 'string'
                  ? e.payload.playerId
                  : null,
            payload: e.payload,
          })),
        );
      }

      if (state.phase === 'GameOver') {
        await db.update(roomsTable).set({ status: 'finished' }).where(eq(roomsTable.id, roomId));
      }
    },

    async loadActiveRooms() {
      const activeRooms = await db
        .select()
        .from(roomsTable)
        .where(inArray(roomsTable.status, ['lobby', 'playing', 'finished']));

      const out: PersistedRoomData[] = [];
      for (const r of activeRooms) {
        const players = await db
          .select()
          .from(roomPlayersTable)
          .where(and(eq(roomPlayersTable.roomId, r.id), isNull(roomPlayersTable.leftAt)));

        const hydratedPlayers: PersistedPlayerData[] = [];
        for (const p of players) {
          const [session] = await db
            .select()
            .from(playerSessionsTable)
            .where(and(eq(playerSessionsTable.roomPlayerId, p.id), isNull(playerSessionsTable.revokedAt)))
            .orderBy(desc(playerSessionsTable.lastSeenAt))
            .limit(1);
          if (!session) continue;
          hydratedPlayers.push({
            id: p.id,
            nickname: p.nickname,
            seat: p.seat,
            isReady: p.isReady,
            joinedAt: p.joinedAt.getTime(),
            tokenHash: session.tokenHash,
          });
        }
        if (hydratedPlayers.length === 0) continue;

        let game: GameState | null = null;
        if (r.status === 'playing' || r.status === 'finished') {
          const [latestMatch] = await db
            .select()
            .from(matchesTable)
            .where(eq(matchesTable.roomId, r.id))
            .orderBy(desc(matchesTable.startedAt))
            .limit(1);
          if (latestMatch?.snapshot) {
            game = latestMatch.snapshot as GameState;
          }
        }

        out.push({
          id: r.id,
          code: r.code,
          status: r.status as RoomStatus,
          hostPlayerId: r.hostPlayerId,
          maxPlayers: r.maxPlayers,
          players: hydratedPlayers,
          game,
        });
      }
      return out;
    },

    async close() {
      await pool.end();
    },
  };
}
