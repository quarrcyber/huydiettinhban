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
  reverse: 'Đảo Chiều',
  draw_from_bottom: 'Bốc Từ Đáy',
  alter_the_future: 'Thay Đổi Tương Lai',
  targeted_attack: 'Tấn Công Chỉ Định',
  super_skip: 'Siêu Bỏ Lượt',
  see_the_future_5x: 'Nhìn Tương Lai 5x',
  alter_the_future_5x: 'Thay Đổi Tương Lai 5x',
  swap_top_and_bottom: 'Đổi Đỉnh & Đáy',
  garbage_collection: 'Dọn Rác',
  catomic_bomb: 'Bom Mèo Nguyên Tử',
  mark: 'Đánh Dấu',
  curse_of_the_cat_butt: 'Lời Nguyền Mông Mèo',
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
    case 'effect:targeted_attack':
      return `${nameOf(p.actorId)} tấn công chỉ định ${nameOf(p.targetId)} (${String(p.nextTurns ?? 2)} lượt)`;
    case 'effect:reverse':
      return `${nameOf(p.actorId)} đảo chiều bàn chơi`;
    case 'effect:draw_from_bottom':
      return `${nameOf(p.actorId)} bốc bài từ đáy chồng bài`;
    case 'effect:alter_future_prompt':
      return `${nameOf(p.actorId)} đang sắp xếp ${String(p.count ?? 3)} lá trên cùng…`;
    case 'effect:alter_future':
      return `${nameOf(p.actorId)} đã sắp xếp lại ${String(p.count ?? 3)} lá trên cùng`;
    case 'effect:skip':
      return `${nameOf(p.actorId)} bỏ lượt`;
    case 'effect:super_skip':
      return `${nameOf(p.actorId)} dùng Siêu Bỏ Lượt — thoát toàn bộ lượt!`;
    case 'effect:see_the_future':
      return `${nameOf(p.actorId)} nhìn ${String(p.count ?? 5)} lá trên cùng`;
    case 'effect:swap_top_and_bottom':
      return `${nameOf(p.actorId)} đổi lá trên cùng và dưới cùng chồng bài`;
    case 'effect:garbage_collection':
      return `${nameOf(p.actorId)} kích hoạt Dọn Rác — mọi người chọn 1 lá nhét vào chồng bài!`;
    case 'garbage:gave':
      return `${nameOf(p.playerId)} đã nhét 1 lá vào chồng bài`;
    case 'effect:garbage_done':
      return `Dọn Rác hoàn tất — đã xáo ${String(p.count ?? 0)} lá vào chồng bài`;
    case 'effect:catomic_bomb':
      return `${nameOf(p.actorId)} kích hoạt Bom Mèo Nguyên Tử — gom ${String(p.kittenCount ?? 0)} Mèo Nổ lên ĐỈNH!`;
    case 'effect:mark_prompt':
      return `${nameOf(p.actorId)} đang chọn 1 lá trên tay ${nameOf(p.targetId)} để Đánh Dấu…`;
    case 'effect:mark': {
      const mc = p.card as { type?: CardType } | undefined;
      return `${nameOf(p.actorId)} Đánh Dấu lá ${mc?.type ? cardName(mc.type) : '?'} trên tay ${nameOf(p.targetId)}`;
    }
    case 'effect:curse':
      return `${nameOf(p.actorId)} nguyền ${nameOf(p.targetId)} bị MÙ bài trên tay!`;
    case 'blind:wasted':
      return `${nameOf(p.actorId)} đang bị mù nên bỏ phí lá ${cardName(p.cardType as CardType)}`;
    case 'effect:shuffle_prompt':
      return `${nameOf(p.actorId)} đang chuẩn bị xào chồng bài…`;
    case 'effect:shuffle':
      return p.auto
        ? `Hết 10s — tự động xào chồng bài`
        : `${nameOf(p.actorId)} đã xào chồng bài`;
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
    case 'imploding:drawn_facedown':
      return `${nameOf(p.playerId)} rút phải MÈO NỔ ĐẢO NGƯỢC (úp) — lật ngửa đặt lại!`;
    case 'imploding:placed':
      return p.onTop
        ? `${nameOf(p.playerId)} đặt ngửa Mèo Nổ Đảo Ngược ngay trên ĐỈNH chồng bài!`
        : `${nameOf(p.playerId)} đã đặt ngửa Mèo Nổ Đảo Ngược vào chồng bài`;
    case 'imploding:exploded':
      return `${nameOf(p.playerId)} rút phải MÈO NỔ ĐẢO NGƯỢC đang ngửa — NỔ NGAY!`;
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
          : p.reason === 'imploding'
            ? `${nameOf(p.playerId)} đã nổ tung bởi Mèo Nổ Đảo Ngược!`
            : `${nameOf(p.playerId)} đã nổ tung!`;
    case 'game:over':
      return p.winnerId ? `${nameOf(p.winnerId)} chiến thắng!` : 'Ván đấu kết thúc';
    default:
      return null;
  }
}
