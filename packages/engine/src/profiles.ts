import type { EditionId, ProfileId } from './types.js';

/**
 * Rule profiles:
 * - 2–5 players: 1 Original deck (56 cards), 7 dealt + 1 Defuse = 8 cards/player, up to 2 spare Defuses in deck.
 * - 6–9 players: 2 Original decks combined (112 cards), 7 dealt + 1 Defuse = 8 cards/player, up to 4 spare Defuses in deck.
 */
export interface RuleProfile {
  id: ProfileId;
  label: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  /** How many 56-card decks are combined. */
  decks: number;
  /** Extra Exploding Kittens on top of `decks * 4`. */
  extraKittens: number;
  isHouseRule: boolean;
  initialHandSize: number;
  defusePerPlayer: number;
  /** Original edition: a second Attack does NOT stack. */
  attackStacking: boolean;
  /** Max spare Defuses shuffled back into the draw pile (remaining spares are set aside). */
  spareDefuseCap: number | null;
}

export const RULE_PROFILES: Record<ProfileId, RuleProfile> = {
  'original-1deck': {
    id: 'original-1deck',
    label: 'Original (1 bộ · 2–5 người)',
    description: '1 bộ Original 56 lá. Mỗi người 7 lá + 1 Defuse (8 lá), tối đa 2 Defuse thừa vào bộ.',
    minPlayers: 2,
    maxPlayers: 5,
    decks: 1,
    extraKittens: 0,
    isHouseRule: false,
    initialHandSize: 7,
    defusePerPlayer: 1,
    attackStacking: true,
    spareDefuseCap: 2,
  },
  'original-2deck': {
    id: 'original-2deck',
    label: 'Kết hợp 2 bộ Original (6–9 người)',
    description: 'Kết hợp 2 bộ Original (112 lá) cho 6–9 người. Mỗi người 7 lá + 1 Defuse (8 lá).',
    minPlayers: 6,
    maxPlayers: 9,
    decks: 2,
    extraKittens: 0,
    isHouseRule: false,
    initialHandSize: 7,
    defusePerPlayer: 1,
    attackStacking: true,
    spareDefuseCap: 4,
  },
};

export const PROFILE_IDS: readonly ProfileId[] = ['original-1deck', 'original-2deck'] as const;

export function getProfile(id: ProfileId): RuleProfile {
  const profile = RULE_PROFILES[id];
  if (!profile) throw new Error(`Unknown rule profile: ${id}`);
  return profile;
}

/** Picks the profile for a player count + active editions (Imploding raises caps to 6 / 10). */
export function profileForPlayers(count: number, editions: readonly EditionId[] = ['original']): ProfileId | null {
  const hasImploding = editions.includes('imploding');
  if (hasImploding) {
    if (count >= 2 && count <= 6) return 'original-1deck';
    if (count >= 7 && count <= 10) return 'original-2deck';
    return null;
  }
  for (const id of PROFILE_IDS) {
    const p = RULE_PROFILES[id];
    if (count >= p.minPlayers && count <= p.maxPlayers) return id;
  }
  return null;
}

/** Picks the profile that matches a player count for Original Edition (2–5: 1 deck, 6–9: 2 decks). */
export function profileForPlayerCount(count: number): ProfileId | null {
  return profileForPlayers(count, ['original']);
}

export function maxPlayersForEditions(editions: readonly EditionId[]): number {
  return editions.includes('imploding') ? 10 : 9;
}
