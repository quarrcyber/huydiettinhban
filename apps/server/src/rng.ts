import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Rng } from '@ek/engine';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@ek/protocol';

/** Cryptographically secure RNG for server-authoritative shuffling & dealing (M3 §2). */
export const cryptoRng: Rng = {
  int(maxExclusive: number): number {
    if (maxExclusive <= 0) return 0;
    return randomInt(0, maxExclusive);
  },
  shuffle<T>(items: T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = randomInt(0, i + 1);
      const tmp = out[i]!;
      out[i] = out[j]!;
      out[j] = tmp;
    }
    return out;
  },
};

export function newId(): string {
  return randomUUID();
}

/** 32 random bytes base64url session token (M3 §4.4). */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 hex hash stored in memory/DB so raw tokens are never persisted. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateRoomCode(exists: (code: string) => boolean): string {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
      code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)]!;
    }
    if (!exists(code)) return code;
  }
  throw new Error('Failed to generate unique room code');
}
