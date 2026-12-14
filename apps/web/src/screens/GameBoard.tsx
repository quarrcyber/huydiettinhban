import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, History, Hourglass, Layers, LogOut, Shuffle, Skull, WifiOff } from 'lucide-react';
import { activeCardTypes, cardDef, isCat, isComboEligible, isFeralCat, type Card, type CardType, type PlayerView } from '@ek/engine';
import type { RoomView } from '@ek/protocol';
import { PlayerAvatar } from '../components/AvatarPicker';
import { CardView } from '../components/CardView';
import { Modal } from '../components/ui';
import { cardName, formatPlayedLabel } from '../lib/cards';
import { formatHistory } from '../lib/history';
import { clearSession } from '../lib/session';
import { secondsLeft, useNow } from '../lib/time';
import { useGame } from '../store';

type Play =
  | { kind: 'single'; needsTarget: boolean; allowEmptyHandTarget?: boolean }
  | { kind: 'pair' }
  | { kind: 'triple' }
  | { kind: 'five' };

function isMatchingCombo(cards: Card[]): boolean {
  if (!cards.every((c) => isComboEligible(c.type))) return false;
  const nonFeral = cards.filter((c) => !isFeralCat(c.type));
  if (nonFeral.length === 0) return true;
  if (nonFeral.length < cards.length && !nonFeral.every((c) => isCat(c.type))) return false;
  return new Set(nonFeral.map((c) => c.type)).size === 1;
}

/** Mirrors the engine's buildEffect so the UI only offers legal plays; the server still decides. */
function classify(cards: Card[], blind = false): Play | null {
  const n = cards.length;
  if (n === 0) return null;
  if (blind) {
    return n === 1 ? { kind: 'single', needsTarget: false } : null;
  }
  const types = new Set(cards.map((c) => c.type));
  if (types.has('exploding_kitten') || types.has('imploding_kitten')) return null;
  if (n === 1) {
    const t = cards[0]!.type;
    return cardDef(t).playableAlone
      ? {
          kind: 'single',
          needsTarget: t === 'favor' || t === 'targeted_attack' || t === 'mark' || t === 'curse_of_the_cat_butt',
          allowEmptyHandTarget: t === 'targeted_attack' || t === 'curse_of_the_cat_butt',
        }
      : null;
  }
  if (n === 2 && isMatchingCombo(cards)) return { kind: 'pair' };
  if (n === 3 && isMatchingCombo(cards)) return { kind: 'triple' };
  if (n === 5 && types.size === 5 && cards.every((c) => isComboEligible(c.type))) return { kind: 'five' };
  return null;
}

const PLAY_LABEL: Record<Play['kind'], string> = { single: 'Đánh', pair: 'Đánh Đôi', triple: 'Đánh Bộ 3', five: 'Đánh Bộ 5' };

