import { getEffectHandler } from './behaviors.js';
import { cardDef, isCat, isComboEligible, isFeralCat } from './cards.js';
import { alivePlayers, nextAlive, playerById, removeCard } from './setup.js';
import type {
  ApplyResult,
  Card,
  Command,
  DomainEvent,
  Effect,
  EngineCtx,
  GameState,
  PlayerState,
} from './types.js';

/** A rule violation the caller can show to the player. */
export class RuleError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = 'RuleError';
    this.code = code;
  }
}

interface EmitOpts {
  now: number;
  /** When set the event is private and only this player receives it. */
  to?: string;
}

function emit(
  state: GameState,
  events: DomainEvent[],
  type: string,
  payload: Record<string, unknown>,
  opts: EmitOpts,
): void {
  const event: DomainEvent = {
    type,
    version: state.version,
    at: opts.now,
    visibility: opts.to ? 'private' : 'public',
    payload,
  };
  if (opts.to) event.to = opts.to;
  events.push(event);
  if (event.visibility === 'public') {
    state.history.push({
      at: event.at,
      version: event.version,
      type: event.type,
      actorId: (payload.actorId as string | undefined) ?? (payload.playerId as string | undefined) ?? null,
      payload,
    });
    if (state.history.length > 200) {
      state.history.splice(0, state.history.length - 200);
    }
  }
}

export function endGame(state: GameState, ctx: EngineCtx, events: DomainEvent[]): void {
  state.phase = 'GameOver';
  state.turnEndsAt = null;
  state.inputEndsAt = null;
  state.reaction = null;
  state.awaiting = null;
  state.pending = null;
  const alive = alivePlayers(state);
  state.winnerId = alive.length === 1 ? alive[0]!.id : null;
  emit(
    state,
    events,
    'game:over',
    { winnerId: state.winnerId, eliminatedOrder: state.eliminatedOrder },
    { now: ctx.now },
  );
}

/** Moves the turn to the next alive player. `isAttack` marks the receiver for Attack stacking. */
export function advanceTurn(
  state: GameState,
  ctx: EngineCtx,
  events: DomainEvent[],
  nextTurns = 1,
  isAttack = false,
): void {
  if (alivePlayers(state).length <= 1) {
    endGame(state, ctx, events);
    return;
  }
  const prev = playerById(state, state.currentPlayerId);
  if (prev) prev.underAttack = false;
  const next = nextAlive(state, state.currentPlayerId);
  if (!next) {
    endGame(state, ctx, events);
    return;
  }
  advanceTurnTo(state, next, ctx, events, nextTurns, isAttack);
}

/** Moves the turn directly to a specific alive target (used by normal advance & Targeted Attack). */
function advanceTurnTo(
  state: GameState,
  next: PlayerState,
  ctx: EngineCtx,
  events: DomainEvent[],
  nextTurns = 1,
  isAttack = false,
): void {
  const prev = playerById(state, state.currentPlayerId);
  if (prev && prev.id !== next.id) prev.underAttack = false;
  state.currentPlayerId = next.id;
  next.turnsRemaining = nextTurns;
  next.underAttack = isAttack;
  state.turnNumber += 1;
  state.phase = 'AwaitingAction';
  state.reaction = null;
  state.awaiting = null;
  state.inputEndsAt = null;
  state.pending = null;
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
  emit(
    state,
    events,
    'turn:started',
    { playerId: next.id, turnsRemaining: nextTurns, turnNumber: state.turnNumber },
    { now: ctx.now },
  );
}

/** Spends one of the player's turns; advances the seat when the counter hits 0. */
function consumeTurn(state: GameState, player: PlayerState, ctx: EngineCtx, events: DomainEvent[]): void {
  player.turnsRemaining -= 1;
  if (player.turnsRemaining <= 0) {
    advanceTurn(state, ctx, events);
    return;
  }
  state.phase = 'AwaitingAction';
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
  emit(
    state,
    events,
    'turn:continues',
    { playerId: player.id, turnsRemaining: player.turnsRemaining },
    { now: ctx.now },
  );
}

/** §8: hand goes to the discard pile, the drawn kitten (or 1 deck kitten on leave/AFK) leaves the match. */
export function eliminate(
  state: GameState,
  player: PlayerState,
  ctx: EngineCtx,
  events: DomainEvent[],
  reason: 'kitten' | 'imploding' | 'left' | 'afk',
  fatalBomb?: Card,
  removeDeckBomb = false,
): void {
  player.alive = false;
  player.turnsRemaining = 0;
  player.blind = false;
  const discarded = player.hand.slice();
  const heldBombInHand = discarded.some((c) => c.type === 'exploding_kitten');
  for (const card of discarded) {
    delete card.marked;
    state.discard.push(card);
  }
  player.hand.length = 0;
  // Place the fatal bomb face-up on top of the discard pile so everyone sees what killed the player.
  if (fatalBomb) {
    delete fatalBomb.marked;
    state.discard.push(fatalBomb);
  }
  state.eliminatedOrder.push(player.id);

  // Resolve any pending input owned by the leaving/eliminated player.
  let kittenAlreadyRemoved = reason === 'kitten' || reason === 'imploding' || heldBombInHand;
  if (state.awaiting && state.awaiting.playerId === player.id) {
    if (state.awaiting.kind === 'defuse_place' || state.awaiting.kind === 'imploding_place') {
      state.deadKittens.push(state.awaiting.kitten);
      kittenAlreadyRemoved = true;
    } else if (state.awaiting.kind === 'favor_give') {
      emit(state, events, 'effect:fizzled', { actorId: state.awaiting.requesterId, kind: 'favor' }, { now: ctx.now });
    } else if (state.awaiting.kind === 'pair_pick') {
      emit(state, events, 'effect:fizzled', { actorId: player.id, kind: 'pair' }, { now: ctx.now });
    } else if (state.awaiting.kind === 'mark_pick') {
      emit(state, events, 'effect:fizzled', { actorId: player.id, kind: 'mark' }, { now: ctx.now });
    } else if (state.awaiting.kind === 'garbage_pick') {
      if (state.awaiting.pickedCards.length > 0) {
        state.deck = ctx.rng.shuffle([...state.deck, ...state.awaiting.pickedCards]);
      }
      emit(state, events, 'effect:fizzled', { actorId: player.id, kind: 'garbage_collection' }, { now: ctx.now });
    } else if (state.awaiting.kind === 'triple_give') {
      emit(state, events, 'effect:fizzled', { actorId: state.awaiting.requesterId, kind: 'triple' }, { now: ctx.now });
    } else if (state.awaiting.kind === 'shuffle_deck') {
      state.deck = ctx.rng.shuffle(state.deck);
      emit(state, events, 'effect:shuffle', { actorId: player.id, deckCount: state.deck.length, auto: true }, { now: ctx.now });
    } else if (state.awaiting.kind === 'alter_future') {
      emit(state, events, 'effect:fizzled', { actorId: player.id, kind: 'alter_the_future' }, { now: ctx.now });
    } else if (state.awaiting.kind === 'five_choice') {
      emit(state, events, 'effect:fizzled', { actorId: player.id, kind: 'five' }, { now: ctx.now });
    }
    state.awaiting = null;
    state.inputEndsAt = null;
  } else if (
    (state.awaiting?.kind === 'pair_pick' || state.awaiting?.kind === 'mark_pick') &&
    state.awaiting.targetId === player.id
  ) {
    emit(
      state,
      events,
      'effect:fizzled',
      { actorId: state.awaiting.playerId, kind: state.awaiting.kind === 'mark_pick' ? 'mark' : 'pair' },
      { now: ctx.now },
    );
    state.awaiting = null;
    state.inputEndsAt = null;
  }

  // Remove 1 bomb from the deck (prefer Exploding Kitten, fallback Imploding Kitten) to keep bombs === alive - 1.
  if (((reason === 'left' || reason === 'afk') && !kittenAlreadyRemoved) || removeDeckBomb) {
    let bombIdx = state.deck.findIndex((c) => c.type === 'exploding_kitten');
    if (bombIdx === -1) bombIdx = state.deck.findIndex((c) => c.type === 'imploding_kitten');
    if (bombIdx !== -1) {
      const [removedBomb] = state.deck.splice(bombIdx, 1);
      if (removedBomb) state.deadKittens.push(removedBomb);
    }
  }

  emit(
    state,
    events,
    'player:eliminated',
    {
      playerId: player.id,
      reason,
      discardedCount: discarded.length,
      ...(fatalBomb ? { bombCardId: fatalBomb.id, bombCardType: fatalBomb.type } : {}),
    },
    { now: ctx.now },
  );
  if (alivePlayers(state).length <= 1) {
    endGame(state, ctx, events);
    return;
  }
  if (state.currentPlayerId === player.id) {
    advanceTurn(state, ctx, events);
    return;
  }
  if (state.phase === 'ReactionWindow' && state.reaction) {
    if (allAlivePassed(state)) finishReaction(state, ctx, events);
    return;
  }
  if (!state.awaiting) {
    state.phase = 'AwaitingAction';
    if (state.turnEndsAt === null) {
      state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    }
  }
}

