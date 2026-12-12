import { useEffect, useState, type FormEvent } from 'react';
import { LogIn, Plus, RotateCcw } from 'lucide-react';
import { AvatarPicker } from '../components/AvatarPicker';
import { api, ApiError } from '../lib/api';
import { loadSavedAvatar, saveAvatar } from '../lib/avatar';
import { clearSession, loadActiveRoomCode, loadNickname, saveNickname, saveSession } from '../lib/session';
import { useGame } from '../store';

export function Home() {
  const navigate = useGame((s) => s.navigate);
  const [nickname, setNickname] = useState(loadNickname);
  const [avatar, setAvatar] = useState(loadSavedAvatar);
  const [code, setCode] = useState('');
  const [rejoinCode, setRejoinCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const active = loadActiveRoomCode();
    if (!active) return;
    let alive = true;
    api
      .checkRoom(active)
      .then((res) => {
        if (!alive) return;
        if (res.exists) setRejoinCode(active);
        else clearSession(active);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const nickOk = nickname.trim().length >= 1 && nickname.trim().length <= 20;

  async function create() {
    if (!nickOk) return setError('Nhập tên hiển thị (1–20 ký tự).');
    setBusy(true);
    setError(null);
    try {
      saveNickname(nickname);
      saveAvatar(avatar);
      const res = await api.createRoom(nickname.trim(), avatar);
      saveSession(res.roomCode, { playerId: res.playerId, sessionToken: res.sessionToken });
      try {
        await navigator.clipboard.writeText(res.joinUrl.replace(/^https?:\/\/[^/]+/, window.location.origin));
        useGame.getState().toast('Đã copy link mời vào clipboard', 'good');
      } catch {
        /* clipboard may be blocked; lobby still offers copy buttons */
      }
      navigate(`/${res.roomCode}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tạo được phòng.');
    } finally {
      setBusy(false);
    }
  }

  function join(e: FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(c)) return setError('Mã phòng gồm 6 ký tự.');
    if (nickname.trim()) saveNickname(nickname);
    saveAvatar(avatar);
    navigate(`/${c}`);
  }

  function handleAvatarChange(next: string) {
    setAvatar(next);
    saveAvatar(next);
  }

  return (
    <main className="home">
      <section className="home__hero">
        <img className="home__logo" src="/assets/ui/mini-logo.webp" alt="Exploding Kittens Online" draggable={false} />
        <h1>
          Exploding Kittens <span>Online</span>
        </h1>
        <p>Không cần tài khoản, chỉ cần một cái tên</p>
      </section>

      <div className="home__grid">
        <section className="panel home__panel">
        {rejoinCode && (
          <button
            type="button"
            className="btn btn--accent btn--block"
            onClick={() => navigate(`/${rejoinCode}`)}
          >
            <RotateCcw size={18} /> Quay lại phòng {rejoinCode}
          </button>
        )}

        <label className="field">
          <span>Tên hiển thị</span>
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={20}
            placeholder="VD: Nam"
            autoComplete="nickname"
          />
        </label>

        <button type="button" className="btn btn--primary btn--block" onClick={create} disabled={busy}>
          <Plus size={20} /> Tạo phòng
        </button>

        <div className="divider">
          <span>hoặc vào phòng có sẵn</span>
        </div>

        <form className="home__join" onSubmit={join}>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={6}
            placeholder="MÃ PHÒNG"
            aria-label="Mã phòng"
            className="code-input"
            autoCapitalize="characters"
          />
          <button type="submit" className="btn btn--accent">
            <LogIn size={20} /> Vào
          </button>
        </form>

        {error && <p className="form-error">{error}</p>}
      </section>

        <section className="panel home__avatar-panel">
          <AvatarPicker value={avatar} nickname={nickname} onChange={handleAvatarChange} />
        </section>
      </div>
    </main>
  );
}
