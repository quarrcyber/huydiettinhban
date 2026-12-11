import { Crown, LogOut, RotateCcw, Skull } from 'lucide-react';
import type { RoomView } from '@ek/protocol';
import { clearSession } from '../lib/session';
import { useGame } from '../store';

export function Result({ room }: { room: RoomView }) {
  const { emit, toast, navigate, disconnect } = useGame();
  const game = room.game!;
  const nameOf = (id: string) => game.players.find((p) => p.id === id)?.nickname ?? '?';
  const youWon = game.winnerId === room.youId;

  async function returnToLobby() {
    const res = await emit('room:returnLobby');
    if (!res.ok) toast(res.message, 'error');
  }

  async function leave() {
    await emit('room:leave');
    clearSession(room.roomCode);
    disconnect();
    navigate('/');
  }

  return (
    <main className="centered">
      <section className="panel result">
        <Crown className="result__crown" aria-hidden="true" />
        <p className="eyebrow">{youWon ? 'Bạn là người sống sót!' : 'Người chiến thắng'}</p>
        <h1>{game.winnerId ? nameOf(game.winnerId) : 'Không ai'}</h1>

        <h2>Thứ tự nổ tung</h2>
        <ol className="result__order">
          {game.eliminatedOrder
            .slice()
            .reverse()
            .map((id, i) => (
              <li key={id}>
                <Skull size={16} aria-hidden="true" /> {nameOf(id)}
                <span className="muted"> · hạng {i + 2}</span>
              </li>
            ))}
        </ol>

        <div className="row wrap center">
          <button type="button" className="btn btn--primary" onClick={returnToLobby}>
            <RotateCcw size={18} /> Chơi lại (Về phòng chờ)
          </button>
          <button type="button" className="btn btn--ghost" onClick={leave}>
            <LogOut size={18} /> Rời phòng
          </button>
        </div>
      </section>
    </main>
  );
}
