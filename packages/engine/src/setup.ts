import { cardDef } from './cards.js';
import { getProfile } from './profiles.js';
import type {
  Card,
  CardType,
  DomainEvent,
  EditionId,
  EngineCtx,
  GameState,
  PlayerState,
  ProfileId,
} from './types.js';

export interface SetupInput {
  gameId: string;
  profileId: ProfileId;
  /** Active editions/expansions (defaults to ['original']). */
  editions?: EditionId[];
  /** Seat order defines turn order (clockwise, increasing seat). */
  players: Array<{ id: string; nickname: string; avatar?: string | null; seat: number }>;
  /** Optional host-selected first player (§3.7); defaults to uniform random. */
  firstPlayerId?: string;
}

export interface SetupResult {
  state: GameState;
  events: DomainEvent[];
  /** Private card lists per player, delivered only to that player. */
  privateHands: Record<string, Card[]>;
}

const NON_KITTEN_TYPES: readonly CardType[] = [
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
];

const IMPLODING_NON_BOMB_TYPES: readonly CardType[] = [
  'reverse',
  'draw_from_bottom',
  'alter_the_future',
  'feral_cat',
  'targeted_attack',
];

const STREAKING_NON_BOMB_TYPES: readonly CardType[] = [
  'streaking_kitten',
  'super_skip',
  'see_the_future_5x',
  'alter_the_future_5x',
  'swap_top_and_bottom',
  'garbage_collection',
  'catomic_bomb',
  'mark',
  'curse_of_the_cat_butt',
];

function makeDeck(ctx: EngineCtx, profileId: ProfileId, hasImploding: boolean, hasStreaking: boolean): Card[] {
  const profile = getProfile(profileId);
  const cards: Card[] = [];
  for (let d = 0; d < profile.decks; d += 1) {
    for (const type of NON_KITTEN_TYPES) {
      const count = cardDef(type).count;
      for (let i = 0; i < count; i += 1) cards.push({ id: ctx.newId(), type });
    }
  }
  if (hasImploding) {
    for (const type of IMPLODING_NON_BOMB_TYPES) {
      const count = cardDef(type).count;
      for (let i = 0; i < count; i += 1) cards.push({ id: ctx.newId(), type });
    }
    cards.push({ id: ctx.newId(), type: 'imploding_kitten', faceUp: false });
  }
  if (hasStreaking) {
    for (const type of STREAKING_NON_BOMB_TYPES) {
      const count = cardDef(type).count;
      for (let i = 0; i < count; i += 1) cards.push({ id: ctx.newId(), type });
    }
  }
  const kittenCount = profile.decks * 4 + profile.extraKittens + (hasStreaking ? 1 : 0);
  for (let i = 0; i < kittenCount; i += 1) cards.push({ id: ctx.newId(), type: 'exploding_kitten' });
  return ctx.rng.shuffle(cards);
}

/**
 * Setup:
 * 1. Pull all EK, Imploding Kitten, and Defuse out. 2. Shuffle the rest. 3. Deal 7 + 1 Defuse each.
 * 4. Bombs back = n - 1 (with Imploding: 1 Imploding Kitten + (n - 2) EKs).
 * 5. Spare Defuses back (capped per profile). 6. Shuffle. 7. First player.
 */
