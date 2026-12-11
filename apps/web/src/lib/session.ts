export interface StoredSession {
  playerId: string;
  sessionToken: string;
}

const NICK_KEY = 'ek:nickname';
const sessionKey = (code: string) => `ek:session:${code.toUpperCase()}`;

export function loadSession(code: string): StoredSession | null {
  try {
    const raw = localStorage.getItem(sessionKey(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.playerId !== 'string' || typeof parsed.sessionToken !== 'string') return null;
    return { playerId: parsed.playerId, sessionToken: parsed.sessionToken };
  } catch {
    return null;
  }
}

export function saveSession(code: string, session: StoredSession): void {
  localStorage.setItem(sessionKey(code), JSON.stringify(session));
}

export function clearSession(code: string): void {
  localStorage.removeItem(sessionKey(code));
}

export function loadNickname(): string {
  return localStorage.getItem(NICK_KEY) ?? '';
}

export function saveNickname(nickname: string): void {
  localStorage.setItem(NICK_KEY, nickname.trim());
}
