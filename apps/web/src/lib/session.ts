export const SESSION_TTL_MS = 10 * 60_000;

export interface StoredSession {
  playerId: string;
  sessionToken: string;
  expiresAt?: number;
}

const NICK_KEY = 'ek:nickname';
const LAST_ROOM_KEY = 'ek:lastRoom';
const sessionKey = (code: string) => `ek:session:${code.toUpperCase()}`;

export function loadSession(code: string): StoredSession | null {
  try {
    const raw = localStorage.getItem(sessionKey(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.playerId !== 'string' || typeof parsed.sessionToken !== 'string') return null;
    if (typeof parsed.expiresAt === 'number' && Date.now() > parsed.expiresAt) {
      clearSession(code);
      return null;
    }
    return { playerId: parsed.playerId, sessionToken: parsed.sessionToken, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

export function saveSession(code: string, session: StoredSession): void {
  const upper = code.toUpperCase();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  localStorage.setItem(sessionKey(upper), JSON.stringify({ ...session, expiresAt }));
  localStorage.setItem(LAST_ROOM_KEY, JSON.stringify({ roomCode: upper, expiresAt }));
}

/** Renews the 10-minute sliding session TTL while the player is active in the room. */
export function touchSession(code: string): void {
  const current = loadSession(code);
  if (current) saveSession(code, current);
}

export function clearSession(code: string): void {
  const upper = code.toUpperCase();
  localStorage.removeItem(sessionKey(upper));
  try {
    const raw = localStorage.getItem(LAST_ROOM_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { roomCode?: string };
      if (parsed.roomCode === upper) localStorage.removeItem(LAST_ROOM_KEY);
    }
  } catch {
    localStorage.removeItem(LAST_ROOM_KEY);
  }
}

/** Returns the most recent room code with a valid (< 10 min) session on this browser, if any. */
export function loadActiveRoomCode(): string | null {
  try {
    const raw = localStorage.getItem(LAST_ROOM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { roomCode?: string; expiresAt?: number };
    if (typeof parsed.roomCode !== 'string') return null;
    if (typeof parsed.expiresAt === 'number' && Date.now() > parsed.expiresAt) {
      clearSession(parsed.roomCode);
      return null;
    }
    return loadSession(parsed.roomCode) ? parsed.roomCode : null;
  } catch {
    return null;
  }
}

export function loadNickname(): string {
  return localStorage.getItem(NICK_KEY) ?? '';
}

export function saveNickname(nickname: string): void {
  localStorage.setItem(NICK_KEY, nickname.trim());
}
