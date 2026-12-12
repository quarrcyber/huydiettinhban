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

const OPTS = { nopeWindowMs: 4000, responseTimeoutMs: 50_000, turnTimeoutMs: 60_000, shuffleTimeoutMs: 10_000 };

function makeCtx(seed = 1, now = 1000): EngineCtx {
  let seq = 0;
  return { rng: seededRng(seed), now, options: OPTS, newId: () => `imp-${seed}-${++seq}` };
}

function makePlayers(n: number) {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i }));
}

function resolveNope(state: GameState, ctx: EngineCtx): GameState {
  const t = (state.reaction?.endsAt ?? ctx.now) + 1;
  const r = applyCommand(state, { type: 'TICK', now: t }, { ...ctx, now: t });
  if (!r.ok) throw new Error(r.error.code);
  return r.state;
}

describe('Imploding Kittens expansion plugin', () => {
  it('supports 6 players on 1 deck + Imploding and 10 players on 2 decks + Imploding with n-1 bombs', () => {
    for (const [n, expectedProfile] of [
      [6, 'original-1deck'],
      [10, 'original-2deck'],
    ] as const) {
      const profileId = profileForPlayers(n, ['original', 'imploding']);
      expect(profileId).toBe(expectedProfile);
      const { state } = setupGame(
        { gameId: `g-${n}`, profileId: profileId!, editions: ['original', 'imploding'], players: makePlayers(n) },
        makeCtx(n),
      );
      const ik = state.deck.filter((c) => c.type === 'imploding_kitten');
      const ek = state.deck.filter((c) => c.type === 'exploding_kitten');
      expect(ik).toHaveLength(1);
      expect(ik[0]!.faceUp).toBe(false);
      expect(ek).toHaveLength(n - 2);
      expect(state.players.every((p) => p.hand.length === 8)).toBe(true);
    }
  });

  it('Imploding Kitten: face-down reveals & re-inserts face-up without Defuse; face-up explodes ignoring Defuse', () => {
    const ctx = makeCtx(2);
    const { state: base } = setupGame(
      { gameId: 'g-ik', profileId: 'original-1deck', editions: ['original', 'imploding'], players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    base.deck.unshift({ id: 'ik-top', type: 'imploding_kitten', faceUp: false });

    // First draw (face-down): does NOT consume p1's Defuse, prompts imploding_place
    const defuseBefore = base.players[0]!.hand.filter((c) => c.type === 'defuse').length;
    const d1 = applyCommand(base, { type: 'DRAW', playerId: 'p1' }, ctx);
    expect(d1.ok).toBe(true);
    if (!d1.ok) return;
    expect(d1.state.awaiting?.kind).toBe('imploding_place');
    expect(d1.state.players[0]!.hand.filter((c) => c.type === 'defuse').length).toBe(defuseBefore);

    // p1 places it back at index 0 (top) -> now publicly visible face-up in PlayerView!
    const placed = applyCommand(d1.state, { type: 'PLACE_KITTEN', playerId: 'p1', index: 0 }, ctx);
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.state.deck[0]!.faceUp).toBe(true);
    const viewP3 = projectState(placed.state, 'p3');
    expect(viewP3.topDeckCard?.type).toBe('imploding_kitten');
    expect(viewP3.topDeckCard?.faceUp).toBe(true);

    // Second draw by p2 (even though p2 holds a Defuse) -> explodes immediately!
    expect(placed.state.currentPlayerId).toBe('p2');
    expect(placed.state.players[1]!.hand.some((c) => c.type === 'defuse')).toBe(true);
    const d2 = applyCommand(placed.state, { type: 'DRAW', playerId: 'p2' }, ctx);
    expect(d2.ok).toBe(true);
    if (!d2.ok) return;
    expect(d2.state.players[1]!.alive).toBe(false);
    expect(d2.events.some((e) => e.type === 'imploding:exploded')).toBe(true);
  });

  it('Reverse flips direction and only ends 1 turn; Draw From Bottom pops bottom card; Alter the Future reorders top 3', () => {
    const ctx = makeCtx(3);
    const { state: base } = setupGame(
      { gameId: 'g-rev', profileId: 'original-1deck', editions: ['original', 'imploding'], players: makePlayers(3), firstPlayerId: 'p1' },
      ctx,
    );
    base.players[0]!.hand.push({ id: 'rev-1', type: 'reverse' });
    base.players[2]!.hand.push({ id: 'alt-1', type: 'alter_the_future' }, { id: 'bot-1', type: 'draw_from_bottom' });

    // p1 plays Reverse -> direction becomes -1, turn moves to p3 (CCW from p1)
    const r1 = applyCommand(base, { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['rev-1'] }, ctx);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const afterRev = resolveNope(r1.state, ctx);
    expect(afterRev.direction).toBe(-1);
    expect(afterRev.currentPlayerId).toBe('p3');

    // p3 plays Alter the Future -> reorders top 3 in reverse order
    const top3Before = afterRev.deck.slice(0, 3).map((c) => c.id);
    const a1 = applyCommand(afterRev, { type: 'PLAY_CARDS', playerId: 'p3', cardIds: ['alt-1'] }, ctx);
    expect(a1.ok).toBe(true);
    if (!a1.ok) return;
    const awaitingAlt = resolveNope(a1.state, ctx);
    expect(awaitingAlt.awaiting?.kind).toBe('alter_future');
    const newOrder = top3Before.slice().reverse();
    const altered = applyCommand(awaitingAlt, { type: 'ALTER_FUTURE', playerId: 'p3', order: newOrder }, ctx);
    expect(altered.ok).toBe(true);
    if (!altered.ok) return;
    expect(altered.state.deck.slice(0, 3).map((c) => c.id)).toEqual(newOrder);

    // p3 plays Draw From Bottom -> receives the exact bottom card
    const bottomCard = { id: 'bottom-safe', type: 'cat_tacocat' as const };
    altered.state.deck.push(bottomCard);
    const b1 = applyCommand(altered.state, { type: 'PLAY_CARDS', playerId: 'p3', cardIds: ['bot-1'] }, ctx);
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    const afterBot = resolveNope(b1.state, ctx);
    expect(afterBot.players[2]!.hand.some((c) => c.id === 'bottom-safe')).toBe(true);
    // Turn continues CCW from p3 -> p2
    expect(afterBot.currentPlayerId).toBe('p2');
  });

  it('Feral Cat pairs with Cat cards only (NOT Favor) and Targeted Attack jumps to chosen player with stacking', () => {
    const ctx = makeCtx(4);
    const { state: base } = setupGame(
      { gameId: 'g-feral', profileId: 'original-1deck', editions: ['original', 'imploding'], players: makePlayers(4), firstPlayerId: 'p1' },
      ctx,
    );
    base.players[0]!.hand.push(
      { id: 'fc-1', type: 'feral_cat' },
      { id: 'cat-1', type: 'cat_tacocat' },
      { id: 'fav-1', type: 'favor' },
      { id: 'ta-1', type: 'targeted_attack' },
    );

    // Feral Cat + Favor must be rejected (I3)
    const badCombo = applyCommand(
      base,
      { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['fc-1', 'fav-1'], targetId: 'p2' },
      ctx,
    );
    expect(badCombo.ok).toBe(false);

    // Feral Cat + Tacocat is a valid Pair
    const goodCombo = applyCommand(
      base,
      { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['fc-1', 'cat-1'], targetId: 'p2' },
      ctx,
    );
    expect(goodCombo.ok).toBe(true);

    // Targeted Attack cannot target self (I4), can jump directly to p3 with 2 turns
    const selfTa = applyCommand(
      base,
      { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['ta-1'], targetId: 'p1' },
      ctx,
    );
    expect(selfTa.ok).toBe(false);

    const ta = applyCommand(
      base,
      { type: 'PLAY_CARDS', playerId: 'p1', cardIds: ['ta-1'], targetId: 'p3' },
      ctx,
    );
    expect(ta.ok).toBe(true);
    if (!ta.ok) return;
    const afterTa = resolveNope(ta.state, ctx);
    expect(afterTa.currentPlayerId).toBe('p3');
    expect(afterTa.players[2]!.turnsRemaining).toBe(2);
    expect(afterTa.players[2]!.underAttack).toBe(true);
  });
});
