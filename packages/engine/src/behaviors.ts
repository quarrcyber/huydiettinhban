import type { DomainEvent, Effect, EngineCtx, GameState, PendingAction, PlayerState } from './types.js';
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

registerEffectHandler('triple', (effect, { state, actor, ctx, emit }) => {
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
  actor.hand.push(stolen);
  emit('effect:triple_miss_random', { actorId: actor.id, targetId: target.id, namedType: effect.namedType });
  emit('card:received', { fromId: target.id, card: stolen }, actor.id);
  emit('card:lost', { toId: actor.id, card: stolen }, target.id);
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
