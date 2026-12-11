import type { CardType, HistoryEntry } from '@ek/engine';
import { cardName, formatPlayedLabel } from './cards';

type NameOf = (id: unknown) => string;

const EFFECT_LABEL: Record<string, string> = {
  attack: 'Tấn Công',
  skip: 'Bỏ Lượt',
  shuffle: 'Xào Bài',
  see_the_future: 'Nhìn Tương Lai',
  favor: 'Nhờ Vả',
  pair: 'Đôi',
  triple: 'Bộ 3',
  five: 'Bộ 5 khác nhau',
};

export function effectLabel(kind: string): string {
  return EFFECT_LABEL[kind] ?? kind;
}

/** Turns a public history entry into one Vietnamese line. Returns null for entries not worth showing. */
export function formatHistory(h: HistoryEntry, nameOf: NameOf): string | null {
  const p = h.payload;
  switch (h.type) {
    case 'turn:started':
      return p.turnsRemaining === 2
        ? `Lượt của ${nameOf(p.playerId)} (phải đi 2 lượt)`
        : `Lượt của ${nameOf(p.playerId)}`;
    case 'turn:continues':
      return `${nameOf(p.playerId)} còn ${String(p.turnsRemaining)} lượt`;
    case 'cards:played': {
      const target = p.targetId ? ` vào ${nameOf(p.targetId)}` : '';
      const label = formatPlayedLabel(String(p.effectKind ?? ''), p.cardTypes as CardType[]);
      return `${nameOf(p.actorId)} đánh ${label}${target}`;
    }
    case 'nope:played':
      return (p.totalNopes as number) % 2 === 1
        ? `${nameOf(p.actorId)}: NOPE!`
        : `${nameOf(p.actorId)}: YUP! (Nope lại)`;
    case 'action:cancelled':
      return `${effectLabel(String(p.effectKind))} của ${nameOf(p.actorId)} bị hủy`;
    case 'effect:attack':
      return `${nameOf(p.actorId)} tấn công người kế tiếp`;
    case 'effect:skip':
      return `${nameOf(p.actorId)} bỏ lượt`;
    case 'effect:shuffle':
      return `Chồng bài đã được xào`;
    case 'effect:future':
      return `${nameOf(p.actorId)} nhìn 3 lá trên cùng`;
    case 'effect:favor':
      return `${nameOf(p.targetId)} phải đưa 1 lá cho ${nameOf(p.actorId)}`;
    case 'favor:given':
      return `${nameOf(p.fromId)} đã đưa 1 lá cho ${nameOf(p.toId)}`;
    case 'effect:pair_prompt':
      return `${nameOf(p.actorId)} đang chọn 1 lá úp của ${nameOf(p.targetId)}`;
    case 'effect:pair':
      return `${nameOf(p.actorId)} rút 1 lá của ${nameOf(p.targetId)}`;
    case 'effect:triple_prompt':
      return `${nameOf(p.actorId)} gọi tên ${cardName(p.namedType as CardType)} của ${nameOf(p.targetId)}`;
    case 'effect:triple':
      return `${nameOf(p.actorId)} lấy được ${cardName(p.namedType as CardType)} của ${nameOf(p.targetId)}`;
    case 'effect:triple_miss':
      return `${nameOf(p.targetId)} không có ${cardName(p.namedType as CardType)}`;
    case 'effect:triple_miss_random':
      return `${nameOf(p.targetId)} không có ${cardName(p.namedType as CardType)} — ${nameOf(p.actorId)} lấy ngẫu nhiên 1 lá`;
    case 'effect:five':
      return `${nameOf(p.actorId)} đang chọn 1 lá từ chồng bỏ`;
    case 'discard:taken':
      return `${nameOf(p.playerId)} lấy ${cardName(p.cardType as CardType)} từ chồng bỏ`;
    case 'effect:fizzled':
      return `${effectLabel(String(p.kind))} không có tác dụng`;
    case 'card:drawn_public':
      return `${nameOf(p.playerId)} bốc 1 lá`;
    case 'kitten:drawn':
      return `${nameOf(p.playerId)} bốc phải MÈO NỔ!`;
    case 'defuse:played':
      return `${nameOf(p.actorId)} gỡ bom thành công`;
    case 'kitten:placed':
      return `${nameOf(p.playerId)} nhét Mèo Nổ lại vào chồng bài`;
    case 'turn:timeout':
      return p.eliminated
        ? `${nameOf(p.playerId)} hết giờ ${String(p.count)}/${String(p.limit)} lượt liên tiếp`
        : `${nameOf(p.playerId)} hết giờ (${String(p.count)}/${String(p.limit)}) — tự động bốc bài`;
    case 'player:eliminated':
      return p.reason === 'left'
        ? `${nameOf(p.playerId)} rời trận`
        : p.reason === 'afk'
          ? `${nameOf(p.playerId)} bị loại do hết giờ 3 lượt liên tiếp!`
          : `${nameOf(p.playerId)} đã nổ tung!`;
    case 'game:over':
      return p.winnerId ? `${nameOf(p.winnerId)} chiến thắng!` : 'Ván đấu kết thúc';
    default:
      return null;
  }
}