export function setupGame(input: SetupInput, ctx: EngineCtx): SetupResult {
  const profile = getProfile(input.profileId);
  const editions: EditionId[] = input.editions?.length ? Array.from(new Set(input.editions)) : ['original'];
  const hasImploding = editions.includes('imploding');
  const hasStreaking = editions.includes('streaking');
  const n = input.players.length;
  const minP = hasImploding ? (profile.decks === 1 ? 2 : 7) : profile.minPlayers;
  const maxP = hasImploding ? (profile.decks === 1 ? 6 : 10) : profile.maxPlayers;
  if (n < minP || n > maxP) {
    throw new Error(`Profile ${profile.id} (editions=${editions.join(',')}) supports ${minP}-${maxP} players, got ${n}`);
  }

  const full = makeDeck(ctx, input.profileId, hasImploding, hasStreaking);
  const kittens: Card[] = [];
  const imploding: Card[] = [];
  const defuses: Card[] = [];
  const others: Card[] = [];
  for (const card of full) {
    if (card.type === 'exploding_kitten') kittens.push(card);
    else if (card.type === 'imploding_kitten') imploding.push(card);
    else if (card.type === 'defuse') defuses.push(card);
    else others.push(card);
  }
  const shuffledOthers = ctx.rng.shuffle(others);

  const players: PlayerState[] = input.players.map((p) => ({
    id: p.id,
    nickname: p.nickname,
    avatar: p.avatar ?? null,
    seat: p.seat,
    hand: [],
    alive: true,
    turnsRemaining: 1,
    underAttack: false,
    consecutiveTimeouts: 0,
    connected: true,
  }));

  for (const player of players) {
    for (let i = 0; i < profile.initialHandSize; i += 1) {
      const card = shuffledOthers.pop();
      if (!card) throw new Error('Deck ran out during dealing');
      player.hand.push(card);
    }
    const defuse = defuses.pop();
    if (!defuse) throw new Error('Not enough Defuse cards');
    player.hand.push(defuse);
  }

  // Step 4: total bombs = n - 1 (or n when Streaking Kittens adds +1 EK).
  const totalBombs = hasStreaking ? n : n - 1;
  const implodingBack = hasImploding ? Math.min(1, imploding.length) : 0;
  const kittensBack = Math.max(0, totalBombs - implodingBack);
  const deadKittens = kittens.slice(kittensBack);

  // Step 5: shuffle up to spareDefuseCap spare Defuses back into the draw pile (set the rest aside).
  let spareDefuses = defuses.length;
  if (profile.spareDefuseCap !== null) {
    spareDefuses = Math.min(spareDefuses, profile.spareDefuseCap);
  }

  const deck: Card[] = ctx.rng.shuffle([
    ...shuffledOthers,
    ...imploding.slice(0, implodingBack),
    ...kittens.slice(0, kittensBack),
    ...defuses.slice(0, spareDefuses),
  ]);

  const requestedFirst = input.firstPlayerId
    ? players.find((p) => p.id === input.firstPlayerId)
    : undefined;
  const first = requestedFirst ?? players[ctx.rng.int(n)]!;

  const state: GameState = {
    gameId: input.gameId,
    profileId: input.profileId,
    activeEditions: editions,
    direction: 1,
    version: 0,
    phase: 'AwaitingAction',
    players,
    currentPlayerId: first.id,
    turnNumber: 1,
    deck,
    discard: [],
    deadKittens,
    pending: null,
    reaction: null,
    awaiting: null,
    eliminatedOrder: [],
    winnerId: null,
    turnEndsAt: ctx.now + ctx.options.turnTimeoutMs,
    inputEndsAt: null,
    history: [],
  };

  const events: DomainEvent[] = [
    {
      type: 'game:started',
      version: 0,
      at: ctx.now,
      visibility: 'public',
      payload: { profileId: input.profileId, playerCount: n, firstPlayerId: first.id },
    },
  ];

  const privateHands: Record<string, Card[]> = {};
  for (const player of players) privateHands[player.id] = player.hand.slice();

  return { state, events, privateHands };
}

export function alivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => p.alive);
}

export function playerById(state: GameState, id: string): PlayerState | undefined {
  return state.players.find((p) => p.id === id);
}

export function removeCard(hand: Card[], cardId: string): Card | undefined {
  const idx = hand.findIndex((c) => c.id === cardId);
  if (idx === -1) return undefined;
  const [card] = hand.splice(idx, 1);
  return card;
}

/** Next alive player after `fromId`, walking seats according to `state.direction` (1 = CW, -1 = CCW). */
export function nextAlive(state: GameState, fromId: string): PlayerState | undefined {
  const ordered = state.players.slice().sort((a, b) => a.seat - b.seat);
  const idx = ordered.findIndex((p) => p.id === fromId);
  if (idx === -1) return undefined;
  const dir = state.direction ?? 1;
  for (let step = 1; step <= ordered.length; step += 1) {
    const candidate = ordered[(idx + step * dir + ordered.length * step) % ordered.length]!;
    if (candidate.alive) return candidate;
  }
  return undefined;
}