export function GameBoard({ room }: { room: RoomView }) {
  const game = room.game!;
  const { command, emit, pingActivity, navigate, disconnect, future, dismissFuture, passedFor, markPassed, targetShuffleSeq, deckShuffleSeq } = useGame();
  const [selected, setSelected] = useState<string[]>([]);
  const [handOrder, setHandOrder] = useState<string[]>([]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const touchDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    active: boolean;
    overId: string | null;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const [step, setStep] = useState<'none' | 'target' | 'name'>('none');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);
  const [spectating, setSpectating] = useState(false);

  const me = game.players.find((p) => p.id === game.youId);
  const alive = me?.alive ?? false;
  const aliveCount = game.players.filter((p) => p.alive).length;
  const canReturnEarly = !alive && aliveCount >= 2;
  const myTurn = game.currentPlayerId === game.youId && game.phase === 'AwaitingAction' && alive;
  const nameOf = (id: unknown) => game.players.find((p) => p.id === id)?.nickname ?? '?';

  // Keep player's custom hand order synced with server hand.
  useEffect(() => {
    const ids = game.yourHand.map((c) => c.id);
    const idSet = new Set(ids);
    setHandOrder((prev) => {
      const kept = prev.filter((id) => idSet.has(id));
      const keptSet = new Set(kept);
      const added = ids.filter((id) => !keptSet.has(id));
      const next = [...kept, ...added];
      if (next.length === prev.length && next.every((v, i) => v === prev[i])) return prev;
      return next;
    });
  }, [game.yourHand]);

  const hand = useMemo(() => {
    const byId = new Map(game.yourHand.map((c) => [c.id, c]));
    const ordered: Card[] = [];
    for (const id of handOrder) {
      const c = byId.get(id);
      if (c) ordered.push(c);
    }
    for (const c of game.yourHand) {
      if (!handOrder.includes(c.id)) ordered.push(c);
    }
    return ordered;
  }, [game.yourHand, handOrder]);

  function shuffleHand() {
    const arr = (handOrder.length ? handOrder : game.yourHand.map((c) => c.id)).slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
    setHandOrder(arr);
    if (arr.length > 0) void emit('game:reorderHand', { cardIds: arr });
  }

  function reorderHand(fromId: string, toId: string) {
    if (fromId === toId) return;
    const arr = (handOrder.length ? handOrder : game.yourHand.map((c) => c.id)).slice();
    const fromIdx = arr.indexOf(fromId);
    const toIdx = arr.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = arr.splice(fromIdx, 1);
    if (!moved) return;
    arr.splice(toIdx, 0, moved);
    setHandOrder(arr);
    void emit('game:reorderHand', { cardIds: arr });
  }

  // Drop selections for cards that left the hand.
  const isBlind = !!me?.blind;
  const selCards = selected.map((id) => hand.find((c) => c.id === id)).filter((c): c is Card => !!c);
  const play = myTurn ? classify(selCards, isBlind) : null;
  const needsTarget = play && (play.kind === 'pair' || play.kind === 'triple' || (play.kind === 'single' && play.needsTarget));
  const allowEmptyTarget = play?.kind === 'single' && play.allowEmptyHandTarget;
  const targets = game.players.filter((p) => p.id !== game.youId && p.alive && (allowEmptyTarget || p.handCount > 0));

  function toggle(id: string) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    if (alive) pingActivity();
  }

  function clearTouchDrag() {
    const td = touchDragRef.current;
    if (td?.timer) clearTimeout(td.timer);
    touchDragRef.current = null;
    setDragId(null);
    setDragOverId(null);
  }

  async function send(target: string | null, namedType?: CardType) {
    const res = await command('game:playCards', {
      cardIds: selCards.map((c) => c.id),
      ...(target ? { targetId: target } : {}),
      ...(namedType ? { namedType } : {}),
    });
    setStep('none');
    setTargetId(null);
    if (res.ok) setSelected([]);
  }

  function startPlay() {
    if (!play) return;
    if (needsTarget) setStep('target');
    else void send(null);
  }

  function pickTarget(id: string) {
    if (play?.kind === 'triple') {
      setTargetId(id);
      setStep('name');
    } else void send(id);
  }

  async function returnToLobby() {
    const res = await emit('room:returnLobby');
    if (!res.ok) useGame.getState().toast(res.message, 'error');
  }

  async function leave() {
    if (!window.confirm('Rời trận đồng nghĩa với bị loại. Bạn chắc chứ?')) return;
    await emit('room:leave');
    clearSession(room.roomCode);
    disconnect();
    navigate('/');
  }

  const historyLines = useMemo(
    () =>
      game.history
        .map((h) => ({ key: `${h.version}-${h.type}-${h.at}`, text: formatHistory(h, nameOf) }))
        .filter((h): h is { key: string; text: string } => h.text !== null)
        .reverse(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [game.history],
  );

  const lastDiscardCards = useMemo(() => latestDiscardGroup(game), [game]);
  const current = game.players.find((p) => p.id === game.currentPlayerId);
  const nextPlayer = useMemo(() => {
    const ordered = game.players.slice().sort((a, b) => a.seat - b.seat);
    const idx = ordered.findIndex((p) => p.id === game.currentPlayerId);
    if (idx === -1) return null;
    const dir = game.direction ?? 1;
    for (let step = 1; step <= ordered.length; step += 1) {
      const candidate = ordered[(idx + step * dir + ordered.length * step) % ordered.length]!;
      if (candidate.alive && candidate.id !== game.currentPlayerId) return candidate;
    }
    return null;
  }, [game.players, game.currentPlayerId, game.direction]);
  const lastSelected = selCards[selCards.length - 1];

  return (
    <div className="board">
      <header className="board__top">
        <div className="row wrap">
          <span className="code-chip">{room.roomCode}</span>
          {current && nextPlayer && (
            <span className="turn-order" aria-label="Thứ tự lượt chơi">
              {game.activeEditions.includes('imploding') && (
                <span className="muted" title={game.direction === 1 ? 'Chiều kim đồng hồ' : 'Ngược chiều kim đồng hồ'}>
                  {game.direction === 1 ? '↻' : '↺'}
                </span>
              )}
              <strong>{current.id === game.youId ? `${current.nickname} (bạn)` : current.nickname}</strong>
              <span className="muted">→ Tiếp theo:</span>
              <strong className="turn-order__next">
                {nextPlayer.id === game.youId ? `${nextPlayer.nickname} (bạn)` : nextPlayer.nickname}
              </strong>
            </span>
          )}
        </div>
        <div className="row">
          <button type="button" className="icon-btn board__history-btn" onClick={() => setShowHistory(true)} aria-label="Lịch sử">
            <History size={20} />
          </button>
          <button type="button" className="icon-btn" onClick={leave} aria-label="Rời trận">
            <LogOut size={20} />
          </button>
        </div>
      </header>

      <section className="opponents" aria-label="Người chơi">
        {game.players
          .filter((p) => p.id !== game.youId)
          .map((p) => (
            <Seat key={p.id} p={p} game={game} />
          ))}
      </section>

      <section className="table">
        <div className="table__status">
          {game.phase === 'AwaitingAction' && current && (
            <p>
              {current.id === game.youId ? <strong>Lượt của bạn</strong> : <>Lượt của <strong>{current.nickname}</strong></>}
              {current.turnsRemaining > 1 && <span className="badge badge--warn">×{current.turnsRemaining}</span>}
              <TurnTimer endsAt={game.turnEndsAt} />
            </p>
          )}
          {game.phase === 'AwaitingInput' && game.awaiting && !game.awaiting.isMine && (
            <p>
              <Hourglass size={16} />{' '}
              {game.awaiting.kind === 'pair_pick' && game.awaiting.targetId === game.youId ? (
                <>
                  <strong>{nameOf(game.awaiting.playerId)}</strong> đang chọn 1 lá trên tay bạn — bạn có thể{' '}
                  <strong>Xáo tay</strong> hoặc kéo bài ngay!
                </>
              ) : (
                <>
                  Đang chờ <strong>{nameOf(game.awaiting.playerId)}</strong>…
                </>
              )}
            </p>
          )}
        </div>

        <div className="table__piles">
          <div className="deck-column">
            <button
              type="button"
              className={`pile pile--deck${myTurn ? ' pile--active' : ''}${game.topDeckCard ? ' pile--danger' : ''}`}
              disabled={!myTurn}
              onClick={() => command('game:draw')}
              aria-label={`Bốc bài, còn ${game.deckCount} lá`}
            >
              <div className="deck-stack">
                {deckShuffleSeq > 0 &&
                  [0, 1, 2, 3].map((i) => (
                    <div
                      key={`${deckShuffleSeq}-${i}`}
                      className={`deck-layer deck-layer--${i}`}
                      aria-hidden="true"
                    >
                      <CardView faceDown size="lg" />
                    </div>
                  ))}
                <div className="deck-top">
                  {game.topDeckCard ? (
                    <CardView type={game.topDeckCard.type} cardId={game.topDeckCard.id} size="lg" />
                  ) : (
                    <CardView faceDown size="lg" />
                  )}
                </div>
              </div>
              <span className="pile__count">
                <Layers size={14} /> {game.deckCount}
              </span>
              {myTurn && <span className="pile__hint">{game.topDeckCard ? 'Nguy hiểm!' : 'Bốc bài'}</span>}
            </button>

            {game.awaiting?.isMine && game.awaiting.kind === 'shuffle_deck' && (
              <div className="deck-shuffle-controls">
                <button
                  type="button"
                  className="btn btn--accent deck-shuffle-btn"
                  onClick={() => command('game:shuffleDeck')}
                >
                  <Shuffle size={16} /> Xáo bài (<SecondsText endsAt={game.inputEndsAt} />)
                </button>
                <button
                  type="button"
                  className="btn btn--ghost deck-shuffle-done"
                  onClick={() => command('game:shuffleDeck', { done: true })}
                >
                  Xong
                </button>
              </div>
            )}
          </div>

          <button type="button" className="pile pile--discard" onClick={() => setShowDiscard(true)} aria-label="Xem chồng bỏ">
            {lastDiscardCards.length > 0 ? (
              <div className={`discard-fan${lastDiscardCards.length >= 4 ? ' discard-fan--wide' : ''}`}>
                {lastDiscardCards.map((c, i) => {
                  const mid = (lastDiscardCards.length - 1) / 2;
                  const angle = (i - mid) * 3.5;
                  return (
                    <div
                      key={c.id}
                      className="discard-fan__item"
                      style={{ transform: `rotate(${angle}deg)`, zIndex: i + 1 }}
                    >
                      <CardView type={c.type} cardId={c.id} size="lg" />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="card card--lg card--empty">Chồng bỏ</div>
            )}
            <span className="pile__count">{game.discard.length}</span>
          </button>
        </div>

        {historyLines[0] && (
          <button
            type="button"
            className="latest-event"
            onClick={() => setShowHistory(true)}
            aria-label="Xem lịch sử diễn biến"
          >
            <History size={14} /> <span>{historyLines[0].text}</span>
          </button>
        )}
      </section>

      <aside className="history" aria-label="Lịch sử hành động">
        <h2>Diễn biến</h2>
        <HistoryList lines={historyLines} />
      </aside>

      <section className="hand-area">
        {game.phase === 'ReactionWindow' && game.pending && game.reaction && (
          <div className="reaction-dock">
            <ReactionBar
              game={game}
              alive={alive}
              nameOf={nameOf}
              passed={passedFor === `${game.pending.actorId}-${game.reaction.endsAt}`}
              onPass={async () => {
                markPassed(`${game.pending!.actorId}-${game.reaction!.endsAt}`);
                await command('game:pass');
              }}
              onNope={async () => {
                const nope = hand.find((c) => c.type === 'nope');
                if (nope) await command('game:nope', { cardId: nope.id });
              }}
            />
          </div>
        )}
        {!alive && (
          <div className="spectator">
            <span>
              <Skull size={16} /> Bạn đã bị loại · Đang xem trận
            </span>
            {canReturnEarly && (
              <button type="button" className="btn btn--primary" onClick={returnToLobby}>
                <ArrowLeft size={16} /> Trở lại phòng
              </button>
            )}
          </div>
        )}
        {isBlind && alive && (
          <p className="blind-banner">
            <EyeOff size={15} /> Bạn đang bị MÙ (Lời Nguyền Mông Mèo) — hãy đánh mù 1 lá hoặc bốc bài để giải mù!
          </p>
        )}
        <div className="action-bar">
          <span className="action-bar__info">
            {isBlind
              ? myTurn
                ? 'Chọn 1 lá úp để đánh mù, hoặc bốc bài để hết mù.'
                : 'Bài của bạn đang bị úp mặt cho đến khi bạn bốc bài.'
              : lastSelected
                ? `${cardName(lastSelected.type)}: ${cardDef(lastSelected.type).description}`
                : myTurn
                  ? 'Chọn lá để đánh, hoặc bốc bài để kết thúc lượt.'
                  : ''}
          </span>
          <div className="action-bar__btns">
            {hand.length > 1 && (
              <button type="button" className="btn btn--ghost" onClick={shuffleHand} title="Xáo thứ tự bài trên tay">
                <Shuffle size={16} /> Xáo tay
              </button>
            )}
            {myTurn && (
              <button type="button" className="btn btn--primary" disabled={!play} onClick={startPlay}>
                {play ? (isBlind ? 'Đánh mù' : PLAY_LABEL[play.kind]) : selCards.length ? 'Không hợp lệ' : 'Đánh'}
              </button>
            )}
            {selCards.length > 0 && (
              <button type="button" className="btn btn--ghost" onClick={() => setSelected([])}>
                Bỏ chọn
              </button>
            )}
          </div>
        </div>
        <div className="hand" role="group" aria-label="Bài trên tay (kéo thả để sắp xếp)">
          {hand.map((c, idx) => (
            <div
              key={c.id}
              data-hand-id={c.id}
              style={{ zIndex: idx + 1 }}
              className={`hand-slot${selected.includes(c.id) ? ' hand-slot--selected' : ''}${dragId === c.id ? ' hand-slot--dragging' : ''}${dragOverId === c.id && dragId !== c.id ? ' hand-slot--over' : ''}`}
              draggable
              onDragStart={(e) => {
                setDragId(c.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', c.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverId !== c.id) setDragOverId(c.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragId ?? e.dataTransfer.getData('text/plain');
                if (from) reorderHand(from, c.id);
                setDragId(null);
                setDragOverId(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDragOverId(null);
              }}
              onTouchStart={(e) => {
                const t = e.touches[0];
                if (!t) return;
                clearTouchDrag();
                const entry = {
                  id: c.id,
                  startX: t.clientX,
                  startY: t.clientY,
                  active: false,
                  overId: null as string | null,
                  timer: setTimeout(() => {
                    entry.active = true;
                    setDragId(c.id);
                    navigator.vibrate?.(15);
                  }, 220),
                };
                touchDragRef.current = entry;
              }}
              onTouchMove={(e) => {
                const td = touchDragRef.current;
                const t = e.touches[0];
                if (!td || !t) return;
                if (!td.active) {
                  // Finger moved before hold threshold -> let native horizontal scroll take over.
                  if (Math.hypot(t.clientX - td.startX, t.clientY - td.startY) > 10) {
                    clearTouchDrag();
                  }
                  return;
                }
                const el = document.elementFromPoint(t.clientX, t.clientY)?.closest<HTMLElement>('[data-hand-id]');
                const over = el?.dataset.handId ?? null;
                td.overId = over;
                if (over !== dragOverId) setDragOverId(over);
              }}
              onTouchEnd={() => {
                const td = touchDragRef.current;
                if (td?.active) {
                  suppressClickRef.current = true;
                  if (td.overId && td.overId !== td.id) reorderHand(td.id, td.overId);
                }
                clearTouchDrag();
              }}
              onTouchCancel={clearTouchDrag}
            >
              <CardView
                type={c.hidden ? undefined : c.type}
                cardId={c.id}
                faceDown={!!c.hidden}
                selected={selected.includes(c.id)}
                onClick={() => toggle(c.id)}
              />
              {c.marked && (
                <span className="marked-badge" title="Lá này đang bị Đánh Dấu công khai">
                  <Eye size={11} /> Lộ
                </span>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ---- Modals ---- */}
      {step === 'target' && (
        <Modal title="Chọn người chơi" onClose={() => setStep('none')}>
          <div className="choice-list">
            {targets.length === 0 && <p className="muted">Không ai còn bài để chọn.</p>}
            {targets.map((p) => (
              <button key={p.id} type="button" className="btn btn--block" onClick={() => pickTarget(p.id)}>
                {p.nickname} <span className="muted">· {p.handCount} lá</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {step === 'name' && targetId && (
        <Modal title={`Gọi tên lá muốn lấy của ${nameOf(targetId)}`} onClose={() => setStep('none')}>
          <div className="card-grid">
            {activeCardTypes(game.activeEditions)
              .filter((t) => t !== 'exploding_kitten' && t !== 'imploding_kitten')
              .map((t) => (
                <CardView key={t} type={t} size="sm" onClick={() => send(targetId, t)} />
              ))}
          </div>
        </Modal>
      )}

      {game.awaiting?.isMine && (game.awaiting.kind === 'defuse_place' || game.awaiting.kind === 'imploding_place') && (
        <DefuseModal
          isImploding={game.awaiting.kind === 'imploding_place'}
          deckCount={game.deckCount}
          endsAt={game.inputEndsAt}
          onPlace={(index) => command('game:placeKitten', { index })}
        />
      )}

      {game.awaiting?.isMine && game.awaiting.kind === 'alter_future' && game.awaiting.futureCards && (
        <AlterFutureModal
          cards={game.awaiting.futureCards}
          endsAt={game.inputEndsAt}
          onConfirm={(order) => command('game:alterFuture', { order })}
        />
      )}

      {game.awaiting?.isMine && game.awaiting.kind === 'favor_give' && (
        <Modal title={`Chọn 1 lá đưa cho ${nameOf(game.awaiting.requesterId ?? lastFavorRequester(game))}`}>
          <Countdown endsAt={game.inputEndsAt} />
          <div className="card-grid">
            {hand.map((c) => (
              <CardView
                key={c.id}
                type={c.hidden ? undefined : c.type}
                cardId={c.id}
                faceDown={!!c.hidden}
                size="sm"
                onClick={() => command('game:respondFavor', { cardId: c.id })}
              />
            ))}
          </div>
        </Modal>
      )}

      {game.awaiting?.isMine &&
        (game.awaiting.kind === 'pair_pick' || game.awaiting.kind === 'mark_pick') &&
        game.awaiting.targetId && (
          <Modal
            title={
              game.awaiting.kind === 'mark_pick'
                ? `Đánh Dấu — chọn 1 lá úp trên tay ${nameOf(game.awaiting.targetId)} để lật công khai`
                : `Chọn 1 lá úp trên tay ${nameOf(game.awaiting.targetId)}`
            }
          >
            <Countdown endsAt={game.inputEndsAt} />
            {targetShuffleSeq > 0 && (
              <p className="note center">{nameOf(game.awaiting.targetId)} vừa xáo lại bài trên tay!</p>
            )}
            <div key={targetShuffleSeq} className="card-grid card-grid--shuffle">
              {Array.from(
                { length: game.players.find((p) => p.id === game.awaiting?.targetId)?.handCount ?? 0 },
                (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="face-down-pick"
                    onClick={() => command('game:pickCard', { index: idx })}
                    aria-label={`Chọn lá úp số ${idx + 1}`}
                  >
                    <CardView faceDown size="sm" />
                    <span className="muted">#{idx + 1}</span>
                  </button>
                ),
              )}
            </div>
          </Modal>
        )}

      {game.awaiting?.isMine && game.awaiting.kind === 'garbage_pick' && (
        <Modal title="Dọn Rác — chọn 1 lá trên tay nhét vào chồng bài rút">
          <Countdown endsAt={game.inputEndsAt} />
          <div className="card-grid">
            {hand.map((c) => (
              <CardView
                key={c.id}
                type={c.hidden ? undefined : c.type}
                cardId={c.id}
                faceDown={!!c.hidden}
                size="sm"
                onClick={() => command('game:garbageGive', { cardId: c.id })}
              />
            ))}
          </div>
        </Modal>
      )}

      {game.awaiting?.isMine && game.awaiting.kind === 'triple_give' && game.awaiting.namedType && (
        <Modal title={`${nameOf(game.awaiting.requesterId)} gọi tên ${cardName(game.awaiting.namedType)}! Hãy đưa lá đó`}>
          <Countdown endsAt={game.inputEndsAt} />
          <div className="card-grid">
            {hand
              .filter((c) =>
                game.awaiting?.tripleChoiceIds
                  ? game.awaiting.tripleChoiceIds.includes(c.id)
                  : c.type === game.awaiting?.namedType,
              )
              .map((c) => (
                <CardView
                  key={c.id}
                  type={game.awaiting!.namedType!}
                  cardId={c.id}
                  size="sm"
                  onClick={() => command('game:respondFavor', { cardId: c.id })}
                />
              ))}
          </div>
        </Modal>
      )}

      {game.awaiting?.isMine && game.awaiting.kind === 'five_choice' && (
        <Modal title="Chọn 1 lá bất kỳ từ chồng bỏ">
          <Countdown endsAt={game.inputEndsAt} />
          <div className="card-grid">
            {game.discard
              .filter((c) => game.awaiting?.discardChoiceIds?.includes(c.id))
              .map((c) => (
                <CardView key={c.id} type={c.type} cardId={c.id} size="sm" onClick={() => command('game:chooseFromDiscard', { cardId: c.id })} />
              ))}
          </div>
        </Modal>
      )}

      {future && (
        <Modal title={`${future.length} lá trên cùng (trái = trên cùng)`} onClose={dismissFuture} footer={<button type="button" className="btn btn--primary" onClick={dismissFuture}>Đã nhớ</button>}>
          <div className="row center wrap">
            {future.length === 0 && <p className="muted">Chồng bài đã hết.</p>}
            {future.map((t, i) => (
              <div key={i} className="future-slot">
                <span className="muted">#{i + 1}</span>
                <CardView type={t} />
              </div>
            ))}
          </div>
        </Modal>
      )}

      {canReturnEarly && !spectating && (
        <Modal title="Bạn đã nổ tung!">
          <p className="center muted">
            Trận đấu vẫn còn {aliveCount} người đang chơi. Bạn muốn ngồi xem tiếp hay trở lại phòng chờ ván mới?
          </p>
          <div className="row wrap center">
            <button type="button" className="btn" onClick={() => setSpectating(true)}>
              <Eye size={18} /> Ngồi xem tiếp
            </button>
            <button type="button" className="btn btn--primary" onClick={returnToLobby}>
              <ArrowLeft size={18} /> Trở lại phòng
            </button>
          </div>
        </Modal>
      )}

      {showDiscard && (
        <Modal title={`Chồng bỏ (${game.discard.length} lá)`} onClose={() => setShowDiscard(false)}>
          <div className="card-grid">
            {game.discard.length === 0 && <p className="muted">Chưa có lá nào.</p>}
            {game.discard.slice().reverse().map((c) => (
              <CardView key={c.id} type={c.type} cardId={c.id} size="sm" />
            ))}
          </div>
        </Modal>
      )}

      {showHistory && (
        <Modal title="Diễn biến" onClose={() => setShowHistory(false)}>
          <HistoryList lines={historyLines} />
        </Modal>
      )}
    </div>
  );
}

/** Returns all cards from the latest play (1, 2, 3, or 5 cards) still in the discard pile. */
function latestDiscardGroup(game: PlayerView): Card[] {
  if (game.discard.length === 0) return [];
  const byId = new Map(game.discard.map((c) => [c.id, c]));
  for (let i = game.history.length - 1; i >= 0; i -= 1) {
    const h = game.history[i]!;
    if (h.type === 'cards:played' && Array.isArray(h.payload.cardIds)) {
      const matched = (h.payload.cardIds as string[])
        .map((id) => byId.get(id))
        .filter((c): c is Card => !!c);
      if (matched.length > 0) return matched;
    }
    if ((h.type === 'nope:played' || h.type === 'defuse:played') && typeof h.payload.cardId === 'string') {
      const card = byId.get(h.payload.cardId);
      if (card) return [card];
    }
    if (h.type === 'player:eliminated' && typeof h.payload.bombCardId === 'string') {
      const bomb = byId.get(h.payload.bombCardId);
      if (bomb) return [bomb];
    }
  }
  return [game.discard[game.discard.length - 1]!];
}

/** Favor's requester is the actor of the last public favor effect. */
function lastFavorRequester(game: PlayerView): string {
  for (let i = game.history.length - 1; i >= 0; i -= 1) {
    const h = game.history[i]!;
    if (h.type === 'effect:favor') return String(h.payload.actorId);
  }
  return '';
}

function Seat({ p, game }: { p: PlayerView['players'][number]; game: PlayerView }) {
  const isTurn = game.currentPlayerId === p.id && p.alive;
  const waiting = game.awaiting?.playerId === p.id;
  return (
    <div className={`seat${isTurn ? ' seat--turn' : ''}${p.alive ? '' : ' seat--out'}`}>
      {p.alive ? (
        <PlayerAvatar avatar={p.avatar} nickname={p.nickname} />
      ) : (
        <span className="avatar"><Skull size={18} /></span>
      )}
      <span className="seat__name">{p.nickname}</span>
      <span className="seat__meta">
        <Layers size={13} aria-hidden="true" /> {p.handCount}
        {isTurn && p.turnsRemaining > 1 && <span className="badge badge--warn">×{p.turnsRemaining}</span>}
        {p.blind && p.alive && <EyeOff size={13} className="blind-icon" aria-label="Đang bị mù" />}
        {waiting && <Hourglass size={13} aria-label="Đang chọn" />}
        {!p.connected && p.alive && <WifiOff size={13} className="bad" aria-label="Mất kết nối" />}
      </span>
      {p.alive && p.markedCards && p.markedCards.length > 0 && (
        <div className="seat__marked" aria-label="Bài bị Đánh Dấu">
          {p.markedCards.map((mc) => (
            <span key={mc.id} className="marked-chip" title={`Đánh dấu: ${cardName(mc.type)}`}>
              <Eye size={10} /> {cardName(mc.type)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ReactionBar(props: {
  game: PlayerView;
  alive: boolean;
  nameOf: (id: unknown) => string;
  passed: boolean;
  onPass: () => void;
  onNope: () => void;
}) {
  const { game, alive, nameOf, passed, onPass, onNope } = props;
  const now = useNow(150);
  const pending = game.pending!;
  const reaction = game.reaction!;
  const left = Math.max(0, reaction.endsAt - now);
  const hasNope = game.yourHand.some((c) => c.type === 'nope');
  const isLastActor = pending.lastActorId === game.youId;
  const isTargeted = pending.targetId === game.youId;
  const cancelled = pending.nopes % 2 === 1;
  const playedLabel = formatPlayedLabel(pending.effectKind, pending.cardTypes);
  return (
    <div className={`reaction${cancelled ? ' reaction--noped' : ''}`} role="alert">
      {isTargeted && (
        <p className="reaction__target">
          <strong>{nameOf(pending.actorId)}</strong> đã nhắm đến bạn!
        </p>
      )}
      <p>
        <strong>{nameOf(pending.actorId)}</strong> đánh <strong>{playedLabel}</strong>
        {pending.targetId && !isTargeted && <> vào <strong>{nameOf(pending.targetId)}</strong></>}
        {pending.nopes > 0 && <span className="badge">{cancelled ? 'Đang bị NOPE' : 'YUP – vẫn hiệu lực'} ×{pending.nopes}</span>}
      </p>
      <div className="reaction__timer">
        <div className="reaction__fill" style={{ width: `${(left / reaction.ms) * 100}%` }} />
      </div>
      {alive && (
        isLastActor ? (
          <p className="muted center">Đang chờ người khác phản hồi…</p>
        ) : (
          <div className="row center">
            <button type="button" className="btn btn--nope" disabled={!hasNope} onClick={onNope}>
              NOPE!
            </button>
            <button type="button" className="btn btn--ghost" disabled={passed} onClick={onPass}>
              {passed ? 'Đã cho qua' : 'Cho qua'}
            </button>
          </div>
        )
      )}
    </div>
  );
}

function DefuseModal({
  isImploding,
  deckCount,
  endsAt,
  onPlace,
}: {
  isImploding: boolean;
  deckCount: number;
  endsAt: number | null;
  onPlace: (i: number) => void;
}) {
  const maxPos = deckCount + 1;
  const [rawPos, setRawPos] = useState('1');
  const parsed = Number(rawPos);
  const valid = rawPos.trim() !== '' && Number.isInteger(parsed) && parsed >= 1 && parsed <= maxPos;
  const hint = !valid
    ? `Nhập số nguyên từ 1 đến ${maxPos}`
    : parsed === 1
      ? 'Vị trí 1: Trên cùng'
      : parsed === maxPos
        ? `Vị trí ${maxPos}: Dưới cùng chồng bài`
        : `Vị trí ${parsed} từ trên xuống`;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    onPlace(parsed - 1);
  }

  return (
    <Modal
      title={
        isImploding
          ? 'Rút phải Mèo Nổ Đảo Ngược (úp)! Đặt ngửa lại vào đâu?'
          : 'Gỡ bom thành công! Đặt Mèo Nổ vào đâu?'
      }
    >
      <Countdown endsAt={endsAt} />
      <form className="defuse" onSubmit={submit}>
        <CardView type={isImploding ? 'imploding_kitten' : 'exploding_kitten'} />
        <label className="field defuse__field">
          <span>Nhập vị trí</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={maxPos}
            step={1}
            value={rawPos}
            onChange={(e) => setRawPos(e.target.value)}
            autoFocus
          />
        </label>
        <p className={valid ? 'center' : 'form-error center'}>{hint}</p>
        <button type="submit" className="btn btn--primary btn--block" disabled={!valid}>
          Đặt
        </button>
      </form>
    </Modal>
  );
}

function AlterFutureModal({
  cards,
  endsAt,
  onConfirm,
}: {
  cards: Card[];
  endsAt: number | null;
  onConfirm: (order: string[]) => void;
}) {
  const [list, setList] = useState<Card[]>(() => cards);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [pickId, setPickId] = useState<string | null>(null);
  const touchRef = useRef<{ id: string; startX: number; startY: number; moved: boolean; overId: string | null } | null>(null);

  function reorder(fromId: string, toId: string) {
    if (fromId === toId) return;
    setList((prev) => {
      const fromIdx = prev.findIndex((c) => c.id === fromId);
      const toIdx = prev.findIndex((c) => c.id === toId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = prev.slice();
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return prev;
      next.splice(toIdx, 0, moved);
      return next;
    });
  }

  function swapOrPick(id: string) {
    if (!pickId) {
      setPickId(id);
    } else if (pickId === id) {
      setPickId(null);
    } else {
      setList((prev) => {
        const a = prev.findIndex((c) => c.id === pickId);
        const b = prev.findIndex((c) => c.id === id);
        if (a === -1 || b === -1) return prev;
        const next = prev.slice();
        const tmp = next[a]!;
        next[a] = next[b]!;
        next[b] = tmp;
        return next;
      });
      setPickId(null);
    }
  }

  return (
    <Modal title={`Thay Đổi Tương Lai — sắp xếp ${list.length} lá trên cùng`}>
      <Countdown endsAt={endsAt} />
      <p className="muted center" style={{ margin: 0, fontSize: '0.85rem' }}>
        Kéo thả hoặc chạm 2 lá để đổi thứ tự (#1 sẽ là lá trên cùng)
      </p>
      <div className="alter-list">
        {list.map((c, idx) => (
          <div
            key={c.id}
            data-alter-id={c.id}
            className={`alter-slot${dragId === c.id ? ' alter-slot--dragging' : ''}${
              (dragOverId === c.id && dragId !== c.id) || pickId === c.id ? ' alter-slot--over' : ''
            }`}
            draggable
            onClick={() => swapOrPick(c.id)}
            onDragStart={(e) => {
              setPickId(null);
              setDragId(c.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', c.id);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dragOverId !== c.id) setDragOverId(c.id);
            }}
            onDragLeave={() => {
              if (dragOverId === c.id) setDragOverId(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = dragId ?? e.dataTransfer.getData('text/plain');
              if (from) reorder(from, c.id);
              setDragId(null);
              setDragOverId(null);
            }}
            onDragEnd={() => {
              setDragId(null);
              setDragOverId(null);
            }}
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (!t) return;
              touchRef.current = { id: c.id, startX: t.clientX, startY: t.clientY, moved: false, overId: null };
            }}
            onTouchMove={(e) => {
              const td = touchRef.current;
              const t = e.touches[0];
              if (!td || !t) return;
              if (!td.moved && Math.hypot(t.clientX - td.startX, t.clientY - td.startY) > 8) {
                td.moved = true;
                setPickId(null);
                setDragId(td.id);
              }
              if (td.moved) {
                const el = document.elementFromPoint(t.clientX, t.clientY)?.closest<HTMLElement>('[data-alter-id]');
                const over = el?.dataset.alterId ?? null;
                td.overId = over;
                if (over !== dragOverId) setDragOverId(over);
              }
            }}
            onTouchEnd={(e) => {
              const td = touchRef.current;
              touchRef.current = null;
              if (td?.moved) {
                e.preventDefault();
                if (td.overId && td.overId !== td.id) reorder(td.id, td.overId);
              }
              setDragId(null);
              setDragOverId(null);
            }}
            onTouchCancel={() => {
              touchRef.current = null;
              setDragId(null);
              setDragOverId(null);
            }}
          >
            <span className="muted">#{idx + 1}{idx === 0 ? ' (trên cùng)' : ''}</span>
            <CardView type={c.type} cardId={c.id} size="md" />
          </div>
        ))}
      </div>
      <button type="button" className="btn btn--primary btn--block" onClick={() => onConfirm(list.map((c) => c.id))}>
        Xác nhận thứ tự
      </button>
    </Modal>
  );
}

function TurnTimer({ endsAt }: { endsAt: number | null }) {
  const now = useNow(500);
  const s = secondsLeft(endsAt, now);
  if (s === null) return null;
  return <span className="timer">{s}s</span>;
}

function SecondsText({ endsAt }: { endsAt: number | null }) {
  const now = useNow(500);
  return <>{secondsLeft(endsAt, now) ?? 0}s</>;
}

function Countdown({ endsAt }: { endsAt: number | null }) {
  const now = useNow(500);
  const s = secondsLeft(endsAt, now);
  if (s === null) return null;
  return <p className="muted center">Tự chọn ngẫu nhiên sau {s}s</p>;
}

function HistoryList({ lines }: { lines: Array<{ key: string; text: string }> }) {
  if (lines.length === 0) return <p className="muted">Chưa có gì.</p>;
  return (
    <ol className="history__list">
      {lines.map((l) => (
        <li key={l.key}>{l.text}</li>
      ))}
    </ol>
  );
}