/** Player who played the latest action or Nope — cannot Nope their own immediate play. */
function lastPendingActorId(state: GameState): string | null {
  if (!state.pending) return null;
  const nopedBy = state.pending.nopedBy;
  return nopedBy.length > 0 ? nopedBy[nopedBy.length - 1]! : state.pending.actorId;
}

/**
 * Every alive player who is allowed to react (everyone except lastPendingActorId) must pass,
 * or the timer expires, to close the ReactionWindow. Never inspects who holds a Nope card.
 */
function allAlivePassed(state: GameState): boolean {
  if (!state.reaction) return true;
  const skipId = lastPendingActorId(state);
  return alivePlayers(state)
    .filter((p) => p.id !== skipId)
    .every((p) => state.reaction!.passed.includes(p.id));
}

function openReaction(state: GameState, ctx: EngineCtx, events: DomainEvent[]): void {
  state.phase = 'ReactionWindow';
  state.turnEndsAt = null;
  state.reaction = {
    endsAt: ctx.now + ctx.options.nopeWindowMs,
    ms: ctx.options.nopeWindowMs,
    passed: [],
  };
  emit(
    state,
    events,
    'reaction:open',
    { endsAt: state.reaction.endsAt, ms: state.reaction.ms },
    { now: ctx.now },
  );
}

/** §7: even Nopes => the action resolves, odd => it is cancelled. Cards stay discarded. */
function finishReaction(state: GameState, ctx: EngineCtx, events: DomainEvent[]): void {
  const pending = state.pending;
  state.reaction = null;
  if (!pending) {
    state.phase = 'AwaitingAction';
    return;
  }
  if (pending.nopes % 2 === 1) {
    state.pending = null;
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    emit(
      state,
      events,
      'action:cancelled',
      { actorId: pending.actorId, nopes: pending.nopes, effectKind: pending.effect.kind },
      { now: ctx.now },
    );
    return;
  }
  resolvePending(state, ctx, events);
}

function resolvePending(state: GameState, ctx: EngineCtx, events: DomainEvent[]): void {
  const pending = state.pending;
  if (!pending) return;
  state.pending = null;
  state.reaction = null;
  state.phase = 'AwaitingAction';
  state.turnEndsAt = null;

  const actor = playerById(state, pending.actorId);
  if (!actor) return;

  const handler = getEffectHandler(pending.effect.kind);
  if (handler) {
    const outcome = handler(pending.effect as never, {
      state,
      actor,
      pending,
      ctx,
      events,
      emit: (type, payload, to) => emit(state, events, type, payload, to ? { now: ctx.now, to } : { now: ctx.now }),
      advanceTurn: (nextTurns, isAttack) => advanceTurn(state, ctx, events, nextTurns, isAttack),
      advanceTurnTo: (targetId, nextTurns, isAttack) => {
        const t = playerById(state, targetId);
        if (t && t.alive) advanceTurnTo(state, t, ctx, events, nextTurns, isAttack);
        else advanceTurn(state, ctx, events, nextTurns, isAttack);
      },
      consumeTurn: (player) => consumeTurn(state, player, ctx, events),
      drawFromBottom: (player) => drawForPlayer(state, player, ctx, events, true),
      afterTransfer: (from, to, card) => checkPostTransferBomb(state, from, to, card, ctx, events),
    });
    if (outcome === 'handled') return;
  }

  state.phase = 'AwaitingAction';
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
}

// ---------------------------------------------------------------------------
// Command entry point
// ---------------------------------------------------------------------------

export function applyCommand(prev: GameState, cmd: Command, ctx: EngineCtx): ApplyResult {
  const state: GameState = structuredClone(prev);
  state.version = prev.version + 1;
  const events: DomainEvent[] = [];
  try {
    dispatch(state, cmd, ctx, events);
  } catch (err) {
    if (err instanceof RuleError) {
      return { ok: false, state: prev, error: { code: err.code, message: err.message } };
    }
    throw err;
  }
  return { ok: true, state, events };
}

function resetTimeouts(state: GameState, playerId: string): void {
  const p = playerById(state, playerId);
  if (p) p.consecutiveTimeouts = 0;
}

