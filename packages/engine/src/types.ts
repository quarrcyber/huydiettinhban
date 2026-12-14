// Domain types for the Exploding Kittens engine.
// Engine is pure: no I/O, no timers, no randomness of its own (Rng is injected).

export type EditionId = 'original' | 'imploding' | 'streaking';

export type CardType =
  | 'exploding_kitten'
  | 'defuse'
  | 'nope'
  | 'see_the_future'
  | 'skip'
  | 'attack'
  | 'shuffle'
  | 'favor'
  | 'cat_tacocat'
  | 'cat_cattermelon'
  | 'cat_hairy_potato_cat'
  | 'cat_rainbow_ralphing_cat'
  | 'cat_beard_cat'
  // Imploding Kittens expansion (only active when 'imploding' is enabled)
  | 'imploding_kitten'
  | 'reverse'
  | 'draw_from_bottom'
  | 'alter_the_future'
  | 'feral_cat'
  | 'targeted_attack'
  // Streaking Kittens expansion (only active when 'streaking' is enabled)
  | 'streaking_kitten'
  | 'super_skip'
  | 'see_the_future_5x'
  | 'alter_the_future_5x'
  | 'swap_top_and_bottom'
  | 'garbage_collection'
  | 'catomic_bomb'
  | 'mark'
  | 'curse_of_the_cat_butt';

export interface Card {
  /** Random per-match instance id (never sequential: a sequence would leak deck position). */
  id: string;
  type: CardType;
  /** True for a face-up Imploding Kitten re-inserted into the draw pile. */
  faceUp?: boolean;
  /** True when publicly revealed on a player's hand via Mark (Streaking Kittens). */
  marked?: boolean;
  /** Client projection flag only: true when hidden from the holder by Curse of the Cat Butt. */
  hidden?: boolean;
}

export type ProfileId = 'original-1deck' | 'original-2deck';

/**
 * Lobby -> Playing{ AwaitingAction | ReactionWindow | AwaitingInput } -> GameOver
 * (see docs/m3-architecture.md §3.3)
 */
export type Phase = 'AwaitingAction' | 'ReactionWindow' | 'AwaitingInput' | 'GameOver';

export interface PlayerState {
  id: string;
  nickname: string;
  avatar?: string | null;
  seat: number;
  hand: Card[];
  alive: boolean;
  turnsRemaining: number;
  /** True when the current player's turns came from an Attack (enables remaining + 2 stacking). */
  underAttack?: boolean;
  /** Consecutive draw timeouts (3 in a row => eliminated as AFK). Reset on any player action. */
  consecutiveTimeouts?: number;
  /** True while afflicted by Curse of the Cat Butt (hand is face-down until a draw completes). */
  blind?: boolean;
  connected: boolean;
}

/** What a played card or combo will do once the Nope window closes. */
export type Effect =
  | { kind: 'attack' }
  | { kind: 'skip' }
  | { kind: 'shuffle' }
  | { kind: 'see_the_future' }
  | { kind: 'favor'; targetId: string }
  | { kind: 'pair'; targetId: string }
  | { kind: 'triple'; targetId: string; namedType: CardType }
  | { kind: 'five' }
  // Imploding Kittens expansion effects
  | { kind: 'reverse' }
  | { kind: 'draw_from_bottom' }
  | { kind: 'alter_the_future' }
  | { kind: 'targeted_attack'; targetId: string }
  // Streaking Kittens expansion effects
  | { kind: 'super_skip' }
  | { kind: 'see_the_future_5x' }
  | { kind: 'alter_the_future_5x' }
  | { kind: 'swap_top_and_bottom' }
  | { kind: 'garbage_collection' }
  | { kind: 'catomic_bomb' }
  | { kind: 'mark'; targetId: string }
  | { kind: 'curse_of_the_cat_butt'; targetId: string };

export interface PendingAction {
  id: string;
  actorId: string;
  cards: Card[];
  effect: Effect;
  /** Total Nopes chained onto this action. Even => resolves, odd => cancelled. */
  nopes: number;
  nopedBy: string[];
}

export interface ReactionWindow {
  endsAt: number;
  ms: number;
  /** Players that explicitly passed. Reset whenever a Nope resets the window. */
  passed: string[];
}

/** A blocker where the engine needs one specific player to answer. */
export type AwaitingInput =
  | { kind: 'defuse_place'; playerId: string; kitten: Card }
  | { kind: 'imploding_place'; playerId: string; kitten: Card }
  | { kind: 'favor_give'; playerId: string; requesterId: string }
  | { kind: 'pair_pick'; playerId: string; targetId: string }
  | { kind: 'triple_give'; playerId: string; requesterId: string; namedType: CardType }
  | { kind: 'shuffle_deck'; playerId: string; shuffledCount?: number }
  | { kind: 'alter_future'; playerId: string; count: number }
  | { kind: 'five_choice'; playerId: string; playedCardIds: string[] }
  | { kind: 'mark_pick'; playerId: string; targetId: string }
  | { kind: 'garbage_pick'; playerId: string; pendingPlayerIds: string[]; pickedCards: Card[] };

