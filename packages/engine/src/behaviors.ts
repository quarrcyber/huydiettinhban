import type { Card, DomainEvent, Effect, EngineCtx, GameState, PendingAction, PlayerState } from './types.js';
import { playerById } from './setup.js';

export interface EffectEmit {
  (type: string, payload: Record<string, unknown>, to?: string): void;
}

export interface EffectContext {
  state: GameState;
  actor: PlayerState;
  pending: PendingAction;
  ctx: EngineCtx;
  events: DomainEvent[];
  emit: EffectEmit;
  advanceTurn: (nextTurns?: number, isAttack?: boolean) => void;
  advanceTurnTo: (targetId: string, nextTurns: number, isAttack: boolean) => void;
  consumeTurn: (player: PlayerState) => void;
  drawFromBottom: (player: PlayerState) => void;
  /** Checks Streaking Kitten / Exploding Kitten consequences after a card moves between players. Returns true if phase/turn was handled. */
  afterTransfer: (from: PlayerState, to: PlayerState, card: Card) => boolean;
}

/**
 * Modular effect handler interface (M3 §3.2).
 * Return `'handled'` when the handler already transitioned phase/turn (e.g. AwaitingInput or advanceTurn),
 * or `'continue'` to return to `AwaitingAction` for the current player.
 */
export type EffectHandler<K extends Effect['kind'] = Effect['kind']> = (
  effect: Extract<Effect, { kind: K }>,
  ec: EffectContext,
) => 'handled' | 'continue';

const REGISTRY = new Map<Effect['kind'], EffectHandler<never>>();

export function registerEffectHandler<K extends Effect['kind']>(kind: K, handler: EffectHandler<K>): void {
  REGISTRY.set(kind, handler as unknown as EffectHandler<never>);
}

export function getEffectHandler<K extends Effect['kind']>(kind: K): EffectHandler<K> | undefined {
  return REGISTRY.get(kind) as EffectHandler<K> | undefined;
}

// ---------------------------------------------------------------------------
// Built-in Original Edition behaviors (extensible for future expansions)
// ---------------------------------------------------------------------------

registerEffectHandler('attack', (_effect, { actor, emit, advanceTurn }) => {
  const nextTurns = actor.underAttack ? actor.turnsRemaining + 2 : 2;
  actor.turnsRemaining = 0;
  actor.underAttack = false;
  emit('effect:attack', { actorId: actor.id, nextTurns });
  advanceTurn(nextTurns, true);
  return 'handled';
});

registerEffectHandler('skip', (_effect, { actor, emit, consumeTurn }) => {
  emit('effect:skip', { actorId: actor.id });
  consumeTurn(actor);
  return 'handled';
});

registerEffectHandler('shuffle', (_effect, { state, actor, ctx, emit }) => {
  state.phase = 'AwaitingInput';
  state.awaiting = { kind: 'shuffle_deck', playerId: actor.id };
  state.inputEndsAt = ctx.now + (ctx.options.shuffleTimeoutMs ?? 10_000);
  emit('effect:shuffle_prompt', { actorId: actor.id });
  return 'handled';
});

registerEffectHandler('see_the_future', (_effect, { state, actor, emit }) => {
  const peek = state.deck.slice(0, 3);
  emit('effect:future', { actorId: actor.id, cardTypes: peek.map((c) => c.type) }, actor.id);
  return 'continue';
});

registerEffectHandler('favor', (effect, { state, actor, ctx, emit }) => {
  const target = playerById(state, effect.targetId);
  if (!target || !target.alive || target.hand.length === 0) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'favor' });
    return 'continue';
  }
  state.phase = 'AwaitingInput';
  state.awaiting = { kind: 'favor_give', playerId: target.id, requesterId: actor.id };
  state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
  emit('effect:favor', { actorId: actor.id, targetId: target.id });
  return 'handled';
});

