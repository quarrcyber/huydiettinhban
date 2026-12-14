import { z } from 'zod';
import type { CardType, DomainEvent, PlayerView, ProfileId } from '@ek/engine';

// ---------------------------------------------------------------------------
// Constants & primitives (M3 §4.5)
// ---------------------------------------------------------------------------

/** 31 unambiguous uppercase characters (no I, L, O, 0, 1). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

export const RoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_CODE_LENGTH)
  .regex(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/, 'Mã phòng gồm 6 ký tự hợp lệ.');

export const NicknameSchema = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập tên hiển thị.')
  .max(20, 'Tên tối đa 20 ký tự.');

export const CardTypeSchema = z.enum([
  'exploding_kitten',
  'defuse',
  'nope',
  'see_the_future',
  'skip',
  'attack',
  'shuffle',
  'favor',
  'cat_tacocat',
  'cat_cattermelon',
  'cat_hairy_potato_cat',
  'cat_rainbow_ralphing_cat',
  'cat_beard_cat',
  'imploding_kitten',
  'reverse',
  'draw_from_bottom',
  'alter_the_future',
  'feral_cat',
  'targeted_attack',
  'streaking_kitten',
  'super_skip',
  'see_the_future_5x',
  'alter_the_future_5x',
  'swap_top_and_bottom',
  'garbage_collection',
  'catomic_bomb',
  'mark',
  'curse_of_the_cat_butt',
] satisfies readonly [CardType, ...CardType[]]);

// ---------------------------------------------------------------------------
// REST API schemas
// ---------------------------------------------------------------------------

const PRESET_AVATAR_RE = /^\/assets\/avatars\/avatar-(0[1-9]|1[0-5])\.webp$/;
const DATA_IMAGE_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

/**
 * Ephemeral session-scoped avatar: either one of the 6 bundled presets or a client-resized
 * data URL (<= 24 KB base64, ~18 KB binary). Never persisted to disk; cleared automatically
 * when the player leaves, the room closes, or the 10-minute disconnect session expires.
 */
export const AvatarSchema = z
  .string()
  .max(24_000, 'Ảnh đại diện quá lớn.')
  .refine((v) => PRESET_AVATAR_RE.test(v) || DATA_IMAGE_RE.test(v), 'Định dạng ảnh đại diện không hợp lệ.');

export const CreateRoomBodySchema = z.object({
  nickname: NicknameSchema,
  avatar: AvatarSchema.optional(),
  maxPlayers: z.number().int().min(2).max(10).optional().default(9),
});
export type CreateRoomBody = z.infer<typeof CreateRoomBodySchema>;

export const JoinRoomBodySchema = z.object({
  nickname: NicknameSchema,
  avatar: AvatarSchema.optional(),
});
export type JoinRoomBody = z.infer<typeof JoinRoomBodySchema>;

export type RoomStatus = 'lobby' | 'playing' | 'finished';

/** Active card editions/expansions selectable in lobby (extendable for future expansions). */
export const EditionIdSchema = z.enum(['original', 'imploding', 'streaking']);
export type EditionId = z.infer<typeof EditionIdSchema>;

export interface LobbyPlayerView {
  id: string;
  nickname: string;
  avatar?: string | null;
  seat: number;
  isHost: boolean;
  isReady: boolean;
  isConnected: boolean;
  /** True when the player is waiting in the lobby (including eliminated players who returned early). */
  inLobby: boolean;
}

export interface RoomView {
  roomCode: string;
  status: RoomStatus;
  hostPlayerId: string;
  maxPlayers: number;
  profileId: ProfileId | null;
  editions: EditionId[];
  isHouseRule: boolean;
  firstPlayerId: string | null;
  players: LobbyPlayerView[];
  youId: string;
  /** True when the viewer is currently on the lobby screen rather than the active/finished board. */
  youInLobby: boolean;
  /** Epoch ms when an unstarted lobby will automatically close due to inactivity (null while playing). */
  lobbyExpiresAt?: number | null;
  game: PlayerView | null;
}

export interface CreateRoomResponse {
  roomCode: string;
  joinUrl: string;
  playerId: string;
  sessionToken: string;
  room: RoomView;
}

export interface JoinRoomResponse {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  room: RoomView;
}

