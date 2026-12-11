import {
  bigserial,
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/** M3 §5 — 8-table PostgreSQL schema for rooms, sessions, matches, event log, and card catalog. */

export const roomsTable = pgTable('rooms', {
  id: uuid('id').primaryKey(),
  code: varchar('code', { length: 12 }).notNull().unique(),
  status: varchar('status', { length: 24 }).notNull(),
  hostPlayerId: uuid('host_player_id').notNull(),
  maxPlayers: integer('max_players').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
});

export const roomPlayersTable = pgTable('room_players', {
  id: uuid('id').primaryKey(),
  roomId: uuid('room_id')
    .notNull()
    .references(() => roomsTable.id, { onDelete: 'cascade' }),
  nickname: varchar('nickname', { length: 32 }).notNull(),
  seat: integer('seat').notNull(),
  isReady: boolean('is_ready').default(false).notNull(),
  isConnected: boolean('is_connected').default(false).notNull(),
  joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  leftAt: timestamp('left_at', { withTimezone: true }),
});

export const playerSessionsTable = pgTable('player_sessions', {
  id: uuid('id').primaryKey(),
  roomPlayerId: uuid('room_player_id')
    .notNull()
    .references(() => roomPlayersTable.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const matchesTable = pgTable('matches', {
  id: uuid('id').primaryKey(),
  roomId: uuid('room_id')
    .notNull()
    .references(() => roomsTable.id, { onDelete: 'cascade' }),
  ruleProfile: varchar('rule_profile', { length: 32 }).notNull(),
  status: varchar('status', { length: 24 }).notNull(),
  winnerPlayerId: uuid('winner_player_id'),
  snapshot: jsonb('snapshot').notNull(),
  version: integer('version').default(0).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
});

export const matchPlayersTable = pgTable(
  'match_players',
  {
    matchId: uuid('match_id')
      .notNull()
      .references(() => matchesTable.id, { onDelete: 'cascade' }),
    roomPlayerId: uuid('room_player_id')
      .notNull()
      .references(() => roomPlayersTable.id, { onDelete: 'cascade' }),
    seat: integer('seat').notNull(),
    eliminatedOrder: integer('eliminated_order'),
    eliminatedAt: timestamp('eliminated_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.roomPlayerId] })],
);

export const gameEventsTable = pgTable('game_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  matchId: uuid('match_id')
    .notNull()
    .references(() => matchesTable.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  type: varchar('type', { length: 48 }).notNull(),
  actorId: uuid('actor_id'),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const cardDefinitionsTable = pgTable('card_definitions', {
  cardType: varchar('card_type', { length: 40 }).primaryKey(),
  icon: varchar('icon', { length: 40 }).notNull(),
  nopeable: boolean('nopeable').notNull(),
  playableAlone: boolean('playable_alone').notNull(),
  expansion: varchar('expansion', { length: 32 }).default('original').notNull(),
});

export const assetMetadataTable = pgTable('asset_metadata', {
  assetId: varchar('asset_id', { length: 64 }).primaryKey(),
  cardType: varchar('card_type', { length: 40 })
    .notNull()
    .references(() => cardDefinitionsTable.cardType, { onDelete: 'cascade' }),
  filename: varchar('filename', { length: 128 }).notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  status: varchar('status', { length: 24 }).notNull(),
});
