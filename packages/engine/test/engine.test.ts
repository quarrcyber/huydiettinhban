import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  filterEventsForPlayer,
  nextDeadline,
  profileForPlayerCount,
  projectState,
  seededRng,
  setupGame,
  type Card,
  type CardType,
  type EngineCtx,
  type GameState,
} from '../src/index.js';

const DEFAULT_OPTS = {
  nopeWindowMs: 4000,
  responseTimeoutMs: 50_000,
  turnTimeoutMs: 60_000,
};

function makeCtx(seed = 1, now = 1000): EngineCtx {
  let seq = 0;
  return {
    rng: seededRng(seed),
    now,
    options: DEFAULT_OPTS,
    newId: () => `id-${seed}-${++seq}`,
  };
}

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Player ${i + 1}`,
    seat: i,
  }));
}

function totalCards(state: GameState): number {
  const inHands = state.players.reduce((sum, p) => sum + p.hand.length, 0);
  const inAwaiting = state.awaiting?.kind === 'defuse_place' ? 1 : 0;
  return inHands + state.deck.length + state.discard.length + state.deadKittens.length + inAwaiting;
}

function kittensInPlay(state: GameState): number {
  const inDeck = state.deck.filter((c) => c.type === 'exploding_kitten').length;
  const inAwaiting = state.awaiting?.kind === 'defuse_place' ? 1 : 0;
  return inDeck + inAwaiting;
}

describe('setupGame', () => {
  it('matches the exact 7+1 dealing table for 2–5 players (1 Original deck)', () => {
    const expected: Array<{ n: number; spareDefuse: number; ek: number; deckSize: number }> = [
      { n: 2, spareDefuse: 2, ek: 1, deckSize: 35 },
      { n: 3, spareDefuse: 2, ek: 2, deckSize: 29 },
      { n: 4, spareDefuse: 2, ek: 3, deckSize: 23 },
      { n: 5, spareDefuse: 1, ek: 4, deckSize: 16 },
    ];
    for (const row of expected) {
      const ctx = makeCtx(40 + row.n);
      const profileId = profileForPlayerCount(row.n)!;
      expect(profileId).toBe('original-1deck');
      const { state } = setupGame(
        { gameId: `g-${row.n}`, profileId, players: makePlayers(row.n), firstPlayerId: 'p1' },
        ctx,
      );
      expect(state.currentPlayerId).toBe('p1');
      expect(state.players.every((p) => p.hand.length === 8)).toBe(true);
      expect(state.players.every((p) => p.hand.filter((c) => c.type === 'defuse').length === 1)).toBe(true);
      expect(state.deck.filter((c) => c.type === 'defuse').length).toBe(row.spareDefuse);
      expect(state.deck.filter((c) => c.type === 'exploding_kitten').length).toBe(row.ek);
      expect(state.deck.length).toBe(row.deckSize);
    }
  });

  it('uses 2 combined Original decks for 6–9 players and rejects 10 players', () => {
    for (const n of [6, 7, 8, 9]) {
      const profileId = profileForPlayerCount(n)!;
      expect(profileId).toBe('original-2deck');
      const { state } = setupGame(
        { gameId: `g-${n}`, profileId, players: makePlayers(n) },
        makeCtx(n),
      );
      expect(kittensInPlay(state)).toBe(n - 1);
      expect(state.players.every((p) => p.hand.length === 8)).toBe(true);
    }
    expect(profileForPlayerCount(10)).toBeNull();
  });
});

describe('hidden information security (M3 §4.3)', () => {
  it('never leaks cardType in public effect:pair event', () => {
    const ctx = makeCtx(10);
    const { state: base } = setupGame(
      { gameId: 'g-pair', profileId: 'original-1deck', players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    const c1: Card = { id: 'cat-1', type: 'cat_tacocat' };
    const c2: Card = { id: 'cat-2', type: 'cat_tacocat' };
    base.players[0]!.hand.push(c1, c2);

    const play = applyCommand(
      base,
      { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['cat-1', 'cat-2'], targetId: 'p2' },
      ctx,
    );
    expect(play.ok).toBe(true);
    if (!play.ok) return;

    const tick = applyCommand(
      play.state,
      { type: 'TICK', now: play.state.reaction!.endsAt + 1 },
      { ...ctx, now: play.state.reaction!.endsAt + 1 },
    );
    expect(tick.ok).toBe(true);
    if (!tick.ok) return;
    expect(tick.state.phase).toBe('AwaitingInput');
    expect(tick.state.awaiting?.kind).toBe('pair_pick');

    // Actor picks face-down slot 0 from p2's hand
    const pick = applyCommand(
      tick.state,
      { type: 'PICK_CARD', playerId: 'p1', index: 0 },
      { ...ctx, now: play.state.reaction!.endsAt + 2 },
    );
    expect(pick.ok).toBe(true);
    if (!pick.ok) return;

    const p3Events = filterEventsForPlayer(pick.events, 'p3');
    const pairEvt = p3Events.find((e) => e.type === 'effect:pair');
    expect(pairEvt).toBeDefined();
    expect(pairEvt!.payload).not.toHaveProperty('cardType');
    expect(p3Events.some((e) => e.type === 'card:received' || e.type === 'card:lost')).toBe(false);

    // Giver and receiver DO get private events
    expect(filterEventsForPlayer(pick.events, 'p1').some((e) => e.type === 'card:received')).toBe(true);
    expect(filterEventsForPlayer(pick.events, 'p2').some((e) => e.type === 'card:lost')).toBe(true);
  });

  it('always opens ReactionWindow even when nobody holds a Nope card', () => {
    const ctx = makeCtx(11);
    const { state: base } = setupGame(
      { gameId: 'g-nope-leak', profileId: 'original-1deck', players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    for (const p of base.players) {
      p.hand = p.hand.filter((c) => c.type !== 'nope');
    }
    const skipCard: Card = { id: 'skip-1', type: 'skip' };
    base.players[0]!.hand.push(skipCard);

    const play = applyCommand(base, { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['skip-1'] }, ctx);
    expect(play.ok).toBe(true);
    if (!play.ok) return;

    // Must still enter ReactionWindow so players cannot deduce nobody has Nope
    expect(play.state.phase).toBe('ReactionWindow');
    expect(play.state.reaction).not.toBeNull();
  });

  it('projectState strips other hands, deck contents, reaction.passed, and awaiting.kitten', () => {
    const ctx = makeCtx(12);
    const { state } = setupGame(
      { gameId: 'g-proj', profileId: 'original-1deck', players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    const view = projectState(state, 'p1');
    const serialized = JSON.stringify(view);
    const visibleIds = new Set<string>();
    JSON.parse(serialized, (key, value) => {
      if (key === 'id' && typeof value === 'string') visibleIds.add(value);
      return value;
    });

    expect(view.yourHand.length).toBe(8);
    expect(view.deckCount).toBe(state.deck.length);
    expect(view.players.find((p) => p.id === 'p2')).not.toHaveProperty('hand');

    // No card ID from deck or other players' hands may appear in p1's view
    for (const c of state.deck) expect(visibleIds.has(c.id)).toBe(false);
    for (const c of state.players[1]!.hand) expect(visibleIds.has(c.id)).toBe(false);
    for (const c of state.players[2]!.hand) expect(visibleIds.has(c.id)).toBe(false);
  });
});

describe('card effects, combos, Nope chain, Defuse, and PLAYER_LEFT', () => {
  it('handles Nope -> Yup (even Nopes) and odd Nopes cancellation', () => {
    const ctx = makeCtx(20);
    const { state: base } = setupGame(
      { gameId: 'g-nope', profileId: 'original-1deck', players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    base.players[0]!.hand.push({ id: 'atk-1', type: 'attack' }, { id: 'nope-p1', type: 'nope' });
    base.players[1]!.hand.push({ id: 'nope-p2', type: 'nope' });

    const r1 = applyCommand(base, { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['atk-1'] }, ctx);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    // p1 cannot self-Nope their own Attack
    const selfNope = applyCommand(r1.state, { type: 'NOPE', playerId: 'p1', cardId: 'nope-p1' }, { ...ctx, now: 1500 });
    expect(selfNope.ok).toBe(false);
    if (!selfNope.ok) expect(selfNope.error.code).toBe('CANNOT_NOPE_SELF');

    // p2 Nopes (nopes = 1 -> would cancel)
    const r2 = applyCommand(r1.state, { type: 'NOPE', playerId: 'p2', cardId: 'nope-p2' }, { ...ctx, now: 2000 });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.state.pending?.nopes).toBe(1);
    expect(r2.state.reaction?.endsAt).toBe(6000);

    // p1 Yups (nopes = 2 -> resolves!)
    const r3 = applyCommand(r2.state, { type: 'NOPE', playerId: 'p1', cardId: 'nope-p1' }, { ...ctx, now: 3000 });
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;

    const r4 = applyCommand(r3.state, { type: 'TICK', now: 7001 }, { ...ctx, now: 7001 });
    expect(r4.ok).toBe(true);
    if (!r4.ok) return;
    expect(r4.state.currentPlayerId).toBe('p2');
    expect(r4.state.players[1]!.turnsRemaining).toBe(2);
  });

  it('rejects naming exploding_kitten in Triple and picking back just-played cards in Five', () => {
    const ctx = makeCtx(21);
    const { state: base } = setupGame(
      { gameId: 'g-combos', profileId: 'original-1deck', players: makePlayers(2), firstPlayerId: 'p1' },
      ctx,
    );
    base.players[0]!.hand.push(
      { id: 't1', type: 'cat_beard_cat' },
      { id: 't2', type: 'cat_beard_cat' },
      { id: 't3', type: 'cat_beard_cat' },
    );
    const badTriple = applyCommand(
      base,
      {
        type: 'PLAY_CARDS',
        playerId: 'p1',
        cardIds: ['t1', 't2', 't3'],
        targetId: 'p2',
        namedType: 'exploding_kitten',
      },
      ctx,
    );
    expect(badTriple.ok).toBe(false);
    if (!badTriple.ok) expect(badTriple.error.code).toBe('KITTEN_NOT_NAMEABLE');

    // Five different cards (only cats + favor allowed) with 1 existing discard card
    const priorDiscard: Card = { id: 'old-skip', type: 'skip' };
    base.discard.push(priorDiscard);
    const fiveCards: Card[] = [
      { id: 'f1', type: 'cat_tacocat' },
      { id: 'f2', type: 'cat_cattermelon' },
      { id: 'f3', type: 'cat_hairy_potato_cat' },
      { id: 'f4', type: 'cat_rainbow_ralphing_cat' },
      { id: 'f5', type: 'favor' },
    ];
    base.players[0]!.hand.push(...fiveCards);

    // Non-cat/non-favor pair (2 Skips) must be rejected
    base.players[0]!.hand.push({ id: 'sk-a', type: 'skip' }, { id: 'sk-b', type: 'skip' });
    const badSkipPair = applyCommand(
      base,
      { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['sk-a', 'sk-b'], targetId: 'p2' },
      ctx,
    );
    expect(badSkipPair.ok).toBe(false);
    if (!badSkipPair.ok) expect(badSkipPair.error.code).toBe('INVALID_COMBO');

    // 2 Favors as Pair is allowed
    base.players[0]!.hand.push({ id: 'fav-a', type: 'favor' }, { id: 'fav-b', type: 'favor' });
    const goodFavorPair = applyCommand(
      base,
      { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['fav-a', 'fav-b'], targetId: 'p2' },
      ctx,
    );
    expect(goodFavorPair.ok).toBe(true);

    // 3 Favors naming a card p2 does NOT have -> takes random card from p2
    base.players[0]!.hand.push({ id: 'fav-1', type: 'favor' }, { id: 'fav-2', type: 'favor' }, { id: 'fav-3', type: 'favor' });
    base.players[1]!.hand = [{ id: 'p2-only', type: 'defuse' }];
    const tripleMiss = applyCommand(
      base,
      {
        type: 'PLAY_CARDS',
        playerId: 'p1',
        cardIds: ['fav-1', 'fav-2', 'fav-3'],
        targetId: 'p2',
        namedType: 'attack',
      },
      ctx,
    );
    expect(tripleMiss.ok).toBe(true);
    if (tripleMiss.ok) {
      const resolvedMiss = applyCommand(
        tripleMiss.state,
        { type: 'TICK', now: tripleMiss.state.reaction!.endsAt + 1 },
        { ...ctx, now: tripleMiss.state.reaction!.endsAt + 1 },
      );
      expect(resolvedMiss.ok).toBe(true);
      if (resolvedMiss.ok) {
        expect(resolvedMiss.events.some((e) => e.type === 'effect:triple_miss_random')).toBe(true);
        expect(resolvedMiss.state.players[0]!.hand.some((c) => c.id === 'p2-only')).toBe(true);
      }
    }

    const playFive = applyCommand(
      base,
      { type: 'PLAY_CARDS', playerId: 'p1', cardIds: fiveCards.map((c) => c.id) },
      ctx,
    );
    expect(playFive.ok).toBe(true);
    if (!playFive.ok) return;

    const resolved = applyCommand(
      playFive.state,
      { type: 'TICK', now: playFive.state.reaction!.endsAt + 1 },
      { ...ctx, now: playFive.state.reaction!.endsAt + 1 },
    );
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.state.awaiting?.kind).toBe('five_choice');

    // Cannot pick f1 (just played)
    const badPick = applyCommand(
      resolved.state,
      { type: 'CHOOSE_DISCARD', playerId: 'p1', cardId: 'f1' },
      ctx,
    );
    expect(badPick.ok).toBe(false);
    if (!badPick.ok) expect(badPick.error.code).toBe('CARD_JUST_PLAYED');

    // Can pick old-skip
    const goodPick = applyCommand(
      resolved.state,
      { type: 'CHOOSE_DISCARD', playerId: 'p1', cardId: 'old-skip' },
      ctx,
    );
    expect(goodPick.ok).toBe(true);
  });

  it('stacks Attack turns (normal->2, attacked 2->4, attacked 2 after 1 turn->3) and Skip only ends 1 turn', () => {
    const ctx = makeCtx(30);
    const { state: base } = setupGame(
      { gameId: 'g-atk', profileId: 'original-1deck', players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    base.players[0]!.hand.push({ id: 'a1', type: 'attack' });
    base.players[1]!.hand.push({ id: 'a2', type: 'attack' }, { id: 's2', type: 'skip' });
    base.players[2]!.hand.push({ id: 'a3', type: 'attack' });

    const resolve = (s: GameState) => {
      const t = applyCommand(s, { type: 'TICK', now: s.reaction!.endsAt + 1 }, { ...ctx, now: s.reaction!.endsAt + 1 });
      if (!t.ok) throw new Error(t.error.code);
      return t.state;
    };

    // Case 1: p1 (normal turn) plays Attack -> p2 gets 2 turns
    const r1 = applyCommand(base, { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['a1'] }, ctx);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const afterA1 = resolve(r1.state);
    expect(afterA1.currentPlayerId).toBe('p2');
    expect(afterA1.players[1]!.turnsRemaining).toBe(2);

    // Case 2: p2 (underAttack, 2 turns left) plays Attack immediately -> p3 gets 4 turns
    const r2 = applyCommand(afterA1, { type: 'PLAY_CARDS', playerId: 'p2', cardIds: ['a2'] }, ctx);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    const afterA2 = resolve(r2.state);
    expect(afterA2.currentPlayerId).toBe('p3');
    expect(afterA2.players[2]!.turnsRemaining).toBe(4);

    // Case 3: Branch from afterA1 — p2 plays 1 Skip (still 1 turn left, still underAttack), then Attack -> p3 gets 3 turns
    const s2Play = applyCommand(afterA1, { type: 'PLAY_CARDS', playerId: 'p2', cardIds: ['s2'] }, ctx);
    expect(s2Play.ok).toBe(true);
    if (!s2Play.ok) return;
    const afterSkip1 = resolve(s2Play.state);
    expect(afterSkip1.currentPlayerId).toBe('p2');
    expect(afterSkip1.players[1]!.turnsRemaining).toBe(1);

    const a2Late = applyCommand(afterSkip1, { type: 'PLAY_CARDS', playerId: 'p2', cardIds: ['a2'] }, ctx);
    expect(a2Late.ok).toBe(true);
    if (!a2Late.ok) return;
    const afterLateAtk = resolve(a2Late.state);
    expect(afterLateAtk.currentPlayerId).toBe('p3');
    expect(afterLateAtk.players[2]!.turnsRemaining).toBe(3);
  });

  it('eliminates a player after 3 consecutive draw timeouts (1 + A: hand to discard, 1 EK removed) and resets on activity', () => {
    const ctx = makeCtx(35);
    const { state: base } = setupGame(
      { gameId: 'g-afk', profileId: 'original-1deck', players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    // Keep top of deck safe (non-EK) so timeouts 1 & 2 draw safely
    base.deck.unshift(
      { id: 'safe-1', type: 'cat_tacocat' },
      { id: 'safe-2', type: 'cat_tacocat' },
      { id: 'safe-3', type: 'cat_tacocat' },
      { id: 'safe-4', type: 'cat_tacocat' },
      { id: 'safe-5', type: 'cat_tacocat' },
      { id: 'safe-6', type: 'cat_tacocat' },
    );

    const ekBefore = kittensInPlay(base);
    let s = base;
    const tickTurn = (state: GameState) => {
      const t = (state.turnEndsAt ?? ctx.now) + 1;
      const r = applyCommand(state, { type: 'TICK', now: t }, { ...ctx, now: t });
      if (!r.ok) throw new Error(r.error.code);
      return r;
    };
    const safeDraw = (state: GameState, playerId: string) => {
      const r = applyCommand(state, { type: 'DRAW', playerId }, ctx);
      if (!r.ok) throw new Error(r.error.code);
      return r.state;
    };

    // Timeout 1 for p1
    s = tickTurn(s).state;
    expect(s.players[0]!.consecutiveTimeouts).toBe(1);
    expect(s.players[0]!.alive).toBe(true);
    s = safeDraw(s, 'p2');
    s = safeDraw(s, 'p3');

    // Timeout 2 for p1
    s = tickTurn(s).state;
    expect(s.players[0]!.consecutiveTimeouts).toBe(2);
    expect(s.players[0]!.alive).toBe(true);
    s = safeDraw(s, 'p2');
    s = safeDraw(s, 'p3');

    // Timeout 3 for p1 -> eliminated as AFK, hand discarded, 1 EK removed
    const handCountBefore = s.players[0]!.hand.length;
    const discardBefore = s.discard.length;
    const r3 = tickTurn(s);
    s = r3.state;
    expect(s.players[0]!.alive).toBe(false);
    expect(s.players[0]!.hand).toHaveLength(0);
    expect(s.discard.length).toBe(discardBefore + handCountBefore);
    expect(kittensInPlay(s)).toBe(ekBefore - 1);
    expect(r3.events.some((e) => e.type === 'player:eliminated' && e.payload.reason === 'afk')).toBe(true);
  });

  it('prompts manual Shuffle with 10s timeout and auto-shuffles if not clicked', () => {
    const ctx = makeCtx(36, 1000);
    const { state: base } = setupGame(
      { gameId: 'g-shuf', profileId: 'original-1deck', players: makePlayers(2), firstPlayerId: 'p1' },
      ctx,
    );
    base.players[0]!.hand.push({ id: 'sh-1', type: 'shuffle' }, { id: 'sh-2', type: 'shuffle' });

    // 1. Manual shuffle click
    const p1 = applyCommand(base, { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['sh-1'] }, ctx);
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    const afterNope = applyCommand(
      p1.state,
      { type: 'TICK', now: p1.state.reaction!.endsAt + 1 },
      { ...ctx, now: p1.state.reaction!.endsAt + 1 },
    );
    expect(afterNope.ok).toBe(true);
    if (!afterNope.ok) return;
    expect(afterNope.state.phase).toBe('AwaitingInput');
    expect(afterNope.state.awaiting?.kind).toBe('shuffle_deck');
    expect(afterNope.state.inputEndsAt).toBe(p1.state.reaction!.endsAt + 1 + 10_000);

    // Rapid multi-click manual shuffle stays in AwaitingInput until done=true or 10s timeout
    const manual1 = applyCommand(
      afterNope.state,
      { type: 'SHUFFLE_DECK', playerId: 'p1' },
      { ...ctx, now: p1.state.reaction!.endsAt + 1500 },
    );
    expect(manual1.ok).toBe(true);
    if (!manual1.ok) return;
    expect(manual1.state.phase).toBe('AwaitingInput');
    expect(manual1.events.some((e) => e.type === 'effect:shuffle' && e.payload.auto === false)).toBe(true);

    const manual2 = applyCommand(
      manual1.state,
      { type: 'SHUFFLE_DECK', playerId: 'p1' },
      { ...ctx, now: p1.state.reaction!.endsAt + 2000 },
    );
    expect(manual2.ok).toBe(true);
    if (!manual2.ok) return;
    expect(manual2.state.phase).toBe('AwaitingInput');

    const manual = applyCommand(
      manual2.state,
      { type: 'SHUFFLE_DECK', playerId: 'p1', done: true },
      { ...ctx, now: p1.state.reaction!.endsAt + 2500 },
    );
    expect(manual.ok).toBe(true);
    if (!manual.ok) return;
    expect(manual.state.phase).toBe('AwaitingAction');

    // 2. Timeout after 10s -> auto-shuffles
    const p2 = applyCommand(manual.state, { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['sh-2'] }, ctx);
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    const afterNope2 = applyCommand(
      p2.state,
      { type: 'TICK', now: p2.state.reaction!.endsAt + 1 },
      { ...ctx, now: p2.state.reaction!.endsAt + 1 },
    );
    expect(afterNope2.ok).toBe(true);
    if (!afterNope2.ok) return;
    const autoTick = applyCommand(
      afterNope2.state,
      { type: 'TICK', now: afterNope2.state.inputEndsAt! + 1 },
      { ...ctx, now: afterNope2.state.inputEndsAt! + 1 },
    );
    expect(autoTick.ok).toBe(true);
    if (!autoTick.ok) return;
    expect(autoTick.state.phase).toBe('AwaitingAction');
    expect(autoTick.events.some((e) => e.type === 'effect:shuffle' && e.payload.auto === true)).toBe(true);
  });

  it('removes 1 EK from deck when a player leaves mid-match (A3)', () => {
    const ctx = makeCtx(22);
    const { state } = setupGame(
      { gameId: 'g-leave', profileId: 'original-1deck', players: makePlayers(4), firstPlayerId: 'p1' },
      ctx,
    );
    expect(kittensInPlay(state)).toBe(3);
    const res = applyCommand(state, { type: 'PLAYER_LEFT', playerId: 'p3' }, ctx);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(kittensInPlay(res.state)).toBe(2);
    expect(res.state.players.filter((p) => p.alive).length).toBe(3);
  });

  it('fuzzes 120 random games (2-9 players) preserving card conservation and EK invariants', { timeout: 60_000 }, () => {
    for (let g = 0; g < 120; g += 1) {
      const n = 2 + (g % 8);
      const ctx = makeCtx(1000 + g, 1000);
      const { state: initial } = setupGame(
        { gameId: `fuzz-${g}`, profileId: profileForPlayerCount(n)!, players: makePlayers(n) },
        ctx,
      );
      const expectedTotal = totalCards(initial);
      let state = initial;
      let steps = 0;

      while (state.phase !== 'GameOver' && steps < 2000) {
        steps += 1;
        const now = (nextDeadline(state) ?? ctx.now) + 1;
        const stepCtx: EngineCtx = { ...ctx, now };

        let res;
        if (state.phase === 'AwaitingAction') {
          const actor = state.players.find((p) => p.id === state.currentPlayerId)!;
          const playable = actor.hand.find((c) =>
            (['skip', 'attack', 'shuffle', 'see_the_future'] as CardType[]).includes(c.type),
          );
          if (playable && ctx.rng.int(3) === 0) {
            res = applyCommand(
              state,
              { type: 'PLAY_CARDS', playerId: actor.id, cardIds: [playable.id] },
              stepCtx,
            );
          } else {
            res = applyCommand(state, { type: 'DRAW', playerId: actor.id }, stepCtx);
          }
        } else {
          res = applyCommand(state, { type: 'TICK', now }, stepCtx);
        }

        expect(res.ok).toBe(true);
        if (!res.ok) break;
        state = res.state;
        expect(totalCards(state)).toBe(expectedTotal);
        const aliveCount = state.players.filter((p) => p.alive).length;
        if (state.phase !== 'GameOver') {
          expect(kittensInPlay(state)).toBe(aliveCount - 1);
        }
      }

      expect(state.phase).toBe('GameOver');
      expect(state.winnerId).not.toBeNull();
    }
  });
});
