import { useEffect, useState } from 'react';
import { BookOpen, Check, Copy, Crown, Link2, LogOut, Play, Share2, UserX, Wifi, WifiOff } from 'lucide-react';
import type { RoomView } from '@ek/protocol';
import { PlayerAvatar } from '../components/AvatarPicker';
import { Modal } from '../components/ui';
import { preloadDeckImages } from '../lib/cards';
import { clearSession } from '../lib/session';
import { useGame } from '../store';

const PROFILE_LABEL: Record<string, string> = {
  'original-1deck': '1 bộ Original (2–5 người)',
  'original-2deck': 'Kết hợp 2 bộ Original (6–9 người)',
};

export function Lobby({ room }: { room: RoomView }) {
  const { emit, toast, navigate, disconnect } = useGame();
  const [guideModal, setGuideModal] = useState<'original' | 'imploding' | 'streaking' | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const originalSelected = room.editions.includes('original');
  const implodingSelected = room.editions.includes('imploding');
  const streakingSelected = room.editions.includes('streaking');
  const me = room.players.find((p) => p.id === room.youId);
  const isHost = room.hostPlayerId === room.youId;
  const joinUrl = `${window.location.origin}/${room.roomCode}`;
  const matchActive = room.status === 'playing';
  const lobbyRemainingSec =
    !matchActive && room.lobbyExpiresAt ? Math.max(0, Math.ceil((room.lobbyExpiresAt - now) / 1000)) : null;

  useEffect(() => {
    if (matchActive || !room.lobbyExpiresAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [matchActive, room.lobbyExpiresAt]);

  // Preload card artwork for active editions while players wait in the lobby.
  useEffect(() => {
    preloadDeckImages(room.editions);
  }, [room.editions]);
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
            <img src="/assets/ui/edition-original.webp" alt="Exploding Kittens Original Edition" />
          </div>

          <div className="edition-card__foot">
            <p className="edition-card__meta muted">Bộ 56 lá</p>
            <button type="button" className="btn btn--ghost edition-card__detail" onClick={() => setGuideModal('original')}>
              <BookOpen size={13} /> Chi tiết
            </button>
          </div>
        </div>

        <div className={`edition-card${implodingSelected ? ' edition-card--active' : ''}`}>
          <label className="edition-card__pick">
            <input
              type="checkbox"
              checked={implodingSelected}
              disabled={!isHost || matchActive}
              onChange={(e) => {
                const next = e.target.checked
                  ? Array.from(new Set([...room.editions, 'original' as const, 'imploding' as const]))
                  : room.editions.filter((id) => id !== 'imploding');
                void act('lobby:setEditions', { editions: next });
              }}
            />
            <span className="edition-card__check" aria-hidden="true">
              {implodingSelected && <Check size={14} />}
            </span>
            <span className="edition-card__title">Imploding Kittens</span>
          </label>

          <div className="edition-card__art">
            <img src="/assets/ui/edition-imploding.webp" alt="Imploding Kittens Expansion" style={{ objectPosition: 'center 4%' }} />
          </div>

          <div className="edition-card__foot">
            <p className="edition-card__meta muted">+20 lá (6 loại mới)</p>
            <button type="button" className="btn btn--ghost edition-card__detail" onClick={() => setGuideModal('imploding')}>
              <BookOpen size={13} /> Chi tiết
            </button>
          </div>
        </div>

        <div className={`edition-card${streakingSelected ? ' edition-card--active' : ''}`}>
          <label className="edition-card__pick">
            <input
              type="checkbox"
              checked={streakingSelected}
              disabled={!isHost || matchActive}
              onChange={(e) => {
                const next = e.target.checked
                  ? Array.from(new Set([...room.editions, 'original' as const, 'streaking' as const]))
                  : room.editions.filter((id) => id !== 'streaking');
                void act('lobby:setEditions', { editions: next });
              }}
            />
            <span className="edition-card__check" aria-hidden="true">
              {streakingSelected && <Check size={14} />}
            </span>
            <span className="edition-card__title">Streaking Kittens</span>
          </label>

          <div className="edition-card__art">
            <img src="/assets/ui/edition-streaking.webp" alt="Streaking Kittens Expansion" style={{ objectPosition: 'center 4%' }} />
          </div>

          <div className="edition-card__foot">
            <p className="edition-card__meta muted">+15 lá (9 loại mới)</p>
            <button type="button" className="btn btn--ghost edition-card__detail" onClick={() => setGuideModal('streaking')}>
              <BookOpen size={13} /> Chi tiết
            </button>
          </div>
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
                onClick={() => navigator.share({ title: 'Exploding Kittens', text: 'Vào chơi Mèo Nổ!', url: joinUrl }).catch(() => { })}
              >
                <Share2 size={18} /> Chia sẻ
              </button>
            )}
          </div>
          {lobbyRemainingSec !== null && (
            <p className="muted" style={{ fontSize: '0.82rem', margin: '0.25rem 0 0' }}>
              Phòng tự đóng sau {Math.floor(lobbyRemainingSec / 60)}:{String(lobbyRemainingSec % 60).padStart(2, '0')} nếu chưa bắt đầu
            </p>
          )}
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
                <PlayerAvatar avatar={p.avatar} nickname={p.nickname} />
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

      {guideModal === 'original' && (
        <Modal title="Hướng dẫn — Original Edition (56 lá)" wide onClose={() => setGuideModal(null)}>
          <div className="guide-split">
            <div className="guide-sheet">
              <img src="/assets/ui/guide-original.png" alt="Hướng dẫn luật chơi Exploding Kittens Original Edition" />
            </div>
            <div className="guide-quick">
              <h4 className="guide-quick__title">Tóm tắt nhanh</h4>
              <ul className="guide-list">
                <li><strong>Mèo Nổ — Exploding Kitten (4 lá):</strong> Rút phải sẽ nổ và bị loại ngay, trừ khi có lá Gỡ Bom (Defuse).</li>
                <li><strong>Gỡ Bom — Defuse (6 lá):</strong> Cứu bạn khỏi Mèo Nổ và cho phép bí mật đặt lại Mèo Nổ vào bất kỳ vị trí nào trong chồng bài rút. Không bị Nope.</li>
                <li><strong>Nope (5 lá):</strong> Hủy tác dụng bất kỳ lá bài hoặc combo nào của người khác (chặn Nope khác thành Yup). Không chặn được Mèo Nổ/Defuse và không tự Nope bản thân.</li>
                <li><strong>Tấn Công — Attack (4 lá):</strong> Kết thúc lượt không cần rút bài và ép người kế tiếp đi 2 lượt (cộng dồn nếu đang bị Attack).</li>
                <li><strong>Bỏ Lượt — Skip (4 lá):</strong> Kết thúc ngay 1 lượt không cần rút bài (đang bị Attack chỉ trừ 1 lượt).</li>
                <li><strong>Nhờ Vả — Favor (4 lá):</strong> Chọn 1 người chơi bất kỳ, buộc họ tự chọn 1 lá trên tay đưa cho bạn.</li>
                <li><strong>Xáo Bài — Shuffle (4 lá):</strong> Xáo trộn chồng bài rút (có thể tự bấm xáo thủ công trong 10 giây).</li>
                <li><strong>Nhìn Tương Lai — See the Future (5 lá):</strong> Bí mật xem 3 lá trên cùng chồng bài rút (không đổi thứ tự).</li>
                <li><strong>Mèo thường (20 lá) &amp; Combo:</strong> Chỉ áp dụng cho 5 loại Mèo và Favor — <strong>Đôi</strong> để tự bốc úp 1 lá trên tay đối phương; <strong>Bộ 3</strong> để gọi tên lá muốn lấy (không có sẽ lấy ngẫu nhiên); <strong>5 lá khác nhau</strong> để chọn 1 lá từ chồng bài bỏ.</li>
              </ul>
            </div>
          </div>
        </Modal>
      )}

      {guideModal === 'streaking' && (
        <Modal title="Hướng dẫn — Streaking Kittens (+15 lá)" onClose={() => setGuideModal(null)}>
          <ul className="guide-list">
            <li><strong>Mèo Chạy Rông — Streaking Kitten (1 lá):</strong> Giữ bí mật trên tay để ôm tối đa <strong>1 lá Mèo Nổ</strong> mà không bị nổ (không giữ được Mèo Nổ Đảo Ngược). Nếu bị cướp mất Mèo Chạy Rông khi đang ôm bom → phải Defuse hoặc nổ; đối phương cướp trúng bom trên tay bạn → đối phương phải Defuse hoặc nổ.</li>
            <li><strong>Mèo Nổ thêm (+1 lá):</strong> Tổng số bom khi bật bộ này bằng đúng số người chơi.</li>
            <li><strong>Siêu Bỏ Lượt — Super Skip (1 lá):</strong> Kết thúc <strong>tất cả</strong> các lượt còn lại mà không cần rút bài.</li>
            <li><strong>Nhìn Tương Lai 5x (1 lá) &amp; Thay Đổi Tương Lai 5x (1 lá):</strong> Bí mật xem / sắp xếp lại <strong>5 lá</strong> trên cùng chồng rút.</li>
            <li><strong>Đổi Đỉnh &amp; Đáy — Swap Top and Bottom (3 lá):</strong> Đổi chỗ lá trên cùng và lá dưới cùng chồng rút mà không được xem.</li>
            <li><strong>Dọn Rác — Garbage Collection (1 lá):</strong> Mọi người chơi đang sống đều phải chọn 1 lá trên tay nhét vào chồng rút rồi xáo trộn lại.</li>
            <li><strong>Bom Mèo Nguyên Tử — Catomic Bomb (1 lá):</strong> Gom toàn bộ Mèo Nổ trong chồng rút lên đỉnh, xáo phần còn lại bên dưới và kết thúc 1 lượt.</li>
            <li><strong>Đánh Dấu — Mark (3 lá):</strong> Chọn 1 lá úp trên tay đối phương để lật công khai cho cả bàn thấy đến khi lá đó rời tay.</li>
            <li><strong>Lời Nguyền Mông Mèo — Curse of the Cat Butt (2 lá):</strong> Làm 1 người chơi bị mù (úp &amp; xáo toàn bộ bài trên tay) đến khi rút bài kết thúc lượt.</li>
          </ul>
        </Modal>
      )}

      {guideModal === 'imploding' && (
        <Modal title="Hướng dẫn — Imploding Kittens (+20 lá)" wide onClose={() => setGuideModal(null)}>
          <div className="guide-split">
            <div className="guide-sheet">
              <img src="/assets/ui/guide-imploding.jpg" alt="Hướng dẫn luật chơi Imploding Kittens" />
            </div>
            <div className="guide-quick">
              <h4 className="guide-quick__title">Tóm tắt nhanh</h4>
              <ul className="guide-list">
                <li><strong>Mèo Nổ Đảo Ngược (1 lá):</strong> Rút lúc úp → công khai, không tốn Defuse, nhét lại chồng rút ở trạng thái <strong>lật ngửa</strong>. Khi ngửa trên đỉnh chồng bài mà ai phải rút → nổ ngay, không Defuse hay Nope được.</li>
                <li><strong>Đảo Chiều — Reverse (4 lá):</strong> Đảo chiều bàn chơi và kết thúc 1 lượt không cần rút bài (đang bị Attack chỉ trừ 1 lượt).</li>
                <li><strong>Bốc Từ Đáy — Draw From the Bottom (4 lá):</strong> Kết thúc lượt bằng cách rút lá dưới đáy chồng bài.</li>
                <li><strong>Thay Đổi Tương Lai 3x — Alter the Future (4 lá):</strong> Bí mật xem và sắp xếp lại 3 lá trên cùng chồng bài.</li>
                <li><strong>Mèo Hoang — Feral Cat (4 lá):</strong> Lá Mèo vạn năng ghép với 5 loại Mèo thường để Đôi/Bộ 3 (không ghép lá chức năng).</li>
                <li><strong>Tấn Công Chỉ Định 2x — Targeted Attack (3 lá):</strong> Chỉ định 1 người chơi khác đi 2 lượt (cộng dồn nếu đang bị Attack); vòng chơi tiếp tục tính từ người bị chỉ định.</li>
              </ul>
            </div>
          </div>
        </Modal>
      )}

      {guideModal === 'streaking' && (
        <Modal title="Hướng dẫn — Streaking Kittens (+15 lá)" onClose={() => setGuideModal(null)}>
          <ul className="guide-list">
            <li><strong>Mèo Chạy Rông — Streaking Kitten (1 lá):</strong> Giữ bí mật trên tay để ôm tối đa <strong>1 lá Mèo Nổ</strong> mà không bị nổ (không giữ được Mèo Nổ Đảo Ngược). Nếu bị cướp mất Mèo Chạy Rông khi đang ôm bom → phải Defuse hoặc nổ; đối phương cướp trúng bom trên tay bạn → đối phương phải Defuse hoặc nổ.</li>
            <li><strong>Mèo Nổ thêm (+1 lá):</strong> Tổng số bom khi bật bộ này bằng đúng số người chơi.</li>
            <li><strong>Siêu Bỏ Lượt — Super Skip (1 lá):</strong> Kết thúc <strong>tất cả</strong> các lượt còn lại mà không cần rút bài.</li>
            <li><strong>Nhìn Tương Lai 5x (1 lá) &amp; Thay Đổi Tương Lai 5x (1 lá):</strong> Bí mật xem / sắp xếp lại <strong>5 lá</strong> trên cùng chồng rút.</li>
            <li><strong>Đổi Đỉnh &amp; Đáy — Swap Top and Bottom (3 lá):</strong> Đổi chỗ lá trên cùng và lá dưới cùng chồng rút mà không được xem.</li>
            <li><strong>Dọn Rác — Garbage Collection (1 lá):</strong> Mọi người chơi đang sống đều phải chọn 1 lá trên tay nhét vào chồng rút rồi xáo trộn lại.</li>
            <li><strong>Bom Mèo Nguyên Tử — Catomic Bomb (1 lá):</strong> Gom toàn bộ Mèo Nổ trong chồng rút lên đỉnh, xáo phần còn lại bên dưới và kết thúc 1 lượt.</li>
            <li><strong>Đánh Dấu — Mark (3 lá):</strong> Chọn 1 lá úp trên tay đối phương để lật công khai cho cả bàn thấy đến khi lá đó rời tay.</li>
            <li><strong>Lời Nguyền Mông Mèo — Curse of the Cat Butt (2 lá):</strong> Làm 1 người chơi bị mù (úp &amp; xáo toàn bộ bài trên tay) đến khi rút bài kết thúc lượt.</li>
          </ul>
        </Modal>
      )}
    </main>
  );
}
