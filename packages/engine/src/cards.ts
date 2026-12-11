import type { CardType } from './types.js';

export interface CardDefinition {
  type: CardType;
  nameVn: string;
  nameEn: string;
  /** Icon key; the client maps it to an emoji/glyph. No licensed artwork required. */
  icon: string;
  /** Copies per 56-card deck. */
  count: number;
  nopeable: boolean;
  playableAlone: boolean;
  description: string;
}

export const CARD_DEFINITIONS: readonly CardDefinition[] = [
  {
    type: 'exploding_kitten',
    nameVn: 'Mèo Nổ',
    nameEn: 'Exploding Kitten',
    icon: 'bomb',
    count: 4,
    nopeable: false,
    playableAlone: false,
    description: 'Lật ra ngay khi bốc. Có Defuse thì đặt lại vào chồng bài, không có thì bị loại.',
  },
  {
    type: 'defuse',
    nameVn: 'Gỡ Bom',
    nameEn: 'Defuse',
    icon: 'defuse',
    count: 6,
    nopeable: false,
    playableAlone: false,
    description: 'Chỉ đánh được khi vừa bốc phải Mèo Nổ. Đặt Mèo Nổ lại vào vị trí bí mật.',
  },
  {
    type: 'nope',
    nameVn: 'Nope',
    nameEn: 'Nope',
    icon: 'nope',
    count: 5,
    nopeable: true,
    playableAlone: false,
    description: 'Hủy hành động đang chờ. Đánh được ngoài lượt. Nope được một lá Nope khác.',
  },
  {
    type: 'see_the_future',
    nameVn: 'Nhìn Tương Lai',
    nameEn: 'See the Future',
    icon: 'see_the_future',
    count: 5,
    nopeable: true,
    playableAlone: true,
    description: 'Bí mật xem tối đa 3 lá trên cùng chồng bài.',
  },
  {
    type: 'skip',
    nameVn: 'Bỏ Lượt',
    nameEn: 'Skip',
    icon: 'skip',
    count: 4,
    nopeable: true,
    playableAlone: true,
    description: 'Kết thúc 1 lượt mà không phải bốc bài.',
  },
  {
    type: 'attack',
    nameVn: 'Tấn Công',
    nameEn: 'Attack',
    icon: 'attack',
    count: 4,
    nopeable: true,
    playableAlone: true,
    description: 'Kết thúc lượt của bạn, người kế tiếp phải đi 2 lượt (nếu đang bị Attack thì cộng dồn số lượt còn lại + 2).',
  },
  {
    type: 'shuffle',
    nameVn: 'Xào Bài',
    nameEn: 'Shuffle',
    icon: 'shuffle',
    count: 4,
    nopeable: true,
    playableAlone: true,
    description: 'Xào ngẫu nhiên chồng bài.',
  },
  {
    type: 'favor',
    nameVn: 'Nhờ Vả',
    nameEn: 'Favor',
    icon: 'favor',
    count: 4,
    nopeable: true,
    playableAlone: true,
    description: 'Một người khác tự chọn 1 lá trên tay đưa cho bạn.',
  },
  {
    type: 'cat_tacocat',
    nameVn: 'Tacocat',
    nameEn: 'Tacocat',
    icon: 'tacocat',
    count: 4,
    nopeable: false,
    playableAlone: false,
    description: 'Lá mèo. Chỉ dùng trong combo: Đôi, Bộ 3, Bộ 5.',
  },
  {
    type: 'cat_cattermelon',
    nameVn: 'Cattermelon',
    nameEn: 'Cattermelon',
    icon: 'cattermelon',
    count: 4,
    nopeable: false,
    playableAlone: false,
    description: 'Lá mèo. Chỉ dùng trong combo: Đôi, Bộ 3, Bộ 5.',
  },
  {
    type: 'cat_hairy_potato_cat',
    nameVn: 'Mèo Khoai Tây Nhiều Lông',
    nameEn: 'Hairy Potato Cat',
    icon: 'hairy_potato_cat',
    count: 4,
    nopeable: false,
    playableAlone: false,
    description: 'Lá mèo. Chỉ dùng trong combo: Đôi, Bộ 3, Bộ 5.',
  },
  {
    type: 'cat_rainbow_ralphing_cat',
    nameVn: 'Mèo Nôn Cầu Vồng',
    nameEn: 'Rainbow-Ralphing Cat',
    icon: 'rainbow_ralphing_cat',
    count: 4,
    nopeable: false,
    playableAlone: false,
    description: 'Lá mèo. Chỉ dùng trong combo: Đôi, Bộ 3, Bộ 5.',
  },
  {
    type: 'cat_beard_cat',
    nameVn: 'Mèo Có Râu',
    nameEn: 'Beard Cat',
    icon: 'beard_cat',
    count: 4,
    nopeable: false,
    playableAlone: false,
    description: 'Lá mèo. Chỉ dùng trong combo: Đôi, Bộ 3, Bộ 5.',
  },
] as const;

const BY_TYPE = new Map<CardType, CardDefinition>(CARD_DEFINITIONS.map((d) => [d.type, d]));

export function cardDef(type: CardType): CardDefinition {
  const def = BY_TYPE.get(type);
  if (!def) throw new Error(`Unknown card type: ${type}`);
  return def;
}

export function isCat(type: CardType): boolean {
  return type.startsWith('cat_');
}

/** Only Cat cards and Favor are eligible for Pair, Triple, and Five-different combos. */
export function isComboEligible(type: CardType): boolean {
  return isCat(type) || type === 'favor';
}

export function isNopeable(type: CardType): boolean {
  return cardDef(type).nopeable;
}

export function playableAlone(type: CardType): boolean {
  return cardDef(type).playableAlone;
}

export const ALL_CARD_TYPES: readonly CardType[] = CARD_DEFINITIONS.map((d) => d.type);

export const CAT_TYPES: readonly CardType[] = CARD_DEFINITIONS.filter((d) => isCat(d.type)).map(
  (d) => d.type,
);