function dispatch(state: GameState, cmd: Command, ctx: EngineCtx, events: DomainEvent[]): void {
  if ('playerId' in cmd && cmd.type !== 'PLAYER_LEFT') {
    resetTimeouts(state, cmd.playerId);
  }
  switch (cmd.type) {
    case 'PLAY_CARDS':
      handlePlayCards(state, cmd, ctx, events);
      return;
    case 'NOPE':
      handleNope(state, cmd, ctx, events);
      return;
    case 'PASS':
      handlePass(state, cmd, ctx, events);
      return;
    case 'DRAW':
      handleDraw(state, cmd, ctx, events);
      return;
    case 'PLACE_KITTEN':
      handlePlaceKitten(state, cmd, ctx, events);
      return;
    case 'GIVE_CARD':
      handleGiveCard(state, cmd, ctx, events);
      return;
    case 'PICK_CARD':
      handlePickCard(state, cmd, ctx, events);
      return;
    case 'SHUFFLE_DECK':
      handleShuffleDeck(state, cmd, ctx, events);
      return;
    case 'ALTER_FUTURE':
      handleAlterFuture(state, cmd, ctx, events);
      return;
    case 'CHOOSE_DISCARD':
      handleChooseDiscard(state, cmd, ctx, events);
      return;
    case 'GARBAGE_GIVE':
      handleGarbageGive(state, cmd, ctx, events);
      return;
    case 'PLAYER_LEFT':
      handlePlayerLeft(state, cmd, ctx, events);
      return;
    case 'TICK':
      handleTick(state, cmd, ctx, events);
      return;
    default:
      throw new RuleError('UNKNOWN_COMMAND');
  }
}

function requireCurrent(state: GameState, playerId: string): PlayerState {
  const player = playerById(state, playerId);
  if (!player) throw new RuleError('PLAYER_NOT_FOUND', 'Không tìm thấy người chơi.');
  if (!player.alive) throw new RuleError('PLAYER_ELIMINATED', 'Bạn đã bị loại.');
  if (state.currentPlayerId !== playerId) throw new RuleError('NOT_YOUR_TURN', 'Chưa đến lượt bạn.');
  return player;
}

function requireTarget(state: GameState, actor: PlayerState, targetId: string, requireCards = true): PlayerState {
  const target = playerById(state, targetId);
  if (!target) throw new RuleError('TARGET_NOT_FOUND', 'Không tìm thấy người được chọn.');
  if (target.id === actor.id) throw new RuleError('TARGET_IS_SELF', 'Phải chọn người khác.');
  if (!target.alive) throw new RuleError('TARGET_ELIMINATED', 'Người này đã bị loại.');
  if (requireCards && target.hand.length === 0) throw new RuleError('TARGET_HAS_NO_CARDS', 'Người này không còn lá bài.');
  return target;
}

type PlayCommand = Extract<Command, { type: 'PLAY_CARDS' }>;

/** Checks whether 2 or 3 cards form a valid matching Pair/Triple (supporting Feral Cat as wild Cat ONLY). */
function isMatchingCombo(cards: Card[]): boolean {
  if (!cards.every((c) => isComboEligible(c.type))) return false;
  const nonFeral = cards.filter((c) => !isFeralCat(c.type));
  // All Feral Cats (2 or 3) -> valid!
  if (nonFeral.length === 0) return true;
  // If any Feral Cat is mixed in, all non-Feral cards must be standard Cat cards (NOT Favor!) of the same type.
  if (nonFeral.length < cards.length) {
    if (!nonFeral.every((c) => isCat(c.type))) return false;
  }
  return new Set(nonFeral.map((c) => c.type)).size === 1;
}

/** §5/§6: decides whether the selection is a single card, a pair, a triple or a five-card combo. */
function buildEffect(cards: Card[], cmd: PlayCommand): Effect {
  const n = cards.length;
  if (n === 1) {
    const type = cards[0]!.type;
    if (!cardDef(type).playableAlone) {
      throw new RuleError('CARD_NOT_PLAYABLE_ALONE', 'Lá này không đánh lẻ được.');
    }
    switch (type) {
      case 'attack':
        return { kind: 'attack' };
      case 'skip':
        return { kind: 'skip' };
      case 'shuffle':
        return { kind: 'shuffle' };
      case 'see_the_future':
        return { kind: 'see_the_future' };
      case 'favor':
        if (!cmd.targetId) throw new RuleError('TARGET_REQUIRED', 'Nhờ Vả cần chọn người chơi.');
        return { kind: 'favor', targetId: cmd.targetId };
      case 'reverse':
        return { kind: 'reverse' };
      case 'draw_from_bottom':
        return { kind: 'draw_from_bottom' };
      case 'alter_the_future':
        return { kind: 'alter_the_future' };
      case 'targeted_attack':
        if (!cmd.targetId) throw new RuleError('TARGET_REQUIRED', 'Tấn Công Chỉ Định cần chọn người chơi.');
        return { kind: 'targeted_attack', targetId: cmd.targetId };
      case 'super_skip':
        return { kind: 'super_skip' };
      case 'see_the_future_5x':
        return { kind: 'see_the_future_5x' };
      case 'alter_the_future_5x':
        return { kind: 'alter_the_future_5x' };
      case 'swap_top_and_bottom':
        return { kind: 'swap_top_and_bottom' };
      case 'garbage_collection':
        return { kind: 'garbage_collection' };
      case 'catomic_bomb':
        return { kind: 'catomic_bomb' };
      case 'mark':
        if (!cmd.targetId) throw new RuleError('TARGET_REQUIRED', 'Đánh Dấu cần chọn người chơi.');
        return { kind: 'mark', targetId: cmd.targetId };
      case 'curse_of_the_cat_butt':
        if (!cmd.targetId) throw new RuleError('TARGET_REQUIRED', 'Lời Nguyền Mông Mèo cần chọn người chơi.');
        return { kind: 'curse_of_the_cat_butt', targetId: cmd.targetId };
      default:
        throw new RuleError('CARD_NOT_PLAYABLE_ALONE', 'Lá này không đánh lẻ được.');
    }
  }

  const distinct = new Set(cards.map((c) => c.type));
  if (distinct.has('exploding_kitten') || distinct.has('imploding_kitten')) {
    throw new RuleError('KITTEN_NOT_PLAYABLE', 'Lá Mèo Nổ không bao giờ đánh từ tay.');
  }
  if (n === 2 && isMatchingCombo(cards)) {
    if (!cmd.targetId) throw new RuleError('TARGET_REQUIRED', 'Đôi cần chọn người chơi.');
    return { kind: 'pair', targetId: cmd.targetId };
  }
  if (n === 3 && isMatchingCombo(cards)) {
    if (!cmd.targetId) throw new RuleError('TARGET_REQUIRED', 'Bộ 3 cần chọn người chơi.');
    if (!cmd.namedType) throw new RuleError('NAME_REQUIRED', 'Bộ 3 cần gọi tên một loại lá.');
    if (cmd.namedType === 'exploding_kitten' || cmd.namedType === 'imploding_kitten') {
      throw new RuleError('KITTEN_NOT_NAMEABLE', 'Không thể gọi tên Mèo Nổ.');
    }
    return { kind: 'triple', targetId: cmd.targetId, namedType: cmd.namedType };
  }
  if (n === 5 && distinct.size === 5) {
    if (!cards.every((c) => isComboEligible(c.type))) {
      throw new RuleError('INVALID_COMBO', 'Đánh Bộ 5 chỉ áp dụng cho 5 lá khác nhau gồm lá Mèo và Favor.');
    }
    return { kind: 'five' };
  }
  throw new RuleError('INVALID_COMBO', 'Tổ hợp lá không hợp lệ.');
}