registerEffectHandler('pair', (effect, { state, actor, ctx, emit }) => {
  const target = playerById(state, effect.targetId);
  if (!target || !target.alive || target.hand.length === 0) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'pair' });
    return 'continue';
  }
  state.phase = 'AwaitingInput';
  state.awaiting = { kind: 'pair_pick', playerId: actor.id, targetId: target.id };
  state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
  emit('effect:pair_prompt', { actorId: actor.id, targetId: target.id, handCount: target.hand.length });
  return 'handled';
});

registerEffectHandler('triple', (effect, { state, actor, ctx, emit, afterTransfer }) => {
  const target = playerById(state, effect.targetId);
  if (!target || !target.alive || target.hand.length === 0) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'triple' });
    return 'continue';
  }
  if (target.hand.some((c) => c.type === effect.namedType)) {
    state.phase = 'AwaitingInput';
    state.awaiting = {
      kind: 'triple_give',
      playerId: target.id,
      requesterId: actor.id,
      namedType: effect.namedType,
    };
    state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
    emit('effect:triple_prompt', { actorId: actor.id, targetId: target.id, namedType: effect.namedType });
    return 'handled';
  }
  const [stolen] = target.hand.splice(ctx.rng.int(target.hand.length), 1);
  if (!stolen) return 'continue';
  delete stolen.marked;
  actor.hand.push(stolen);
  emit('effect:triple_miss_random', { actorId: actor.id, targetId: target.id, namedType: effect.namedType });
  emit('card:received', { fromId: target.id, card: stolen }, actor.id);
  emit('card:lost', { toId: actor.id, card: stolen }, target.id);
  if (afterTransfer(target, actor, stolen)) return 'handled';
  return 'continue';
});

registerEffectHandler('five', (_effect, { state, actor, pending, ctx, emit }) => {
  const playedCardIds = pending.cards.map((c) => c.id);
  const playedSet = new Set(playedCardIds);
  const eligibleDiscard = state.discard.filter((c) => !playedSet.has(c.id));
  if (eligibleDiscard.length === 0) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'five' });
    return 'continue';
  }
  state.phase = 'AwaitingInput';
  state.awaiting = { kind: 'five_choice', playerId: actor.id, playedCardIds };
  state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
  emit('effect:five', { actorId: actor.id, discardCount: eligibleDiscard.length });
  return 'handled';
});

// ---------------------------------------------------------------------------
// Imploding Kittens Expansion behaviors (only reachable when 'imploding' is active)
// ---------------------------------------------------------------------------

registerEffectHandler('reverse', (_effect, { state, actor, emit, consumeTurn }) => {
  state.direction = state.direction === 1 ? -1 : 1;
  emit('effect:reverse', { actorId: actor.id, direction: state.direction });
  consumeTurn(actor);
  return 'handled';
});

registerEffectHandler('draw_from_bottom', (_effect, { actor, emit, drawFromBottom }) => {
  emit('effect:draw_from_bottom', { actorId: actor.id });
  drawFromBottom(actor);
  return 'handled';
});

registerEffectHandler('alter_the_future', (_effect, { state, actor, ctx, emit }) => {
  const count = Math.min(3, state.deck.length);
  if (count === 0) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'alter_the_future' });
    return 'continue';
  }
  state.phase = 'AwaitingInput';
  state.awaiting = { kind: 'alter_future', playerId: actor.id, count };
  state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
  emit('effect:alter_future_prompt', { actorId: actor.id, count });
  return 'handled';
});

registerEffectHandler('targeted_attack', (effect, { state, actor, emit, advanceTurnTo }) => {
  const target = playerById(state, effect.targetId);
  if (!target || !target.alive) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'targeted_attack' });
    return 'continue';
  }
  const nextTurns = actor.underAttack ? actor.turnsRemaining + 2 : 2;
  actor.turnsRemaining = 0;
  actor.underAttack = false;
  emit('effect:targeted_attack', { actorId: actor.id, targetId: target.id, nextTurns });
  advanceTurnTo(target.id, nextTurns, true);
  return 'handled';
});

// ---------------------------------------------------------------------------
// Streaking Kittens Expansion behaviors (only reachable when 'streaking' is active)
// ---------------------------------------------------------------------------

