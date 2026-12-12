import type {
  AckError,
  CreateRoomResponse,
  JoinRoomResponse,
  RoomCheckResponse,
} from '@ek/protocol';

export class ApiError extends Error {
  readonly code: string;
  readonly suggestedNickname: string | undefined;
  constructor(err: AckError) {
    super(err.message);
    this.code = err.code;
    this.suggestedNickname = err.suggestedNickname;
  }
}

async function request<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError({ ok: false, code: 'NETWORK', message: 'Không kết nối được máy chủ.' });
  }
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = data as Partial<AckError> | null;
    throw new ApiError({
      ok: false,
      code: err?.code ?? 'HTTP_' + res.status,
      message: err?.message ?? 'Có lỗi xảy ra.',
      suggestedNickname: err?.suggestedNickname,
    });
  }
  return data as T;
}

export const api = {
  createRoom: (nickname: string, avatar?: string) =>
    request<CreateRoomResponse>('POST', '/api/rooms', { nickname, ...(avatar ? { avatar } : {}) }),
  checkRoom: (code: string) => request<RoomCheckResponse>('GET', `/api/rooms/${encodeURIComponent(code)}`),
  joinRoom: (code: string, nickname: string, avatar?: string) =>
    request<JoinRoomResponse>('POST', `/api/rooms/${encodeURIComponent(code)}/join`, {
      nickname,
      ...(avatar ? { avatar } : {}),
    }),
};