function handlePlayCards(
  state: GameState,
  cmd: PlayCommand,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  if (state.phase !== 'AwaitingAction') {
    throw new RuleError('WRONG_PHASE', 'Bây giờ không phải lúc đánh bài.');
  }
  const actor = requireCurrent(state, cmd.playerId);
  if (cmd.cardIds.length === 0) throw new RuleError('NO_CARDS', 'Chưa chọn lá nào.');
  if (new Set(cmd.cardIds).size !== cmd.cardIds.length) {
    throw new RuleError('DUPLICATE_CARD', 'Chọn trùng lá.');
  }

  const cards: Card[] = [];
  for (const id of cmd.cardIds) {
    const card = actor.hand.find((c) => c.id === id);
    if (!card) throw new RuleError('CARD_NOT_IN_HAND', 'Bạn không có lá này.');
    cards.push(card);
  }

  // Curse of the Cat Butt: blind player plays 1 face-down card blindly.
  if (actor.blind) {
    if (cards.length !== 1) {
      throw new RuleError('BLIND_SINGLE_ONLY', 'Đang bị mù chỉ có thể đánh từng lá một.');
    }
    const card = cards[0]!;
    if (!cardDef(card.type).playableAlone) {
      removeCard(actor.hand, card.id);
      delete card.marked;
      if (card.type === 'exploding_kitten') {
        emit(state, events, 'blind:wasted', { actorId: actor.id, cardType: card.type }, { now: ctx.now });
        triggerExplodingKitten(state, actor, card, ctx, events, { fromDraw: false, removeDeckBomb: false });
        return;
      }
      state.discard.push(card);
      emit(state, events, 'blind:wasted', { actorId: actor.id, cardType: card.type }, { now: ctx.now });
      if (card.type === 'streaking_kitten') {
        checkUnprotectedHeldBomb(state, actor, ctx, events);
      }
      return;
    }
    const needsTargetCard =
      card.type === 'favor' ||
      card.type === 'targeted_attack' ||
      card.type === 'mark' ||
      card.type === 'curse_of_the_cat_butt';
    if (needsTargetCard && !cmd.targetId) {
      const requireCards = card.type === 'favor' || card.type === 'mark';
      const candidates = state.players.filter(
        (p) => p.id !== actor.id && p.alive && (!requireCards || p.hand.length > 0),
      );
      if (candidates.length === 0) {
        removeCard(actor.hand, card.id);
        delete card.marked;
        state.discard.push(card);
        emit(state, events, 'blind:wasted', { actorId: actor.id, cardType: card.type }, { now: ctx.now });
        return;
      }
      cmd = { ...cmd, targetId: candidates[ctx.rng.int(candidates.length)]!.id };
    }
  }

  const effect = buildEffect(cards, cmd);
  if ('targetId' in effect) {
    const requireCards = effect.kind !== 'targeted_attack' && effect.kind !== 'curse_of_the_cat_butt';
    requireTarget(state, actor, effect.targetId, requireCards);
  }

  // Committed: played cards go to the discard pile even if the action gets Noped (§7).
  for (const card of cards) {
    delete card.marked;
    removeCard(actor.hand, card.id);
  }
  state.discard.push(...cards);
  state.pending = {
    id: ctx.newId(),
    actorId: actor.id,
    cards,
    effect,
    nopes: 0,
    nopedBy: [],
  };

  emit(
    state,
    events,
    'cards:played',
    {
      actorId: actor.id,
      cardIds: cards.map((c) => c.id),
      cardTypes: cards.map((c) => c.type),
      effectKind: effect.kind,
      targetId: 'targetId' in effect ? effect.targetId : null,
    },
    { now: ctx.now },
  );

  // Always open ReactionWindow so nobody can infer whether anyone holds a Nope (M3 §4.3).
  openReaction(state, ctx, events);
}

