import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Loader2, LogIn, RefreshCw } from 'lucide-react';
import { AvatarPicker } from '../components/AvatarPicker';
import { api, ApiError } from '../lib/api';
import { loadSavedAvatar, saveAvatar } from '../lib/avatar';
import { loadNickname, loadSession, saveNickname, saveSession } from '../lib/session';
import { useGame } from '../store';
import { GameBoard } from './GameBoard';
import { Lobby } from './Lobby';
import { Result } from './Result';

type Gate =
  | { kind: 'checking' }
  | { kind: 'form'; matchActive: boolean }
  | { kind: 'blocked'; message: string }
  | { kind: 'session' };

const BLOCK_MESSAGES: Record<string, string> = {
  ROOM_NOT_FOUND: 'Phòng không tồn tại hoặc đã đóng.',
  ROOM_FULL: 'Phòng đã đủ người.',
  GAME_IN_PROGRESS: 'Phòng đang trong trận, chưa vào được.',
};

export function RoomScreen({ code }: { code: string }) {
  const { connect, disconnect, connection, room, navigate } = useGame();
  const [gate, setGate] = useState<Gate>(() => (loadSession(code) ? { kind: 'session' } : { kind: 'checking' }));

  // Connect as soon as we hold a session for this room.
  useEffect(() => {
    if (gate.kind !== 'session') return;
    const session = loadSession(code);
    if (!session) {
      setGate({ kind: 'checking' });
      return;
    }
    connect(code, session);
    return () => disconnect();
  }, [gate.kind, code, connect, disconnect]);

  // Without a session: check the room before showing the nickname form.
  useEffect(() => {
    if (gate.kind !== 'checking') return;
    let alive = true;
    api
      .checkRoom(code)
      .then((r) => {
        if (!alive) return;
        if (!r.exists) setGate({ kind: 'blocked', message: BLOCK_MESSAGES.ROOM_NOT_FOUND! });
        else if ((r.playerCount ?? 0) >= (r.maxPlayers ?? 9)) setGate({ kind: 'blocked', message: BLOCK_MESSAGES.ROOM_FULL! });
        else setGate({ kind: 'form', matchActive: r.status === 'playing' });
      })
      .catch((e: unknown) => {
        if (alive) setGate({ kind: 'blocked', message: e instanceof ApiError ? e.message : 'Lỗi kết nối.' });
      });
    return () => {
      alive = false;
    };
  }, [gate.kind, code]);

  // Server rejected the stored token (room restarted / expired).
  useEffect(() => {
    if (connection === 'unauthorized') setGate({ kind: 'checking' });
  }, [connection]);

  if (gate.kind === 'checking') return <Centered><Loader2 className="spin" /> Đang kiểm tra phòng…</Centered>;
  if (gate.kind === 'blocked') {
    return (
      <Centered>
        <p className="big-msg">{gate.message}</p>
        <button type="button" className="btn" onClick={() => navigate('/')}>
          <ArrowLeft size={18} /> Về trang chủ
        </button>
      </Centered>
    );
  }
  if (gate.kind === 'form') return <JoinForm code={code} matchActive={gate.matchActive} onJoined={() => setGate({ kind: 'session' })} />;

  if (connection === 'replaced') {
    return (
      <Centered>
        <p className="big-msg">Phòng này đang mở ở một tab khác.</p>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            const s = loadSession(code);
            if (s) connect(code, s);
          }}
        >
          <RefreshCw size={18} /> Dùng tab này
        </button>
      </Centered>
    );
  }

  if (!room) return <Centered><Loader2 className="spin" /> Đang kết nối…</Centered>;

  const banner =
    connection !== 'connected' ? (
      <div className="conn-banner" role="status">
        <Loader2 className="spin" size={16} /> Mất kết nối, đang thử lại…
      </div>
    ) : null;

  return (
    <>
      {banner}
      {room.youInLobby || room.status === 'lobby' || !room.game ? (
        <Lobby room={room} />
      ) : room.game.phase === 'GameOver' ? (
        <Result room={room} />
      ) : (
        <GameBoard room={room} />
      )}
    </>
  );
}

function JoinForm({ code, matchActive, onJoined }: { code: string; matchActive: boolean; onJoined: () => void }) {
  const [nickname, setNickname] = useState(loadNickname);
  const [avatar, setAvatar] = useState(loadSavedAvatar);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  async function submit(e?: FormEvent, override?: string) {
    e?.preventDefault();
    const name = (override ?? nickname).trim();
    if (!name || name.length > 20) return setError('Nhập tên hiển thị (1–20 ký tự).');
    setBusy(true);
    setError(null);
    setSuggestion(null);
    try {
      saveAvatar(avatar);
      const res = await api.joinRoom(code, name, avatar);
      saveNickname(name);
      saveSession(code, { playerId: res.playerId, sessionToken: res.sessionToken });
      onJoined();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(BLOCK_MESSAGES[err.code] ?? err.message);
        if (err.suggestedNickname) setSuggestion(err.suggestedNickname);
      } else setError('Không vào được phòng.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Centered>
      <div className="home__grid">
        <form className="panel join-form" onSubmit={submit}>
          <h1>
            Vào phòng <span className="code-chip">{code}</span>
          </h1>
          {matchActive && (
            <p className="note">Phòng đang trong trận — bạn sẽ vào phòng chờ và tham gia ngay ván tiếp theo.</p>
          )}
          <label className="field">
            <span>Tên hiển thị</span>
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} autoFocus />
          </label>
          <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
            <LogIn size={20} /> Vào phòng
          </button>
          {error && <p className="form-error">{error}</p>}
          {suggestion && (
            <button
              type="button"
              className="btn btn--ghost btn--block"
              onClick={() => {
                setNickname(suggestion);
                void submit(undefined, suggestion);
              }}
            >
              Dùng tên “{suggestion}”
            </button>
          )}
        </form>

        <section className="panel home__avatar-panel">
          <AvatarPicker
            value={avatar}
            nickname={nickname}
            onChange={(next) => {
              setAvatar(next);
              saveAvatar(next);
            }}
          />
        </section>
      </div>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="centered">{children}</main>;
}
