import type { CardType } from '@ek/engine';
import { cardDef } from '@ek/engine';

export const CARD_BACK_IMAGE = '/assets/cards/backs/card-back-01.png';

const CARD_IMAGES: Record<CardType, readonly string[]> = {
  exploding_kitten: [
    '/assets/cards/exploding-kitten/exploding-kitten-01.png',
    '/assets/cards/exploding-kitten/exploding-kitten-02.png',
    '/assets/cards/exploding-kitten/exploding-kitten-03.png',
    '/assets/cards/exploding-kitten/exploding-kitten-04.png',
  ],
  defuse: [
    '/assets/cards/defuse/defuse-01.png',
    '/assets/cards/defuse/defuse-02.png',
    '/assets/cards/defuse/defuse-03.png',
    '/assets/cards/defuse/defuse-04.png',
    '/assets/cards/defuse/defuse-05.png',
    '/assets/cards/defuse/defuse-06.png',
  ],
  nope: [
    '/assets/cards/nope/nope-01.png',
    '/assets/cards/nope/nope-02.png',
    '/assets/cards/nope/nope-03.png',
    '/assets/cards/nope/nope-04.png',
    '/assets/cards/nope/nope-05.png',
  ],
  see_the_future: [
    '/assets/cards/see-the-future/see-the-future-01.png',
    '/assets/cards/see-the-future/see-the-future-02.png',
    '/assets/cards/see-the-future/see-the-future-03.png',
    '/assets/cards/see-the-future/see-the-future-04.png',
    '/assets/cards/see-the-future/see-the-future-05.png',
  ],
  skip: [
    '/assets/cards/skip/skip-01.png',
    '/assets/cards/skip/skip-02.png',
    '/assets/cards/skip/skip-03.png',
    '/assets/cards/skip/skip-04.png',
  ],
  attack: [
    '/assets/cards/attack/attack-01.png',
    '/assets/cards/attack/attack-02.png',
    '/assets/cards/attack/attack-03.png',
    '/assets/cards/attack/attack-04.png',
  ],
  shuffle: [
    '/assets/cards/shuffle/shuffle-01.png',
    '/assets/cards/shuffle/shuffle-02.png',
    '/assets/cards/shuffle/shuffle-03.png',
    '/assets/cards/shuffle/shuffle-04.png',
  ],
  favor: [
    '/assets/cards/favor/favor-01.png',
    '/assets/cards/favor/favor-02.png',
    '/assets/cards/favor/favor-03.png',
    '/assets/cards/favor/favor-04.png',
  ],
  cat_tacocat: ['/assets/cards/cats/cat-card-tacocat-01.png'],
  cat_cattermelon: ['/assets/cards/cats/cat-card-cattermelon-01.png'],
  cat_hairy_potato_cat: ['/assets/cards/cats/cat-card-hairy-potato-cat-01.png'],
  cat_rainbow_ralphing_cat: ['/assets/cards/cats/cat-card-rainbow-ralphing-cat-01.png'],
  cat_beard_cat: ['/assets/cards/cats/cat-card-beard-cat-01.png'],
  // Imploding Kittens expansion (20 unique artworks, shared Original card back)
  imploding_kitten: [
    '/assets/expansions/imploding/imploding-kitten/imploding-kitten-01.png',
  ],
  reverse: [
    '/assets/expansions/imploding/reverse/reverse-01.png',
    '/assets/expansions/imploding/reverse/reverse-02.png',
    '/assets/expansions/imploding/reverse/reverse-03.png',
    '/assets/expansions/imploding/reverse/reverse-04.png',
  ],
  draw_from_bottom: [
    '/assets/expansions/imploding/draw-from-bottom/draw-from-bottom-01.png',
    '/assets/expansions/imploding/draw-from-bottom/draw-from-bottom-02.png',
    '/assets/expansions/imploding/draw-from-bottom/draw-from-bottom-03.png',
    '/assets/expansions/imploding/draw-from-bottom/draw-from-bottom-04.png',
  ],
  alter_the_future: [
    '/assets/expansions/imploding/alter-the-future/alter-the-future-01.png',
    '/assets/expansions/imploding/alter-the-future/alter-the-future-02.png',
    '/assets/expansions/imploding/alter-the-future/alter-the-future-03.png',
    '/assets/expansions/imploding/alter-the-future/alter-the-future-04.png',
  ],
  feral_cat: [
    '/assets/expansions/imploding/feral-cat/feral-cat-01.png',
    '/assets/expansions/imploding/feral-cat/feral-cat-02.png',
    '/assets/expansions/imploding/feral-cat/feral-cat-03.png',
    '/assets/expansions/imploding/feral-cat/feral-cat-04.png',
  ],
  targeted_attack: [
    '/assets/expansions/imploding/targeted-attack/targeted-attack-01.png',
    '/assets/expansions/imploding/targeted-attack/targeted-attack-02.png',
    '/assets/expansions/imploding/targeted-attack/targeted-attack-03.png',
  ],
};

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministically selects an artwork variant for a card instance, or null if using styled fallback. */
export function cardImage(type: CardType, cardId?: string): string | null {
  const list = CARD_IMAGES[type];
  if (!list || list.length === 0) return null;
  if (!cardId || list.length === 1) return list[0]!;
  return list[hashString(cardId) % list.length]!;
}

export function cardName(type: CardType): string {
  return cardDef(type).nameVn;
}

export function cardNames(types: readonly CardType[]): string {
  return types.map(cardName).join(' + ');
}

/** Concise Vietnamese label for played cards/combos (e.g. "2 lá Tacocat", "3 lá Nhờ Vả", "Combo 5 lá"). */
export function formatPlayedLabel(effectKind: string, types: readonly CardType[]): string {
  const first = types[0];
  if (effectKind === 'pair' && first) return `2 lá ${cardName(first)}`;
  if (effectKind === 'triple' && first) return `3 lá ${cardName(first)}`;
  if (effectKind === 'five') return 'Combo 5 lá';
  return first ? cardName(first) : cardNames(types);
}
