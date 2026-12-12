export const PRESET_AVATARS: readonly string[] = [
  '/assets/avatars/avatar-01.webp',
  '/assets/avatars/avatar-02.webp',
  '/assets/avatars/avatar-03.webp',
  '/assets/avatars/avatar-04.webp',
  '/assets/avatars/avatar-05.webp',
  '/assets/avatars/avatar-06.webp',
  '/assets/avatars/avatar-07.webp',
  '/assets/avatars/avatar-08.webp',
  '/assets/avatars/avatar-09.webp',
  '/assets/avatars/avatar-10.webp',
  '/assets/avatars/avatar-11.webp',
  '/assets/avatars/avatar-12.webp',
  '/assets/avatars/avatar-13.webp',
  '/assets/avatars/avatar-14.webp',
  '/assets/avatars/avatar-15.webp',
];

const AVATAR_KEY = 'ek:avatar';
const AVATAR_TTL_MS = 10 * 60_000;
const MAX_DATA_URL_LEN = 22_000;

export function loadSavedAvatar(): string {
  try {
    const raw = localStorage.getItem(AVATAR_KEY);
    if (!raw) return PRESET_AVATARS[0]!;
    const parsed = JSON.parse(raw) as { value?: string; expiresAt?: number };
    if (typeof parsed.value !== 'string') return PRESET_AVATARS[0]!;
    if (typeof parsed.expiresAt === 'number' && Date.now() > parsed.expiresAt) {
      localStorage.removeItem(AVATAR_KEY);
      return PRESET_AVATARS[0]!;
    }
    return parsed.value;
  } catch {
    return PRESET_AVATARS[0]!;
  }
}

export function saveAvatar(value: string): void {
  try {
    localStorage.setItem(AVATAR_KEY, JSON.stringify({ value, expiresAt: Date.now() + AVATAR_TTL_MS }));
  } catch {
    /* ignore quota errors */
  }
}

/**
 * Center-crops and resizes a user-selected image to 128x128 WebP/JPEG (~4-10 KB)
 * directly in the browser so the server never stores large uploads on disk or RAM.
 */
export async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không đọc được ảnh này.'));
      el.src = url;
    });

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');

    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

    // Prefer WebP; fall back to JPEG if browser cannot encode WebP.
    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      for (const quality of [0.8, 0.65, 0.5]) {
        const out = canvas.toDataURL(mime, quality);
        if (out.startsWith(`data:${mime};base64,`) && out.length <= MAX_DATA_URL_LEN) {
          return out;
        }
      }
    }
    throw new Error('Ảnh quá lớn sau khi nén, hãy chọn ảnh khác.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
