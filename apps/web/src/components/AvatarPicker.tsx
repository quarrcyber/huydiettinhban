import { useRef, useState, type ChangeEvent } from 'react';
import { Upload } from 'lucide-react';
import { compressAvatarFile, PRESET_AVATARS } from '../lib/avatar';

export function PlayerAvatar({
  avatar,
  nickname,
  className = 'avatar',
}: {
  avatar?: string | null;
  nickname: string;
  className?: string;
}) {
  if (avatar) {
    return (
      <span className={`${className} avatar--img`}>
        <img src={avatar} alt={nickname} decoding="async" draggable={false} />
      </span>
    );
  }
  return <span className={className}>{nickname.trim().slice(0, 1).toUpperCase() || '?'}</span>;
}

export function AvatarPicker({
  value,
  nickname,
  onChange,
}: {
  value: string;
  nickname: string;
  onChange: (next: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const compressed = await compressAvatarFile(file);
      onChange(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được ảnh.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="avatar-picker" aria-label="Chọn ảnh đại diện">
      <div className="avatar-picker__preview">
        <PlayerAvatar avatar={value} nickname={nickname || '?'} className="avatar avatar--xl" />
      </div>

      <div className="avatar-picker__grid" role="radiogroup" aria-label="Avatar có sẵn">
        {PRESET_AVATARS.map((src, idx) => {
          const active = value === src;
          return (
            <button
              key={src}
              type="button"
              role="radio"
              aria-checked={active}
              className={`avatar-opt${active ? ' avatar-opt--active' : ''}`}
              onClick={() => {
                setError(null);
                onChange(src);
              }}
              aria-label={`Avatar ${idx + 1}`}
            >
              <img src={src} alt={`Avatar ${idx + 1}`} decoding="async" draggable={false} />
            </button>
          );
        })}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={onFileChange}
      />
      <button
        type="button"
        className="btn btn--ghost avatar-picker__browse"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        <Upload size={15} /> {busy ? 'Đang xử lý…' : 'Browse'}
      </button>
      {error && <p className="form-error center" style={{ fontSize: '0.8rem', margin: 0 }}>{error}</p>}
    </div>
  );
}
