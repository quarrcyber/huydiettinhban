import { useState } from 'react';
import { BookOpen, Check, Copy, Crown, Link2, LogOut, Play, Share2, UserX, Wifi, WifiOff } from 'lucide-react';
import type { RoomView } from '@ek/protocol';
import { Modal } from '../components/ui';
import { clearSession } from '../lib/session';
import { useGame } from '../store';

const PROFILE_LABEL: Record<string, string> = {
  'original-1deck': '1 bộ Original (2–5 người)',
  'original-2deck': 'Kết hợp 2 bộ Original (6–9 người)',
};

export function Lobby({ room }: { room: RoomView }) {
  const { emit, toast, navigate, disconnect } = useGame();
  const [showGuide, setShowGuide] = useState(false);
  const originalSelected = room.editions.includes('original');
  const me = room.players.find((p) => p.id === room.youId);
  const isHost = room.hostPlayerId === room.youId;
  const joinUrl = `${window.location.origin}/${room.roomCode}`;
  const matchActive = room.status === 'playing';
  const notBackYet = room.players.filter((p) => !p.inLobby);
  const notReady = room.players.filter((p) => p.inLobby && !p.isHost && !p.isReady);
  const canStart =
    room.editions.length > 0 && !matchActive && room.players.length >= 2 && notBackYet.length === 0 && notReady.length === 0;

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`Đã copy ${what}`, 'good');
    } catch {
      toast('Trình duyệt chặn clipboard, hãy copy thủ công.', 'error');
    }
  }

  async function act(event: string, payload?: unknown) {
    const res = await emit(event, payload);
    if (!res.ok) toast(res.message, 'error');
  }

  async function leave() {
    await emit('room:leave');
    clearSession(room.roomCode);
    disconnect();
    navigate('/');
  }

  return (
    <main className="lobby-layout">
      <aside className="panel lobby__editions" aria-label="Chọn bộ bài">
        <header className="row between">
          <h2>Bộ bài</h2>
          {isHost && <span className="badge">Chủ phòng</span>}
        </header>

        <div className={`edition-card${originalSelected ? ' edition-card--active' : ''}`}>
          <label className="edition-card__pick">
            <input
              type="checkbox"
              checked={originalSelected}
              disabled={!isHost || matchActive}
              onChange={(e) => {
                const next = e.target.checked
                  ? Array.from(new Set([...room.editions, 'original' as const]))
                  : room.editions.filter((id) => id !== 'original');
                void act('lobby:setEditions', { editions: next });
              }}
            />
            <span className="edition-card__check" aria-hidden="true">
              {originalSelected && <Check size={14} />}
            </span>
            <span className="edition-card__title">Original Edition</span>
          </label>

          <div className="edition-card__art">
            <img src="/assets/ui/edition-original.jpg" alt="Exploding Kittens Original Edition" />
          </div>

          <p className="edition-card__meta muted">
            2–5 người: 1 bộ (56 lá) · 6–9 người: 2 bộ (112 lá)
          </p>

          <button type="button" className="btn btn--ghost edition-card__detail" onClick={() => setShowGuide(true)}>
            <BookOpen size={15} /> Chi tiết
          </button>
        </div>
      </aside>

      <div className="lobby">
        <section className="panel lobby__invite">
        <p className="eyebrow">Mã phòng</p>
        <div className="lobby__code">{room.roomCode}</div>
        <div className="row wrap">
          <button type="button" className="btn" onClick={() => copy(room.roomCode, 'mã phòng')}>
            <Copy size={18} /> Copy mã
          </button>
          <button type="button" className="btn" onClick={() => copy(joinUrl, 'link mời')}>
            <Link2 size={18} /> Copy link
          </button>
          {'share' in navigator && (
            <button
              type="button"
              className="btn"
              onClick={() => navigator.share({ title: 'Exploding Kittens', text: 'Vào chơi Mèo Nổ!', url: joinUrl }).catch(() => {})}
            >
              <Share2 size={18} /> Chia sẻ
            </button>
          )}
        </div>
      </section>

      <section className="panel lobby__players">
        <header className="row between">
          <h2>
            Người chơi <span className="muted">{room.players.length}/{room.maxPlayers}</span>
          </h2>
          {matchActive && <span className="badge badge--warn">Trận đang diễn ra</span>}
          {room.profileId && (
            <span className={`badge${room.isHouseRule ? ' badge--warn' : ''}`}>{PROFILE_LABEL[room.profileId]}</span>
          )}
        </header>
        {matchActive && (
          <p className="note">Một ván đấu vẫn đang diễn ra. Bạn có thể bấm Sẵn sàng trước và chờ mọi người kết thúc.</p>
        )}
        {room.isHouseRule && (
          <p className="note">10 người dùng luật nhà (2 bộ bài + 1 Mèo Nổ thêm), không phải luật chính thức.</p>
        )}

        <ul className="player-list">
          {room.players.map((p) => (
            <li key={p.id} className={`player-row${p.id === room.youId ? ' player-row--me' : ''}`}>
              <span className="avatar">{p.nickname.slice(0, 1).toUpperCase()}</span>
              <span className="player-row__name">
                {p.nickname}
                {p.id === room.youId && <span className="muted"> (bạn)</span>}
              </span>
              {p.isHost && <Crown size={18} className="crown" aria-label="Chủ phòng" />}
              {p.isConnected ? (
                <Wifi size={16} className="ok" aria-label="Đang kết nối" />
              ) : (
                <WifiOff size={16} className="bad" aria-label="Mất kết nối" />
              )}
              <span className={`ready${p.inLobby && (p.isHost || p.isReady) ? ' ready--on' : ''}`}>
                {!p.inLobby
                  ? matchActive
                    ? 'Đang chơi'
                    : 'Đang xem kết quả'
                  : p.isHost
                    ? 'Chủ phòng'
                    : p.isReady
                      ? 'Sẵn sàng'
                      : 'Chưa sẵn sàng'}
              </span>
              {isHost && !p.isHost && (
                <button type="button" className="icon-btn" onClick={() => act('lobby:kick', { targetPlayerId: p.id })} aria-label={`Mời ${p.nickname} ra`}>
                  <UserX size={18} />
                </button>
              )}
            </li>
          ))}
        </ul>

        {isHost && room.players.length >= 2 && (
          <label className="field field--inline">
            <span>Người đi trước</span>
            <select
              value={room.firstPlayerId ?? ''}
              onChange={(e) => act('lobby:setFirstPlayer', { firstPlayerId: e.target.value || null })}
            >
              <option value="">Ngẫu nhiên</option>
              {room.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nickname}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      <section className="lobby__actions">
        {isHost ? (
          <>
            <button type="button" className="btn btn--primary btn--lg" disabled={!canStart} onClick={() => act('lobby:start')}>
              <Play size={22} /> Bắt đầu
            </button>
            {!canStart && (
              <p className="muted center">
                {!originalSelected
                  ? 'Hãy tick chọn ít nhất 1 bộ bài.'
                  : matchActive
                    ? 'Trận hiện tại chưa kết thúc.'
                    : room.players.length < 2
                      ? 'Cần ít nhất 2 người.'
                      : notBackYet.length > 0
                        ? `Đang chờ về phòng: ${notBackYet.map((p) => p.nickname).join(', ')}`
                        : `Đang chờ sẵn sàng: ${notReady.map((p) => p.nickname).join(', ')}`}
              </p>
            )}
          </>
        ) : (
          <button
            type="button"
            className={`btn btn--lg ${me?.isReady ? 'btn--ghost' : 'btn--primary'}`}
            onClick={() => act('lobby:ready', { ready: !me?.isReady })}
          >
            <Check size={22} /> {me?.isReady ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={leave}>
          <LogOut size={18} /> Rời phòng
        </button>
      </section>
      </div>

      {showGuide && (
        <Modal title="Hướng dẫn — Original Edition" wide onClose={() => setShowGuide(false)}>
          <div className="guide-sheet">
            <img src="/assets/ui/guide-original.png" alt="Hướng dẫn luật chơi Exploding Kittens Original Edition" />
          </div>
        </Modal>
      )}
    </main>
  );
}