export interface RoomCheckResponse {
  exists: boolean;
  roomCode: string;
  status?: RoomStatus;
  playerCount?: number;
  maxPlayers?: number;
}

// ---------------------------------------------------------------------------
// WebSocket Client -> Server payload schemas (M3 §4.1 & §4.2)
// ---------------------------------------------------------------------------

const CommandEnvelopeBase = z.object({
  commandId: z.string().uuid(),
  expectedVersion: z.number().int().nonnegative(),
});

export const LobbyReadyPayloadSchema = z.object({
  ready: z.boolean(),
});

export const LobbyKickPayloadSchema = z.object({
  targetPlayerId: z.string().min(1),
});

export const LobbySetFirstPlayerPayloadSchema = z.object({
  firstPlayerId: z.string().min(1).nullable(),
});

export const LobbySetEditionsPayloadSchema = z.object({
  editions: z.array(EditionIdSchema),
});

export const PlayCardsPayloadSchema = CommandEnvelopeBase.extend({
  cardIds: z.array(z.string().min(1)).min(1).max(5),
  targetId: z.string().min(1).optional(),
  namedType: CardTypeSchema.optional(),
});

export const NopePayloadSchema = CommandEnvelopeBase.extend({
  cardId: z.string().min(1),
});

export const PassPayloadSchema = CommandEnvelopeBase;

export const DrawPayloadSchema = CommandEnvelopeBase;

export const PlaceKittenPayloadSchema = CommandEnvelopeBase.extend({
  index: z.number().int().nonnegative(),
});

export const RespondFavorPayloadSchema = CommandEnvelopeBase.extend({
  cardId: z.string().min(1),
});

export const PickCardPayloadSchema = CommandEnvelopeBase.extend({
  index: z.number().int().nonnegative(),
});

export const ShuffleDeckPayloadSchema = CommandEnvelopeBase.extend({
  done: z.boolean().optional(),
});

export const AlterFuturePayloadSchema = CommandEnvelopeBase.extend({
  order: z.array(z.string().min(1)).min(1).max(5),
});

export const GarbageGivePayloadSchema = CommandEnvelopeBase.extend({
  cardId: z.string().min(1),
});

export const ChooseDiscardPayloadSchema = CommandEnvelopeBase.extend({
  cardId: z.string().min(1),
});

export const ReorderHandPayloadSchema = z.object({
  cardIds: z.array(z.string().min(1)).min(1),
});

export type PlayCardsPayload = z.infer<typeof PlayCardsPayloadSchema>;
export type NopePayload = z.infer<typeof NopePayloadSchema>;
export type PassPayload = z.infer<typeof PassPayloadSchema>;
export type DrawPayload = z.infer<typeof DrawPayloadSchema>;
export type PlaceKittenPayload = z.infer<typeof PlaceKittenPayloadSchema>;
export type RespondFavorPayload = z.infer<typeof RespondFavorPayloadSchema>;
export type PickCardPayload = z.infer<typeof PickCardPayloadSchema>;
export type ChooseDiscardPayload = z.infer<typeof ChooseDiscardPayloadSchema>;

// ---------------------------------------------------------------------------
// Server -> Client Ack & Sync envelopes
// ---------------------------------------------------------------------------

export interface AckOk<T = undefined> {
  ok: true;
  version?: number;
  data?: T;
}

export interface AckError {
  ok: false;
  code: string;
  message: string;
  suggestedNickname?: string;
}

export type AckResponse<T = undefined> = AckOk<T> | AckError;

export interface GameUpdatePacket {
  version: number;
  events: DomainEvent[];
  view: PlayerView;
}

export interface ErrorCodes {
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND';
  ROOM_FULL: 'ROOM_FULL';
  GAME_IN_PROGRESS: 'GAME_IN_PROGRESS';
  NICKNAME_TAKEN: 'NICKNAME_TAKEN';
  UNAUTHORIZED: 'UNAUTHORIZED';
  NOT_HOST: 'NOT_HOST';
  NOT_ENOUGH_PLAYERS: 'NOT_ENOUGH_PLAYERS';
  PLAYERS_NOT_READY: 'PLAYERS_NOT_READY';
  STALE: 'STALE';
  RATE_LIMITED: 'RATE_LIMITED';
  INVALID_PAYLOAD: 'INVALID_PAYLOAD';
}
