import type { CardType, EditionId } from './types.js';

export interface CardDefinition {
  type: CardType;
  nameVn: string;
  nameEn: string;
  /** Which edition/expansion this card belongs to. */
  expansion?: EditionId;
  /** Icon key; the client maps it to an emoji/glyph. No licensed artwork required. */
  icon: string;
  /** Copies per deck / expansion pack. */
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
  // ---- Imploding Kittens Expansion (20 cards; only active when 'imploding' is selected) ----
  {
    type: 'imploding_kitten',
    nameVn: 'Mèo Nổ Đảo Ngược',
    nameEn: 'Imploding Kitten',
    expansion: 'imploding',
    icon: 'imploding_kitten',
    count: 1,
    nopeable: false,
    playableAlone: false,
    description: 'Rút lúc úp: lật ngửa và nhét lại chồng rút (không tốn Defuse). Rút lúc ngửa: nổ ngay, không thể Defuse hay Nope.',
  },
  {
    type: 'reverse',
    nameVn: 'Đảo Chiều',
    nameEn: 'Reverse',
    expansion: 'imploding',
    icon: 'reverse',
    count: 4,
    nopeable: true,
    playableAlone: true,
    description: 'Đảo ngược chiều đánh của bàn và kết thúc 1 lượt không cần bốc bài.',
  },
  {
    type: 'draw_from_bottom',
    nameVn: 'Bốc Từ Đáy',
    nameEn: 'Draw From the Bottom',
    expansion: 'imploding',
    icon: 'draw_from_bottom',
    count: 4,
    nopeable: true,
    playableAlone: true,
    description: 'Kết thúc lượt bằng cách rút lá ở đáy chồng bài thay vì trên đỉnh.',
  },
  {
    type: 'alter_the_future',
    nameVn: 'Thay Đổi Tương Lai',
    nameEn: 'Alter the Future (3x)',
    expansion: 'imploding',
    icon: 'alter_the_future',
    count: 4,
    nopeable: true,
    playableAlone: true,
    description: 'Bí mật xem 3 lá trên cùng chồng rút và tự do sắp xếp lại thứ tự.',
  },
  {
    type: 'feral_cat',
    nameVn: 'Mèo Hoang',
    nameEn: 'Feral Cat',
    expansion: 'imploding',
    icon: 'feral_cat',
    count: 4,
    nopeable: false,
    playableAlone: false,
    description: 'Lá Mèo vạn năng: ghép với bất kỳ lá Mèo thường nào để Đôi/Bộ 3 (không ghép lá chức năng).',
  },
  {
    type: 'targeted_attack',
    nameVn: 'Tấn Công Chỉ Định',
    nameEn: 'Targeted Attack (2x)',
    expansion: 'imploding',
    icon: 'targeted_attack',
    count: 3,
    nopeable: true,
    playableAlone: true,
    description: 'Kết thúc lượt và chỉ định 1 người chơi khác đi 2 lượt (cộng dồn nếu đang bị Attack).',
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

export function isFeralCat(type: CardType): boolean {
  return type === 'feral_cat';
}

/** Cat cards + Favor (+ Feral Cat when Imploding is active) are eligible for combos. */
export function isComboEligible(type: CardType): boolean {
  return isCat(type) || type === 'favor' || type === 'feral_cat';
}

/** Returns card types that belong to the active editions (used for Triple naming, etc.). */
export function activeCardTypes(editions: readonly EditionId[]): CardType[] {
  const set = new Set<EditionId>(editions);
  return CARD_DEFINITIONS.filter((d) => set.has(d.expansion ?? 'original')).map((d) => d.type);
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
