import type { CardType, DomainEvent, GameState, PlayerView } from './types.js';

/**
 * Projects full authoritative GameState into a safe per-player PlayerView (M3 §4.3).
 * Hidden information NEVER leaves the server:
 * - Other players' hands are reduced to handCount only.
 * - Deck contents and Exploding Kitten positions are reduced to deckCount only.
 * - ReactionWindow.passed is stripped so Nope ownership is never leaked.
 * - AwaitingInput.kitten is stripped.
 */
export function projectState(state: GameState, playerId: string): PlayerView {
  const me = state.players.find((p) => p.id === playerId);

  const top = state.deck[0];

  return {
    version: state.version,
    profileId: state.profileId,
    activeEditions: state.activeEditions.slice(),
    direction: state.direction,
    phase: state.phase,
    youId: playerId,
    yourHand: me
      ? me.hand.map((c) =>
          me.blind
            ? { id: c.id, type: 'cat_tacocat', hidden: true, ...(c.marked ? { marked: true } : {}) }
            : { id: c.id, type: c.type, ...(c.marked ? { marked: true } : {}) },
        )
      : [],
    players: state.players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar ?? null,
      seat: p.seat,
      alive: p.alive,
      handCount: p.hand.length,
      turnsRemaining: p.turnsRemaining,
      ...(p.blind ? { blind: true } : {}),
      markedCards: p.hand.filter((c) => c.marked).map((c) => ({ id: c.id, type: c.type, marked: true })),
      connected: p.connected,
    })),
    currentPlayerId: state.currentPlayerId,
    deckCount: state.deck.length,
    topDeckCard: top?.faceUp ? { id: top.id, type: top.type, faceUp: true } : null,
    discard: state.discard.map((c) => ({ id: c.id, type: c.type })),
    deadKittens: state.deadKittens.map((c) => ({ id: c.id, type: c.type })),
    pending: state.pending
      ? {
          actorId: state.pending.actorId,
          lastActorId:
            state.pending.nopedBy.length > 0
              ? state.pending.nopedBy[state.pending.nopedBy.length - 1]!
              : state.pending.actorId,
          effectKind: state.pending.effect.kind,
          cardTypes: state.pending.cards.map((c) => c.type),
          targetId: 'targetId' in state.pending.effect ? state.pending.effect.targetId : null,
          nopes: state.pending.nopes,
        }
      : null,
    reaction:
      state.reaction && state.pending
        ? {
            endsAt: state.reaction.endsAt,
            ms: state.reaction.ms,
            nopes: state.pending.nopes,
          }
        : null,
    awaiting: state.awaiting
      ? {
          kind: state.awaiting.kind,
          playerId: state.awaiting.playerId,
          isMine: state.awaiting.playerId === playerId,
          ...(state.awaiting.kind === 'pair_pick' || state.awaiting.kind === 'mark_pick'
            ? { targetId: state.awaiting.targetId }
            : {}),
          ...(state.awaiting.kind === 'favor_give' ? { requesterId: state.awaiting.requesterId } : {}),
          ...(state.awaiting.kind === 'triple_give'
            ? {
                requesterId: state.awaiting.requesterId,
                namedType: state.awaiting.namedType,
                ...(state.awaiting.playerId === playerId && me
                  ? {
                      tripleChoiceIds: me.hand
                        .filter((c) => c.type === (state.awaiting as { namedType: CardType }).namedType)
                        .map((c) => c.id),
                    }
                  : {}),
              }
            : {}),
          ...(state.awaiting.kind === 'five_choice' && state.awaiting.playerId === playerId
            ? {
                discardChoiceIds: state.discard
                  .filter((c) => !(state.awaiting as { playedCardIds: string[] }).playedCardIds.includes(c.id))
                  .map((c) => c.id),
              }
            : {}),
          ...(state.awaiting.kind === 'alter_future' && state.awaiting.playerId === playerId
            ? {
                futureCards: state.deck
                  .slice(0, state.awaiting.count)
                  .map((c) => ({ id: c.id, type: c.type, ...(c.faceUp ? { faceUp: true } : {}) })),
              }
            : {}),
        }
      : null,
    turnEndsAt: state.turnEndsAt,
    inputEndsAt: state.inputEndsAt,
    winnerId: state.winnerId,
    eliminatedOrder: state.eliminatedOrder.slice(),
    history: state.history.map((h) => ({ ...h, payload: { ...h.payload } })),
  };
}

/** Filters domain events so a player only receives public events and their own private events. */
export function filterEventsForPlayer(events: readonly DomainEvent[], playerId: string): DomainEvent[] {
  return events.filter((e) => e.visibility === 'public' || e.to === playerId);
}