/** §7: Nope can be played out of turn, by any alive player, and can hit another Nope. */
function handleNope(
  state: GameState,
  cmd: Extract<Command, { type: 'NOPE' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  if (state.phase !== 'ReactionWindow' || !state.reaction || !state.pending) {
    throw new RuleError('NO_REACTION_WINDOW', 'Không có hành động nào đang chờ để Nope.');
  }
  const player = playerById(state, cmd.playerId);
  if (!player) throw new RuleError('PLAYER_NOT_FOUND', 'Không tìm thấy người chơi.');
  if (!player.alive) throw new RuleError('PLAYER_ELIMINATED', 'Bạn đã bị loại.');
  if (player.id === lastPendingActorId(state)) {
    throw new RuleError('CANNOT_NOPE_SELF', 'Không thể tự Nope hành động của chính mình.');
  }
  const card = player.hand.find((c) => c.id === cmd.cardId && c.type === 'nope');
  if (!card) throw new RuleError('CARD_NOT_IN_HAND', 'Bạn không có lá Nope này.');

  removeCard(player.hand, card.id);
  delete card.marked;
  state.discard.push(card);
  state.pending.nopes += 1;
  state.pending.nopedBy.push(player.id);
  // Each Nope restarts the window and clears earlier passes.
  state.reaction.endsAt = ctx.now + ctx.options.nopeWindowMs;
  state.reaction.passed = [];

  emit(
    state,
    events,
    'nope:played',
    {
      actorId: player.id,
      cardId: card.id,
      totalNopes: state.pending.nopes,
      effectKind: state.pending.effect.kind,
    },
    { now: ctx.now },
  );
}

function handlePass(
  state: GameState,
  cmd: Extract<Command, { type: 'PASS' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  if (state.phase !== 'ReactionWindow' || !state.reaction) return;
  const player = playerById(state, cmd.playerId);
  if (!player || !player.alive) return;
  if (!state.reaction.passed.includes(player.id)) state.reaction.passed.push(player.id);
  // No event: who passed must not leak.
  if (allAlivePassed(state)) finishReaction(state, ctx, events);
}

function handleDraw(
  state: GameState,
  cmd: Extract<Command, { type: 'DRAW' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  if (state.phase !== 'AwaitingAction') {
    throw new RuleError('WRONG_PHASE', 'Bây giờ không phải lúc bốc bài.');
  }
  const actor = requireCurrent(state, cmd.playerId);
  drawForPlayer(state, actor, ctx, events);
}

function drawForPlayer(
  state: GameState,
  actor: PlayerState,
  ctx: EngineCtx,
  events: DomainEvent[],
  fromBottom = false,
): void {
  const card = fromBottom ? state.deck.pop() : state.deck.shift();
  if (!card) throw new RuleError('DECK_EMPTY', 'Chồng bài đã hết.');

  if (card.type === 'imploding_kitten') {
    if (card.faceUp) {
      // Face-up Imploding Kitten: explodes immediately, ignores Defuse and cannot be Noped.
      emit(state, events, 'imploding:exploded', { playerId: actor.id }, { now: ctx.now });
      eliminate(state, actor, ctx, events, 'imploding', card);
      return;
    }
    // Face-down Imploding Kitten: publicly revealed, re-inserted face-up without spending Defuse.
    state.phase = 'AwaitingInput';
    state.awaiting = { kind: 'imploding_place', playerId: actor.id, kitten: card };
    state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
    state.turnEndsAt = null;
    emit(state, events, 'imploding:drawn_facedown', { playerId: actor.id }, { now: ctx.now });
    emit(
      state,
      events,
      'imploding:prompt',
      { playerId: actor.id, deckSize: state.deck.length, card },
      { now: ctx.now, to: actor.id },
    );
    return;
  }

  if (card.type === 'exploding_kitten') {
    if (canHoldExplodingKitten(actor)) {
      actor.hand.push(card);
      actor.blind = false;
      emit(
        state,
        events,
        'card:drawn',
        { playerId: actor.id, handCount: actor.hand.length, card },
        { now: ctx.now, to: actor.id },
      );
      emit(
        state,
        events,
        'card:drawn_public',
        { playerId: actor.id, handCount: actor.hand.length },
        { now: ctx.now },
      );
      consumeTurn(state, actor, ctx, events);
      return;
    }
    triggerExplodingKitten(state, actor, card, ctx, events, { fromDraw: true, removeDeckBomb: false });
    return;
  }

  actor.hand.push(card);
  actor.blind = false;
  emit(
    state,
    events,
    'card:drawn',
    { playerId: actor.id, handCount: actor.hand.length, card },
    { now: ctx.now, to: actor.id },
  );
  emit(
    state,
    events,
    'card:drawn_public',
    { playerId: actor.id, handCount: actor.hand.length },
    { now: ctx.now },
  );
  consumeTurn(state, actor, ctx, events);
}

/** S1: Streaking Kitten protects at most ONE Exploding Kitten in hand (never a 2nd EK, never Imploding Kitten). */
function canHoldExplodingKitten(player: PlayerState): boolean {
  const hasStreaking = player.hand.some((c) => c.type === 'streaking_kitten');
  const heldKittens = player.hand.filter((c) => c.type === 'exploding_kitten').length;
  return hasStreaking && heldKittens === 0;
}

/** Triggers Defuse (auto-defuse even while blind per S2=B) or elimination for an unprotected Exploding Kitten. */
function triggerExplodingKitten(
  state: GameState,
  actor: PlayerState,
  card: Card,
  ctx: EngineCtx,
  events: DomainEvent[],
  opts: { fromDraw: boolean; removeDeckBomb: boolean },
): void {
  emit(state, events, 'kitten:drawn', { playerId: actor.id }, { now: ctx.now });
  const defuseIdx = actor.hand.findIndex((c) => c.type === 'defuse');
  if (defuseIdx === -1) {
    eliminate(state, actor, ctx, events, 'kitten', card, opts.removeDeckBomb);
    return;
  }
  const defuse = actor.hand[defuseIdx]!;
  actor.hand.splice(defuseIdx, 1);
  delete defuse.marked;
  state.discard.push(defuse);
  state.phase = 'AwaitingInput';
  state.awaiting = { kind: 'defuse_place', playerId: actor.id, kitten: card };
  state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
  state.turnEndsAt = null;
  emit(
    state,
    events,
    'defuse:prompt',
    { playerId: actor.id, deckSize: state.deck.length, card },
    { now: ctx.now, to: actor.id },
  );
  emit(state, events, 'defuse:played', { actorId: actor.id, cardId: defuse.id }, { now: ctx.now });
}

/** If a player lost their Streaking Kitten while holding an Exploding Kitten, trigger Defuse/explode immediately. */
function checkUnprotectedHeldBomb(
  state: GameState,
  player: PlayerState,
  ctx: EngineCtx,
  events: DomainEvent[],
): boolean {
  if (!player.alive) return false;
  if (player.hand.some((c) => c.type === 'streaking_kitten')) return false;
  const bombIdx = player.hand.findIndex((c) => c.type === 'exploding_kitten');
  if (bombIdx === -1) return false;
  const [bomb] = player.hand.splice(bombIdx, 1);
  if (!bomb) return false;
  triggerExplodingKitten(state, player, bomb, ctx, events, { fromDraw: false, removeDeckBomb: false });
  return true;
}

/** Checks both sides after a card transfers from `from` to `to` (Favor, Pair, Triple). */
function checkPostTransferBomb(
  state: GameState,
  from: PlayerState,
  to: PlayerState,
  card: Card,
  ctx: EngineCtx,
  events: DomainEvent[],
): boolean {
  if (card.type === 'exploding_kitten') {
    const hasStreaking = to.hand.some((c) => c.type === 'streaking_kitten');
    const heldKittens = to.hand.filter((c) => c.type === 'exploding_kitten').length;
    if (hasStreaking && heldKittens === 1) return false;
    removeCard(to.hand, card.id);
    triggerExplodingKitten(state, to, card, ctx, events, { fromDraw: false, removeDeckBomb: false });
    return true;
  }
  if (card.type === 'streaking_kitten') {
    return checkUnprotectedHeldBomb(state, from, ctx, events);
  }
  return false;
}

/** §5 / Imploding: secretly re-insert Exploding Kitten (face-down) or Imploding Kitten (face-up). */
function handlePlaceKitten(
  state: GameState,
  cmd: Extract<Command, { type: 'PLACE_KITTEN' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  const awaiting = state.awaiting;
  if (
    state.phase !== 'AwaitingInput' ||
    !awaiting ||
    (awaiting.kind !== 'defuse_place' && awaiting.kind !== 'imploding_place')
  ) {
    throw new RuleError('NO_PENDING_CHOICE', 'Không có Mèo Nổ nào đang chờ đặt lại.');
  }
  if (awaiting.playerId !== cmd.playerId) {
    throw new RuleError('NOT_YOUR_CHOICE', 'Không phải lượt chọn của bạn.');
  }
  const actor = playerById(state, cmd.playerId);
  if (!actor) throw new RuleError('PLAYER_NOT_FOUND', 'Không tìm thấy người chơi.');

  const size = state.deck.length;
  const raw = Number.isFinite(cmd.index) ? Math.trunc(cmd.index) : size;
  const index = Math.max(0, Math.min(size, raw));
  const kitten: Card = awaiting.kind === 'imploding_place' ? { ...awaiting.kitten, faceUp: true } : awaiting.kitten;
  const isImploding = awaiting.kind === 'imploding_place';
  state.deck.splice(index, 0, kitten);
  state.awaiting = null;
  state.inputEndsAt = null;

  emit(
    state,
    events,
    isImploding ? 'imploding:placed' : 'kitten:placed',
    { playerId: actor.id, ...(isImploding ? { onTop: index === 0 } : {}) },
    { now: ctx.now },
  );
  emit(
    state,
    events,
    'kitten:placed_you',
    { index, deckSize: state.deck.length, isImploding },
    { now: ctx.now, to: actor.id },
  );

  actor.blind = false;
  if (state.currentPlayerId === actor.id) {
    consumeTurn(state, actor, ctx, events);
  } else {
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
  }
}

/** §5/§6: Favor or Triple — the target hands over a card (Triple requires matching namedType). */
function handleGiveCard(
  state: GameState,
  cmd: Extract<Command, { type: 'GIVE_CARD' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  const awaiting = state.awaiting;
  if (
    state.phase !== 'AwaitingInput' ||
    !awaiting ||
    (awaiting.kind !== 'favor_give' && awaiting.kind !== 'triple_give')
  ) {
    throw new RuleError('NO_PENDING_CHOICE', 'Không có yêu cầu đưa bài nào đang chờ.');
  }
  if (awaiting.playerId !== cmd.playerId) {
    throw new RuleError('NOT_YOUR_CHOICE', 'Không phải lượt chọn của bạn.');
  }
  const giver = playerById(state, cmd.playerId);
  if (!giver) throw new RuleError('PLAYER_NOT_FOUND', 'Không tìm thấy người chơi.');
  const card = giver.hand.find((c) => c.id === cmd.cardId);
  if (!card) throw new RuleError('CARD_NOT_IN_HAND', 'Bạn không có lá này.');
  if (awaiting.kind === 'triple_give' && card.type !== awaiting.namedType) {
    throw new RuleError('WRONG_CARD_TYPE', 'Bạn phải đưa đúng loại lá đã bị gọi tên.');
  }

  const requesterId = awaiting.requesterId;
  const kind = awaiting.kind;
  const namedType = awaiting.kind === 'triple_give' ? awaiting.namedType : null;
  removeCard(giver.hand, card.id);
  delete card.marked;
  const requester = playerById(state, requesterId);
  if (requester) {
    requester.hand.push(card);
    // BLIND Favor: viewer sees the received card (via card:received), then shuffles it into their blind hand.
    if (kind === 'favor_give' && requester.blind) {
      requester.hand = ctx.rng.shuffle(requester.hand);
    }
  } else {
    state.discard.push(card);
  }
  // BLIND Three of a Kind: after handing over the requested card, shuffle the blind hand again.
  if (kind === 'triple_give' && giver.blind) {
    giver.hand = ctx.rng.shuffle(giver.hand);
  }

  state.awaiting = null;
  state.inputEndsAt = null;
  state.phase = 'AwaitingAction';
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;

  if (kind === 'triple_give') {
    emit(
      state,
      events,
      'effect:triple',
      { actorId: requesterId, targetId: giver.id, namedType },
      { now: ctx.now },
    );
  } else {
    emit(
      state,
      events,
      'favor:given',
      { fromId: giver.id, toId: requesterId },
      { now: ctx.now },
    );
  }
  emit(state, events, 'card:lost', { toId: requesterId, card }, { now: ctx.now, to: giver.id });
  emit(state, events, 'card:received', { fromId: giver.id, card }, { now: ctx.now, to: requesterId });
  if (requester) {
    checkPostTransferBomb(state, giver, requester, card, ctx, events);
  }
}

/** §6 / Streaking: Pair steals a face-down slot; Mark reveals a face-down slot publicly. */
function handlePickCard(
  state: GameState,
  cmd: Extract<Command, { type: 'PICK_CARD' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  const awaiting = state.awaiting;
  if (
    state.phase !== 'AwaitingInput' ||
    !awaiting ||
    (awaiting.kind !== 'pair_pick' && awaiting.kind !== 'mark_pick')
  ) {
    throw new RuleError('NO_PENDING_CHOICE', 'Không có lượt chọn bài úp nào đang chờ.');
  }
  if (awaiting.playerId !== cmd.playerId) {
    throw new RuleError('NOT_YOUR_CHOICE', 'Không phải lượt chọn của bạn.');
  }
  const actor = playerById(state, cmd.playerId);
  const target = playerById(state, awaiting.targetId);
  const isMark = awaiting.kind === 'mark_pick';
  if (!actor || !target || !target.alive || target.hand.length === 0) {
    state.awaiting = null;
    state.inputEndsAt = null;
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    emit(state, events, 'effect:fizzled', { actorId: cmd.playerId, kind: isMark ? 'mark' : 'pair' }, { now: ctx.now });
    return;
  }

  const raw = Number.isFinite(cmd.index) ? Math.trunc(cmd.index) : ctx.rng.int(target.hand.length);
  const idx = Math.max(0, Math.min(target.hand.length - 1, raw));

  state.awaiting = null;
  state.inputEndsAt = null;
  state.phase = 'AwaitingAction';
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;

  if (isMark) {
    const markedCard = target.hand[idx]!;
    markedCard.marked = true;
    emit(
      state,
      events,
      'effect:mark',
      { actorId: actor.id, targetId: target.id, card: { id: markedCard.id, type: markedCard.type } },
      { now: ctx.now },
    );
    return;
  }

  const [stolen] = target.hand.splice(idx, 1);
  if (!stolen) return;
  delete stolen.marked;
  actor.hand.push(stolen);

  emit(state, events, 'effect:pair', { actorId: actor.id, targetId: target.id }, { now: ctx.now });
  emit(state, events, 'card:received', { fromId: target.id, card: stolen }, { now: ctx.now, to: actor.id });
  emit(state, events, 'card:lost', { toId: actor.id, card: stolen }, { now: ctx.now, to: target.id });
  checkPostTransferBomb(state, target, actor, stolen, ctx, events);
}

/** §5: Shuffle — player may click Shuffle multiple times within 10s, or finish early with done=true. */
function handleShuffleDeck(
  state: GameState,
  cmd: Extract<Command, { type: 'SHUFFLE_DECK' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  if (state.phase !== 'AwaitingInput' || !state.awaiting || state.awaiting.kind !== 'shuffle_deck') {
    throw new RuleError('NO_PENDING_CHOICE', 'Không có lượt xào bài nào đang chờ.');
  }
  if (state.awaiting.playerId !== cmd.playerId) {
    throw new RuleError('NOT_YOUR_CHOICE', 'Không phải lượt xào bài của bạn.');
  }

  const count = state.awaiting.shuffledCount ?? 0;
  if (cmd.done) {
    if (count === 0) {
      state.deck = ctx.rng.shuffle(state.deck);
      emit(
        state,
        events,
        'effect:shuffle',
        { actorId: cmd.playerId, deckCount: state.deck.length, auto: false },
        { now: ctx.now },
      );
    }
    state.awaiting = null;
    state.inputEndsAt = null;
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    return;
  }

  state.deck = ctx.rng.shuffle(state.deck);
  state.awaiting = { ...state.awaiting, shuffledCount: count + 1 };
  emit(
    state,
    events,
    'effect:shuffle',
    { actorId: cmd.playerId, deckCount: state.deck.length, auto: false },
    { now: ctx.now },
  );
}

/** Imploding: Alter the Future — reorder the top 1..3 cards of the draw pile. */
function handleAlterFuture(
  state: GameState,
  cmd: Extract<Command, { type: 'ALTER_FUTURE' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  const awaiting = state.awaiting;
  if (state.phase !== 'AwaitingInput' || !awaiting || awaiting.kind !== 'alter_future') {
    throw new RuleError('NO_PENDING_CHOICE', 'Không có lượt Thay Đổi Tương Lai nào đang chờ.');
  }
  if (awaiting.playerId !== cmd.playerId) {
    throw new RuleError('NOT_YOUR_CHOICE', 'Không phải lượt chọn của bạn.');
  }
  const top = state.deck.slice(0, awaiting.count);
  if (cmd.order.length !== top.length || new Set(cmd.order).size !== top.length) {
    throw new RuleError('INVALID_ORDER', 'Thứ tự sắp xếp không hợp lệ.');
  }
  const byId = new Map(top.map((c) => [c.id, c]));
  const reordered: Card[] = [];
  for (const id of cmd.order) {
    const c = byId.get(id);
    if (!c) throw new RuleError('INVALID_ORDER', 'Thứ tự sắp xếp không hợp lệ.');
    reordered.push(c);
  }
  state.deck.splice(0, awaiting.count, ...reordered);
  state.awaiting = null;
  state.inputEndsAt = null;
  state.phase = 'AwaitingAction';
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
  emit(state, events, 'effect:alter_future', { actorId: cmd.playerId, count: awaiting.count }, { now: ctx.now });
}

/** §6: five different cards — look through the discard pile and take one. */
function handleChooseDiscard(
  state: GameState,
  cmd: Extract<Command, { type: 'CHOOSE_DISCARD' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  if (state.phase !== 'AwaitingInput' || !state.awaiting || state.awaiting.kind !== 'five_choice') {
    throw new RuleError('NO_PENDING_CHOICE', 'Không có lượt chọn chồng bỏ nào.');
  }
  if (state.awaiting.playerId !== cmd.playerId) {
    throw new RuleError('NOT_YOUR_CHOICE', 'Không phải lượt chọn của bạn.');
  }
  const actor = playerById(state, cmd.playerId);
  if (!actor) throw new RuleError('PLAYER_NOT_FOUND', 'Không tìm thấy người chơi.');
  if (state.awaiting.playedCardIds.includes(cmd.cardId)) {
    throw new RuleError('CARD_JUST_PLAYED', 'Không thể lấy lại lá vừa dùng cho bộ 5.');
  }
  const idx = state.discard.findIndex((c) => c.id === cmd.cardId);
  if (idx === -1) throw new RuleError('CARD_NOT_IN_DISCARD', 'Lá này không có trong chồng bỏ.');

  const [card] = state.discard.splice(idx, 1);
  if (!card) throw new RuleError('CARD_NOT_IN_DISCARD', 'Lá này không có trong chồng bỏ.');

  state.awaiting = null;
  state.inputEndsAt = null;

  // Taking a bomb from the discard pile: Exploding Kitten can be held if Streaking Kitten is in hand; otherwise explodes immediately.
  if (card.type === 'exploding_kitten' || card.type === 'imploding_kitten') {
    if (card.type === 'exploding_kitten' && canHoldExplodingKitten(actor)) {
      actor.hand.push(card);
      state.phase = 'AwaitingAction';
      state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
      emit(
        state,
        events,
        'discard:taken',
        { playerId: actor.id, cardId: card.id, cardType: card.type },
        { now: ctx.now },
      );
      return;
    }
    emit(
      state,
      events,
      'discard:taken',
      { playerId: actor.id, cardId: card.id, cardType: card.type },
      { now: ctx.now },
    );
    eliminate(
      state,
      actor,
      ctx,
      events,
      card.type === 'imploding_kitten' ? 'imploding' : 'kitten',
      card,
      true,
    );
    return;
  }

  actor.hand.push(card);
  state.phase = 'AwaitingAction';
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;

  emit(
    state,
    events,
    'discard:taken',
    { playerId: actor.id, cardId: card.id, cardType: card.type },
    { now: ctx.now },
  );
}

/** Streaking Kittens: Garbage Collection — each alive player secretly puts 1 card back into the draw pile, then shuffle. */
function handleGarbageGive(
  state: GameState,
  cmd: Extract<Command, { type: 'GARBAGE_GIVE' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  const awaiting = state.awaiting;
  if (state.phase !== 'AwaitingInput' || !awaiting || awaiting.kind !== 'garbage_pick') {
    throw new RuleError('NO_PENDING_CHOICE', 'Không có lượt Dọn Rác nào đang chờ.');
  }
  if (awaiting.playerId !== cmd.playerId) {
    throw new RuleError('NOT_YOUR_CHOICE', 'Không phải lượt chọn của bạn.');
  }
  const actor = playerById(state, cmd.playerId);
  if (!actor) throw new RuleError('PLAYER_NOT_FOUND', 'Không tìm thấy người chơi.');
  const card = actor.hand.find((c) => c.id === cmd.cardId);
  if (!card) throw new RuleError('CARD_NOT_IN_HAND', 'Bạn không có lá này.');

  removeCard(actor.hand, card.id);
  delete card.marked;
  const pickedCards = [...awaiting.pickedCards, card];
  emit(state, events, 'garbage:gave', { playerId: actor.id }, { now: ctx.now });
  emit(state, events, 'garbage:gave_you', { card }, { now: ctx.now, to: actor.id });

  const remaining = awaiting.pendingPlayerIds.slice();
  let nextPlayerId: string | undefined;
  while (remaining.length > 0) {
    const candidateId = remaining.shift()!;
    const p = playerById(state, candidateId);
    if (p && p.alive && p.hand.length > 0) {
      nextPlayerId = p.id;
      break;
    }
  }

  if (nextPlayerId) {
    state.awaiting = {
      kind: 'garbage_pick',
      playerId: nextPlayerId,
      pendingPlayerIds: remaining,
      pickedCards,
    };
    state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
    return;
  }

  state.deck = ctx.rng.shuffle([...state.deck, ...pickedCards]);
  state.awaiting = null;
  state.inputEndsAt = null;
  state.phase = 'AwaitingAction';
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
  emit(state, events, 'effect:garbage_done', { count: pickedCards.length, deckCount: state.deck.length }, { now: ctx.now });

  for (const p of state.players) {
    if (checkUnprotectedHeldBomb(state, p, ctx, events)) return;
  }
}

function handlePlayerLeft(
  state: GameState,
  cmd: Extract<Command, { type: 'PLAYER_LEFT' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  if (state.phase === 'GameOver') return;
  const player = playerById(state, cmd.playerId);
  if (!player || !player.alive) return;
  player.connected = false;
  eliminate(state, player, ctx, events, 'left');
}

/** §9: server schedules one timer for the nearest deadline; the engine decides what fires. */
function handleTick(
  state: GameState,
  cmd: Extract<Command, { type: 'TICK' }>,
  ctx: EngineCtx,
  events: DomainEvent[],
): void {
  if (state.phase === 'ReactionWindow' && state.reaction) {
    if (cmd.now >= state.reaction.endsAt) finishReaction(state, ctx, events);
    return;
  }
  if (state.phase === 'AwaitingInput' && state.awaiting && state.inputEndsAt !== null) {
    if (cmd.now >= state.inputEndsAt) autoAnswer(state, ctx, events);
    return;
  }
  if (state.phase === 'AwaitingAction' && state.turnEndsAt !== null && cmd.now >= state.turnEndsAt) {
    const player = playerById(state, state.currentPlayerId);
    if (player && player.alive) {
      const count = (player.consecutiveTimeouts ?? 0) + 1;
      player.consecutiveTimeouts = count;
      if (count >= 3) {
        emit(
          state,
          events,
          'turn:timeout',
          { playerId: player.id, count, limit: 3, eliminated: true },
          { now: ctx.now },
        );
        eliminate(state, player, ctx, events, 'afk');
        return;
      }
      emit(
        state,
        events,
        'turn:timeout',
        { playerId: player.id, count, limit: 3, eliminated: false },
        { now: ctx.now },
      );
      drawForPlayer(state, player, ctx, events);
    }
  }
}

/** Every timeout resolves to a random legal choice, so a silent player never blocks the table. */
function autoAnswer(state: GameState, ctx: EngineCtx, events: DomainEvent[]): void {
  const awaiting = state.awaiting;
  if (!awaiting) return;

  if (awaiting.kind === 'defuse_place' || awaiting.kind === 'imploding_place') {
    const index = ctx.rng.int(state.deck.length + 1);
    const player = playerById(state, awaiting.playerId);
    if (!player) return;
    const isImploding = awaiting.kind === 'imploding_place';
    const kitten: Card = isImploding ? { ...awaiting.kitten, faceUp: true } : awaiting.kitten;
    state.deck.splice(index, 0, kitten);
    state.awaiting = null;
    state.inputEndsAt = null;
    emit(
      state,
      events,
      isImploding ? 'imploding:placed' : 'kitten:placed',
      { playerId: player.id, ...(isImploding ? { onTop: index === 0 } : {}) },
      { now: ctx.now },
    );
    emit(
      state,
      events,
      'kitten:placed_you',
      { index, deckSize: state.deck.length, isImploding },
      { now: ctx.now, to: player.id },
    );
    player.blind = false;
    if (state.currentPlayerId === player.id) {
      consumeTurn(state, player, ctx, events);
    } else {
      state.phase = 'AwaitingAction';
      state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    }
    return;
  }

  if (awaiting.kind === 'alter_future') {
    state.awaiting = null;
    state.inputEndsAt = null;
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    emit(state, events, 'effect:alter_future', { actorId: awaiting.playerId, count: awaiting.count }, { now: ctx.now });
    return;
  }

  if (awaiting.kind === 'favor_give') {
    const giver = playerById(state, awaiting.playerId);
    if (giver && giver.hand.length > 0) {
      const card = giver.hand[ctx.rng.int(giver.hand.length)]!;
      handleGiveCard(
        state,
        { type: 'GIVE_CARD', playerId: giver.id, cardId: card.id },
        ctx,
        events,
      );
      return;
    }
    state.awaiting = null;
    state.inputEndsAt = null;
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    return;
  }

  if (awaiting.kind === 'pair_pick' || awaiting.kind === 'mark_pick') {
    const target = playerById(state, awaiting.targetId);
    const idx = target && target.hand.length > 0 ? ctx.rng.int(target.hand.length) : 0;
    handlePickCard(
      state,
      { type: 'PICK_CARD', playerId: awaiting.playerId, index: idx },
      ctx,
      events,
    );
    return;
  }

  if (awaiting.kind === 'garbage_pick') {
    const actor = playerById(state, awaiting.playerId);
    if (actor && actor.hand.length > 0) {
      const card = actor.hand[ctx.rng.int(actor.hand.length)]!;
      handleGarbageGive(
        state,
        { type: 'GARBAGE_GIVE', playerId: actor.id, cardId: card.id },
        ctx,
        events,
      );
      return;
    }
    state.deck = ctx.rng.shuffle([...state.deck, ...awaiting.pickedCards]);
    state.awaiting = null;
    state.inputEndsAt = null;
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    return;
  }

  if (awaiting.kind === 'triple_give') {
    const giver = playerById(state, awaiting.playerId);
    if (giver && giver.hand.length > 0) {
      const match = giver.hand.find((c) => c.type === awaiting.namedType);
      if (match) {
        handleGiveCard(
          state,
          { type: 'GIVE_CARD', playerId: giver.id, cardId: match.id },
          ctx,
          events,
        );
        return;
      }
    }
    state.awaiting = null;
    state.inputEndsAt = null;
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    return;
  }

  if (awaiting.kind === 'shuffle_deck') {
    const alreadyShuffled = (awaiting.shuffledCount ?? 0) > 0;
    if (!alreadyShuffled) {
      state.deck = ctx.rng.shuffle(state.deck);
      emit(
        state,
        events,
        'effect:shuffle',
        { actorId: awaiting.playerId, deckCount: state.deck.length, auto: true },
        { now: ctx.now },
      );
    }
    state.awaiting = null;
    state.inputEndsAt = null;
    state.phase = 'AwaitingAction';
    state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
    return;
  }

  const playedSet = new Set(awaiting.playedCardIds);
  const allEligible = state.discard.filter((c) => !playedSet.has(c.id));
  const safeEligible = allEligible.filter((c) => c.type !== 'exploding_kitten' && c.type !== 'imploding_kitten');
  const eligible = safeEligible.length > 0 ? safeEligible : allEligible;
  if (eligible.length > 0) {
    const card = eligible[ctx.rng.int(eligible.length)]!;
    handleChooseDiscard(
      state,
      { type: 'CHOOSE_DISCARD', playerId: awaiting.playerId, cardId: card.id },
      ctx,
      events,
    );
    return;
  }
  state.awaiting = null;
  state.inputEndsAt = null;
  state.phase = 'AwaitingAction';
  state.turnEndsAt = ctx.now + ctx.options.turnTimeoutMs;
}

/** Deadline the server should sleep until, or null when nothing is pending. */
export function nextDeadline(state: GameState): number | null {
  if (state.phase === 'ReactionWindow') return state.reaction?.endsAt ?? null;
  if (state.phase === 'AwaitingInput') return state.inputEndsAt;
  if (state.phase === 'AwaitingAction') return state.turnEndsAt;
  return null;
}

export function setConnected(prev: GameState, playerId: string, connected: boolean): GameState {
  const state: GameState = structuredClone(prev);
  const player = playerById(state, playerId);
  if (player) player.connected = connected;
  return state;
}

