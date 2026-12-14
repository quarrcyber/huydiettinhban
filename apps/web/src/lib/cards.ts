import type { CardType, EditionId } from '@ek/engine';
import { activeCardTypes, cardDef } from '@ek/engine';

export const CARD_BACK_IMAGE = '/assets/cards/backs/card-back-01.webp';

const CARD_IMAGES: Record<CardType, readonly string[]> = {
  exploding_kitten: [
    '/assets/cards/exploding-kitten/exploding-kitten-01.webp',
    '/assets/cards/exploding-kitten/exploding-kitten-02.webp',
    '/assets/cards/exploding-kitten/exploding-kitten-03.webp',
    '/assets/cards/exploding-kitten/exploding-kitten-04.webp',
    '/assets/expansions/streaking/exploding-kitten/exploding-kitten-01.webp',
  ],
  defuse: [
    '/assets/cards/defuse/defuse-01.webp',
    '/assets/cards/defuse/defuse-02.webp',
    '/assets/cards/defuse/defuse-03.webp',
    '/assets/cards/defuse/defuse-04.webp',
    '/assets/cards/defuse/defuse-05.webp',
    '/assets/cards/defuse/defuse-06.webp',
  ],
  nope: [
    '/assets/cards/nope/nope-01.webp',
    '/assets/cards/nope/nope-02.webp',
    '/assets/cards/nope/nope-03.webp',
    '/assets/cards/nope/nope-04.webp',
    '/assets/cards/nope/nope-05.webp',
  ],
  see_the_future: [
    '/assets/cards/see-the-future/see-the-future-01.webp',
    '/assets/cards/see-the-future/see-the-future-02.webp',
    '/assets/cards/see-the-future/see-the-future-03.webp',
    '/assets/cards/see-the-future/see-the-future-04.webp',
    '/assets/cards/see-the-future/see-the-future-05.webp',
  ],
  skip: [
    '/assets/cards/skip/skip-01.webp',
    '/assets/cards/skip/skip-02.webp',
    '/assets/cards/skip/skip-03.webp',
    '/assets/cards/skip/skip-04.webp',
  ],
  attack: [
    '/assets/cards/attack/attack-01.webp',
    '/assets/cards/attack/attack-02.webp',
    '/assets/cards/attack/attack-03.webp',
    '/assets/cards/attack/attack-04.webp',
  ],
  shuffle: [
    '/assets/cards/shuffle/shuffle-01.webp',
    '/assets/cards/shuffle/shuffle-02.webp',
    '/assets/cards/shuffle/shuffle-03.webp',
    '/assets/cards/shuffle/shuffle-04.webp',
  ],
  favor: [
    '/assets/cards/favor/favor-01.webp',
    '/assets/cards/favor/favor-02.webp',
    '/assets/cards/favor/favor-03.webp',
    '/assets/cards/favor/favor-04.webp',
  ],
  cat_tacocat: ['/assets/cards/cats/cat-card-tacocat-01.webp'],
  cat_cattermelon: ['/assets/cards/cats/cat-card-cattermelon-01.webp'],
  cat_hairy_potato_cat: ['/assets/cards/cats/cat-card-hairy-potato-cat-01.webp'],
  cat_rainbow_ralphing_cat: ['/assets/cards/cats/cat-card-rainbow-ralphing-cat-01.webp'],
  cat_beard_cat: ['/assets/cards/cats/cat-card-beard-cat-01.webp'],
  // Imploding Kittens expansion (20 unique artworks, shared Original card back)
  imploding_kitten: [
    '/assets/expansions/imploding/imploding-kitten/imploding-kitten-01.webp',
  ],
  reverse: [
    '/assets/expansions/imploding/reverse/reverse-01.webp',
    '/assets/expansions/imploding/reverse/reverse-02.webp',
    '/assets/expansions/imploding/reverse/reverse-03.webp',
    '/assets/expansions/imploding/reverse/reverse-04.webp',
  ],
  draw_from_bottom: [
    '/assets/expansions/imploding/draw-from-bottom/draw-from-bottom-01.webp',
    '/assets/expansions/imploding/draw-from-bottom/draw-from-bottom-02.webp',
    '/assets/expansions/imploding/draw-from-bottom/draw-from-bottom-03.webp',
    '/assets/expansions/imploding/draw-from-bottom/draw-from-bottom-04.webp',
  ],
  alter_the_future: [
    '/assets/expansions/imploding/alter-the-future/alter-the-future-01.webp',
    '/assets/expansions/imploding/alter-the-future/alter-the-future-02.webp',
    '/assets/expansions/imploding/alter-the-future/alter-the-future-03.webp',
    '/assets/expansions/imploding/alter-the-future/alter-the-future-04.webp',
  ],
  feral_cat: [
    '/assets/expansions/imploding/feral-cat/feral-cat-01.webp',
    '/assets/expansions/imploding/feral-cat/feral-cat-02.webp',
    '/assets/expansions/imploding/feral-cat/feral-cat-03.webp',
    '/assets/expansions/imploding/feral-cat/feral-cat-04.webp',
  ],
  targeted_attack: [
    '/assets/expansions/imploding/targeted-attack/targeted-attack-01.webp',
    '/assets/expansions/imploding/targeted-attack/targeted-attack-02.webp',
    '/assets/expansions/imploding/targeted-attack/targeted-attack-03.webp',
  ],
  // Streaking Kittens expansion (15 unique artworks, shared Original card back)
  streaking_kitten: [
    '/assets/expansions/streaking/streaking-kitten/streaking-kitten-01.webp',
  ],
  super_skip: [
    '/assets/expansions/streaking/super-skip/super-skip-01.webp',
  ],
  see_the_future_5x: [
    '/assets/expansions/streaking/see-the-future-5x/see-the-future-5x-01.webp',
  ],
  alter_the_future_5x: [
    '/assets/expansions/streaking/alter-the-future-5x/alter-the-future-5x-01.webp',
  ],
  swap_top_and_bottom: [
    '/assets/expansions/streaking/swap-top-and-bottom/swap-top-and-bottom-01.webp',
    '/assets/expansions/streaking/swap-top-and-bottom/swap-top-and-bottom-02.webp',
    '/assets/expansions/streaking/swap-top-and-bottom/swap-top-and-bottom-03.webp',
  ],
  garbage_collection: [
    '/assets/expansions/streaking/garbage-collection/garbage-collection-01.webp',
  ],
  catomic_bomb: [
    '/assets/expansions/streaking/catomic-bomb/catomic-bomb-01.webp',
  ],
  mark: [
    '/assets/expansions/streaking/mark/mark-01.webp',
    '/assets/expansions/streaking/mark/mark-02.webp',
    '/assets/expansions/streaking/mark/mark-03.webp',
  ],
  curse_of_the_cat_butt: [
    '/assets/expansions/streaking/curse-of-the-cat-butt/curse-of-the-cat-butt-01.webp',
    '/assets/expansions/streaking/curse-of-the-cat-butt/curse-of-the-cat-butt-02.webp',
  ],
};

const preloadedUrls = new Set<string>();

/** Warm up browser image cache for the active editions while players wait in the Lobby. */
export function preloadDeckImages(editions: readonly EditionId[]): void {
  const urls = new Set<string>([CARD_BACK_IMAGE, '/assets/ui/table-bg.webp']);
  for (const type of activeCardTypes(editions)) {
    for (const url of CARD_IMAGES[type] ?? []) urls.add(url);
  }
  for (const url of urls) {
    if (preloadedUrls.has(url)) continue;
    preloadedUrls.add(url);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}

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