export interface DomainEvent {
  type: string;
  version: number;
  at: number;
  /** public: everyone. private: only `to`. */
  visibility: 'public' | 'private';
  to?: string;
  payload: Record<string, unknown>;
}

export interface HistoryEntry {
  at: number;
  version: number;
  type: string;
  actorId: string | null;
  payload: Record<string, unknown>;
}

export interface GameState {
  gameId: string;
  profileId: ProfileId;
  /** Active editions/expansions for this match (rules of an expansion only run when present here). */
  activeEditions: EditionId[];
  /** Turn order direction: 1 = clockwise (increasing seat), -1 = counter-clockwise (Reverse). */
  direction: 1 | -1;
  /** Monotonic per-room command version, used for optimistic sync (§4.1). */
  version: number;
  phase: Phase;
  players: PlayerState[];
  currentPlayerId: string;
  turnNumber: number;
  /** deck[0] is the top of the draw pile. Order never leaves the server. */
  deck: Card[];
  discard: Card[];
  /** Exploding Kittens that were drawn and removed from the match. */
  deadKittens: Card[];
  pending: PendingAction | null;
  reaction: ReactionWindow | null;
  awaiting: AwaitingInput | null;
  eliminatedOrder: string[];
  winnerId: string | null;
  turnEndsAt: number | null;
  inputEndsAt: number | null;
  history: HistoryEntry[];
}

export type Command =
  | { type: 'PLAY_CARDS'; playerId: string; cardIds: string[]; targetId?: string; namedType?: CardType }
  | { type: 'NOPE'; playerId: string; cardId: string }
  | { type: 'PASS'; playerId: string }
  | { type: 'DRAW'; playerId: string }
  | { type: 'PLACE_KITTEN'; playerId: string; index: number }
  | { type: 'GIVE_CARD'; playerId: string; cardId: string }
  | { type: 'PICK_CARD'; playerId: string; index: number }
  | { type: 'SHUFFLE_DECK'; playerId: string; done?: boolean }
  | { type: 'ALTER_FUTURE'; playerId: string; order: string[] }
  | { type: 'CHOOSE_DISCARD'; playerId: string; cardId: string }
  | { type: 'GARBAGE_GIVE'; playerId: string; cardId: string }
  | { type: 'PLAYER_LEFT'; playerId: string }
  /** Timer-driven transitions; the server schedules them, the engine stays pure. */
  | { type: 'TICK'; now: number };

export interface EngineOptions {
  nopeWindowMs: number;
  responseTimeoutMs: number;
  turnTimeoutMs: number;
  /** Manual Shuffle button timeout (default 10_000 ms; auto-shuffles on expiry). */
  shuffleTimeoutMs?: number;
}

export interface Rng {
  /** Uniform integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  shuffle<T>(items: T[]): T[];
}

export interface EngineCtx {
  rng: Rng;
  now: number;
  options: EngineOptions;
  newId: () => string;
}

export interface PlayerView {
  version: number;
  profileId: ProfileId;
  activeEditions: EditionId[];
  direction: 1 | -1;
  phase: Phase;
  youId: string;
  yourHand: Card[];
  players: Array<{
    id: string;
    nickname: string;
    avatar?: string | null;
    seat: number;
    alive: boolean;
    handCount: number;
    turnsRemaining: number;
    blind?: boolean;
    /** Cards publicly revealed on this player's hand via Mark. */
    markedCards?: Card[];
    connected: boolean;
  }>;
  currentPlayerId: string;
  deckCount: number;
  /** Publicly visible top card ONLY when face-up (e.g. a re-inserted Imploding Kitten on top). */
  topDeckCard: Card | null;
  discard: Card[];
  deadKittens: Card[];
  pending: {
    actorId: string;
    lastActorId: string;
    effectKind: Effect['kind'];
    cardTypes: CardType[];
    targetId: string | null;
    nopes: number;
  } | null;
  reaction: { endsAt: number; ms: number; nopes: number } | null;
  awaiting: {
    kind: AwaitingInput['kind'];
    playerId: string;
    isMine: boolean;
    /** Target player id for pair_pick (face-down card selection). */
    targetId?: string;
    /** Requester player id for favor_give / triple_give. */
    requesterId?: string;
    /** Named card type for triple_give. */
    namedType?: CardType;
    /** Only for the target of triple_give: matching card IDs on hand (safe even when blind). */
    tripleChoiceIds?: string[];
    /** Only for the chooser of a five-card combo: discard cards they may take. */
    discardChoiceIds?: string[];
    /** Only for the actor of Alter the Future: top 1..3 cards to reorder. */
    futureCards?: Card[];
  } | null;
  turnEndsAt: number | null;
  inputEndsAt: number | null;
  winnerId: string | null;
  eliminatedOrder: string[];
  history: HistoryEntry[];
}

export interface ApplyOk {
  ok: true;
  state: GameState;
  events: DomainEvent[];
}

export interface ApplyErr {
  ok: false;
  state: GameState;
  error: { code: string; message: string };
}

export type ApplyResult = ApplyOk | ApplyErr;
