import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  profileForPlayers,
  projectState,
  seededRng,
  setupGame,
  type EngineCtx,
  type GameState,
} from '../src/index.js';

function makeCtx(seed: number, now = 1000): EngineCtx {
  const rng = seededRng(seed);
  let seq = 0;
  return {
    rng,
    now,
    options: { nopeWindowMs: 4000, responseTimeoutMs: 50_000, turnTimeoutMs: 60_000, shuffleTimeoutMs: 10_000 },
    newId: () => `sk-${seed}-${++seq}`,
  };
}

function makePlayers(n: number) {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, nickname: `Player ${i + 1}`, seat: i }));
}

function resolvePlay(state: GameState, ctx: EngineCtx) {
  const r = applyCommand(state, { type: 'TICK', now: state.reaction!.endsAt + 1 }, { ...ctx, now: state.reaction!.endsAt + 1 });
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error(r.error.message);
  return r;
}

describe('Streaking Kittens Expansion', () => {
  it('sets up n total bombs (S1) across 2-5p, 6p (+Imploding), 9p, and 10p (+Imploding)', () => {
    // 5p Original + Streaking: 5 Exploding Kittens
    const r5 = setupGame(
      { gameId: 'sk-5', profileId: profileForPlayers(5, ['original', 'streaking'])!, editions: ['original', 'streaking'], players: makePlayers(5) },
      makeCtx(1),
    );
    expect(r5.state.deck.filter((c) => c.type === 'exploding_kitten')).toHaveLength(5);

    // 6p Original + Imploding + Streaking: 5 EK + 1 IK = 6 bombs
    const r6 = setupGame(
      { gameId: 'sk-6', profileId: profileForPlayers(6, ['original', 'imploding', 'streaking'])!, editions: ['original', 'imploding', 'streaking'], players: makePlayers(6) },
      makeCtx(2),
    );
    expect(r6.state.deck.filter((c) => c.type === 'exploding_kitten')).toHaveLength(5);
    expect(r6.state.deck.filter((c) => c.type === 'imploding_kitten')).toHaveLength(1);

    // 10p 2x Original + Imploding + Streaking: 9 EK + 1 IK = 10 bombs
    const r10 = setupGame(
      { gameId: 'sk-10', profileId: profileForPlayers(10, ['original', 'imploding', 'streaking'])!, editions: ['original', 'imploding', 'streaking'], players: makePlayers(10) },
      makeCtx(3),
    );
    expect(r10.state.deck.filter((c) => c.type === 'exploding_kitten')).toHaveLength(9);
    expect(r10.state.deck.filter((c) => c.type === 'imploding_kitten')).toHaveLength(1);
  });

  it('Streaking Kitten holds at most 1 Exploding Kitten secretly, never a 2nd EK or face-up Imploding Kitten', () => {
    const ctx = makeCtx(10);
    const { state } = setupGame(
      { gameId: 'sk-hold', profileId: 'original-1deck', editions: ['original', 'imploding', 'streaking'], players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    // p1 holds Streaking Kitten (no Defuse); deck top has 2 EKs
    state.players[0]!.hand = [{ id: 'sk-1', type: 'streaking_kitten' }];
    state.deck.unshift({ id: 'ek-1', type: 'exploding_kitten' }, { id: 'ek-2', type: 'exploding_kitten' });

    // Draw 1st EK -> held secretly, p1 stays alive, turn advances to p2
    const d1 = applyCommand(state, { type: 'DRAW', playerId: 'p1' }, ctx);
    expect(d1.ok).toBe(true);
    if (!d1.ok) return;
    expect(d1.state.players[0]!.alive).toBe(true);
    expect(d1.state.players[0]!.hand.some((c) => c.id === 'ek-1')).toBe(true);
    expect(d1.events.some((e) => e.type === 'kitten:drawn')).toBe(false);
    expect(d1.state.currentPlayerId).toBe('p2');

    // Force p1's turn again and draw 2nd EK -> explodes immediately (cannot hold 2 bombs!)
    d1.state.currentPlayerId = 'p1';
    d1.state.players[0]!.turnsRemaining = 1;
    const d2 = applyCommand(d1.state, { type: 'DRAW', playerId: 'p1' }, ctx);
    expect(d2.ok).toBe(true);
    if (!d2.ok) return;
    expect(d2.state.players[0]!.alive).toBe(false);
    expect(d2.state.discard[d2.state.discard.length - 1]?.id).toBe('ek-2');

    // Face-up Imploding Kitten still kills a player holding Streaking Kitten
    const { state: s2 } = setupGame(
      { gameId: 'sk-ik', profileId: 'original-1deck', editions: ['original', 'imploding', 'streaking'], players: makePlayers(2), firstPlayerId: 'p1' },
      ctx,
    );
    s2.players[0]!.hand = [{ id: 'sk-only', type: 'streaking_kitten' }, { id: 'def-1', type: 'defuse' }];
    s2.deck.unshift({ id: 'ik-up', type: 'imploding_kitten', faceUp: true });
    const dIk = applyCommand(s2, { type: 'DRAW', playerId: 'p1' }, ctx);
    expect(dIk.ok).toBe(true);
    if (!dIk.ok) return;
    expect(dIk.state.players[0]!.alive).toBe(false);
    expect(dIk.state.winnerId).toBe('p2');
  });

  it('stealing Streaking Kitten or held Exploding Kitten triggers Defuse/explosion on the unprotected player', () => {
    const ctx = makeCtx(20);
    const { state } = setupGame(
      { gameId: 'sk-steal', profileId: 'original-1deck', editions: ['original', 'streaking'], players: makePlayers(2), firstPlayerId: 'p1' },
      ctx,
    );
    // p1 plays Pair to steal from p2 who holds [streaking_kitten, exploding_kitten]
    state.players[0]!.hand = [{ id: 't1', type: 'cat_tacocat' }, { id: 't2', type: 'cat_tacocat' }];
    state.players[1]!.hand = [{ id: 'sk-p2', type: 'streaking_kitten' }, { id: 'ek-p2', type: 'exploding_kitten' }];

    const played = applyCommand(state, { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['t1', 't2'], targetId: 'p2' }, ctx);
    expect(played.ok).toBe(true);
    if (!played.ok) return;
    const resolved = resolvePlay(played.state, ctx);
    expect(resolved.state.awaiting?.kind).toBe('pair_pick');

    // Stealing index 0 (streaking_kitten) -> p2 loses protection and explodes; p1 wins!
    const stealSk = applyCommand(resolved.state, { type: 'PICK_CARD', playerId: 'p1', index: 0 }, ctx);
    expect(stealSk.ok).toBe(true);
    if (!stealSk.ok) return;
    expect(stealSk.state.players[1]!.alive).toBe(false);
    expect(stealSk.state.winnerId).toBe('p1');

    // Stealing index 1 (exploding_kitten) -> p1 receives unprotected bomb and explodes; p2 wins even while holding SK!
    const stealEk = applyCommand(resolved.state, { type: 'PICK_CARD', playerId: 'p1', index: 1 }, ctx);
    expect(stealEk.ok).toBe(true);
    if (!stealEk.ok) return;
    expect(stealEk.state.players[0]!.alive).toBe(false);
    expect(stealEk.state.winnerId).toBe('p2');
  });

  it('handles Super Skip, Swap Top & Bottom, Catomic Bomb (S3), Garbage Collection, Mark (S4), and Curse (S2=B)', () => {
    const ctx = makeCtx(30);
    const { state } = setupGame(
      { gameId: 'sk-all', profileId: 'original-1deck', editions: ['original', 'imploding', 'streaking'], players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );

    // 1. Super Skip clears 4 stacked Attack turns
    state.players[0]!.turnsRemaining = 4;
    state.players[0]!.underAttack = true;
    state.players[0]!.hand.push({ id: 'ss-1', type: 'super_skip' });
    const ss = resolvePlay(applyCommand(state, { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['ss-1'] }, ctx).state, ctx);
    expect(ss.state.currentPlayerId).toBe('p2');

    // 2. Swap Top and Bottom
    const topBefore = ss.state.deck[0]!.id;
    const botBefore = ss.state.deck[ss.state.deck.length - 1]!.id;
    ss.state.players[1]!.hand.push({ id: 'sw-1', type: 'swap_top_and_bottom' });
    const sw = resolvePlay(applyCommand(ss.state, { type: 'PLAY_CARDS', playerId: 'p2', cardIds: ['sw-1'] }, ctx).state, ctx);
    expect(sw.state.deck[0]!.id).toBe(botBefore);
    expect(sw.state.deck[sw.state.deck.length - 1]!.id).toBe(topBefore);

    // 3. Catomic Bomb puts ONLY deck Exploding Kittens on top (leaves held bombs & Imploding Kitten untouched) and consumes 1 turn
    sw.state.players[1]!.turnsRemaining = 2;
    sw.state.players[1]!.hand.push({ id: 'cb-1', type: 'catomic_bomb' });
    const ekCountInDeck = sw.state.deck.filter((c) => c.type === 'exploding_kitten').length;
    const cb = resolvePlay(applyCommand(sw.state, { type: 'PLAY_CARDS', playerId: 'p2', cardIds: ['cb-1'] }, ctx).state, ctx);
    expect(cb.state.deck.slice(0, ekCountInDeck).every((c) => c.type === 'exploding_kitten')).toBe(true);
    expect(cb.state.currentPlayerId).toBe('p2');
    expect(cb.state.players[1]!.turnsRemaining).toBe(1);

    // 4. Mark reveals 1 card publicly in projectState
    cb.state.players[1]!.hand.push({ id: 'mk-1', type: 'mark' });
    const mkPrompt = resolvePlay(
      applyCommand(cb.state, { type: 'PLAY_CARDS', playerId: 'p2', cardIds: ['mk-1'], targetId: 'p3' }, ctx).state,
      ctx,
    );
    expect(mkPrompt.state.awaiting?.kind).toBe('mark_pick');
    const mkDone = applyCommand(mkPrompt.state, { type: 'PICK_CARD', playerId: 'p2', index: 0 }, ctx);
    expect(mkDone.ok).toBe(true);
    if (!mkDone.ok) return;
    const viewForP1 = projectState(mkDone.state, 'p1');
    expect(viewForP1.players[2]!.markedCards).toHaveLength(1);

    // 5. Garbage Collection collects 1 card from every alive player and shuffles into deck
    mkDone.state.players[1]!.hand.push({ id: 'gc-1', type: 'garbage_collection' });
    const deckBeforeGc = mkDone.state.deck.length;
    const gc1 = resolvePlay(applyCommand(mkDone.state, { type: 'PLAY_CARDS', playerId: 'p2', cardIds: ['gc-1'] }, ctx).state, ctx);
    expect(gc1.state.awaiting?.kind).toBe('garbage_pick');
    let cur = gc1.state;
    while (cur.awaiting?.kind === 'garbage_pick') {
      const pid = cur.awaiting.playerId;
      const cid = cur.players.find((p) => p.id === pid)!.hand[0]!.id;
      const g = applyCommand(cur, { type: 'GARBAGE_GIVE', playerId: pid, cardId: cid }, ctx);
      expect(g.ok).toBe(true);
      if (!g.ok) return;
      cur = g.state;
    }
    expect(cur.phase).toBe('AwaitingAction');
    expect(cur.deck.length).toBe(deckBeforeGc + 3);

    // 6. Curse of the Cat Butt blinds target; blind view hides card types; blind unplayable play wastes card; drawing EK auto-defuses & clears blind (S2=B)
    cur.players[1]!.hand.push({ id: 'cu-1', type: 'curse_of_the_cat_butt' });
    const cu = resolvePlay(
      applyCommand(cur, { type: 'PLAY_CARDS', playerId: 'p2', cardIds: ['cu-1'], targetId: 'p3' }, ctx).state,
      ctx,
    );
    expect(cu.state.players[2]!.blind).toBe(true);
    const blindView = projectState(cu.state, 'p3');
    expect(blindView.yourHand.every((c) => c.hidden === true)).toBe(true);

    // Switch to p3: blind play of a Cat card wastes it; drawing EK auto-defuses and clears blind after placing
    cu.state.currentPlayerId = 'p3';
    cu.state.players[2]!.turnsRemaining = 1;
    cu.state.players[2]!.hand = [{ id: 'cat-w', type: 'cat_tacocat' }, { id: 'def-p3', type: 'defuse' }];
    const wasted = applyCommand(cu.state, { type: 'PLAY_CARDS', playerId: 'p3', cardIds: ['cat-w'] }, ctx);
    expect(wasted.ok).toBe(true);
    if (!wasted.ok) return;
    expect(wasted.events.some((e) => e.type === 'blind:wasted')).toBe(true);
    expect(wasted.state.players[2]!.blind).toBe(true);

    wasted.state.deck.unshift({ id: 'ek-blind', type: 'exploding_kitten' });
    const drewBomb = applyCommand(wasted.state, { type: 'DRAW', playerId: 'p3' }, ctx);
    expect(drewBomb.ok).toBe(true);
    if (!drewBomb.ok) return;
    expect(drewBomb.state.awaiting?.kind).toBe('defuse_place');
    const placed = applyCommand(drewBomb.state, { type: 'PLACE_KITTEN', playerId: 'p3', index: 0 }, ctx);
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.state.players[2]!.blind).toBe(false);
  });
});
