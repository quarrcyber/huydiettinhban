import { CARD_DEFINITIONS, type DomainEvent, type GameState } from '@ek/engine';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import {
  cardDefinitionsTable,
  gameEventsTable,
  matchesTable,
  roomsTable,
} from './schema.js';

export interface Persistence {
  readonly enabled: boolean;
  seedCatalog(): Promise<void>;
  upsertRoom(room: { id: string; code: string; status: string; hostPlayerId: string; maxPlayers: number }): Promise<void>;
  recordMatchProgress(roomId: string, state: GameState, events: readonly DomainEvent[]): Promise<void>;
  close(): Promise<void>;
}

const NOOP_PERSISTENCE: Persistence = {
  enabled: false,
  async seedCatalog() {},
  async upsertRoom() {},
  async recordMatchProgress() {},
  async close() {},
};

const SNAPSHOT_INTERVAL = 20;

/**
 * Optional PostgreSQL persistence (M3 §5).
 * When DATABASE_URL is unset, returns a zero-overhead no-op store so local dev works out of the box.
 */
export function createPersistence(databaseUrl = process.env.DATABASE_URL): Persistence {
  if (!databaseUrl) return NOOP_PERSISTENCE;

  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool);

  return {
    enabled: true,

    async seedCatalog() {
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

    async close() {
      await pool.end();
    },
  };
}