registerEffectHandler('super_skip', (_effect, { actor, emit, advanceTurn }) => {
  actor.turnsRemaining = 0;
  actor.underAttack = false;
  emit('effect:super_skip', { actorId: actor.id });
  advanceTurn(1, false);
  return 'handled';
});

registerEffectHandler('see_the_future_5x', (_effect, { state, actor, emit }) => {
  const top = state.deck.slice(0, 5).map((c) => c.type);
  emit('effect:see_the_future', { actorId: actor.id, count: top.length });
  emit('future:revealed', { cards: top }, actor.id);
  return 'continue';
});

registerEffectHandler('alter_the_future_5x', (_effect, { state, actor, ctx, emit }) => {
  const count = Math.min(5, state.deck.length);
  if (count === 0) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'alter_the_future_5x' });
    return 'continue';
  }
  state.phase = 'AwaitingInput';
  state.awaiting = { kind: 'alter_future', playerId: actor.id, count };
  state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
  emit('effect:alter_future_prompt', { actorId: actor.id, count });
  return 'handled';
});

registerEffectHandler('swap_top_and_bottom', (_effect, { state, actor, emit }) => {
  if (state.deck.length >= 2) {
    const lastIdx = state.deck.length - 1;
    const top = state.deck[0]!;
    state.deck[0] = state.deck[lastIdx]!;
    state.deck[lastIdx] = top;
  }
  emit('effect:swap_top_and_bottom', { actorId: actor.id });
  return 'continue';
});

registerEffectHandler('garbage_collection', (_effect, { state, actor, ctx, emit }) => {
  const ordered = state.players.slice().sort((a, b) => a.seat - b.seat);
  const startIdx = ordered.findIndex((p) => p.id === actor.id);
  const queue: string[] = [];
  for (let step = 0; step < ordered.length; step += 1) {
    const idx = (startIdx + step * state.direction + ordered.length * step) % ordered.length;
    const p = ordered[idx]!;
    if (p.alive && p.hand.length > 0) queue.push(p.id);
  }
  if (queue.length === 0) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'garbage_collection' });
    return 'continue';
  }
  state.phase = 'AwaitingInput';
  state.awaiting = {
    kind: 'garbage_pick',
    playerId: queue[0]!,
    pendingPlayerIds: queue.slice(1),
    pickedCards: [],
  };
  state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
  emit('effect:garbage_collection', { actorId: actor.id, count: queue.length });
  return 'handled';
});

registerEffectHandler('catomic_bomb', (_effect, { state, actor, ctx, emit, consumeTurn }) => {
  // S3: Gather ONLY Exploding Kittens from the draw pile to the top; leave Imploding Kittens & held bombs untouched.
  const kittens = state.deck.filter((c) => c.type === 'exploding_kitten');
  const rest = ctx.rng.shuffle(state.deck.filter((c) => c.type !== 'exploding_kitten'));
  state.deck = [...kittens, ...rest];
  emit('effect:catomic_bomb', { actorId: actor.id, kittenCount: kittens.length });
  consumeTurn(actor);
  return 'handled';
});

registerEffectHandler('mark', (effect, { state, actor, ctx, emit }) => {
  const target = playerById(state, effect.targetId);
  if (!target || !target.alive || target.hand.length === 0) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'mark' });
    return 'continue';
  }
  state.phase = 'AwaitingInput';
  state.awaiting = { kind: 'mark_pick', playerId: actor.id, targetId: target.id };
  state.inputEndsAt = ctx.now + ctx.options.responseTimeoutMs;
  emit('effect:mark_prompt', { actorId: actor.id, targetId: target.id });
  return 'handled';
});

registerEffectHandler('curse_of_the_cat_butt', (effect, { state, actor, ctx, emit }) => {
  const target = playerById(state, effect.targetId);
  if (!target || !target.alive) {
    emit('effect:fizzled', { actorId: actor.id, kind: 'curse_of_the_cat_butt' });
    return 'continue';
  }
  target.blind = true;
  target.hand = ctx.rng.shuffle(target.hand);
  emit('effect:curse', { actorId: actor.id, targetId: target.id });
  return 'continue';
});
