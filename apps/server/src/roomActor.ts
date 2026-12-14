import {
  applyCommand,
  filterEventsForPlayer,
  getProfile,
  maxPlayersForEditions,
  nextDeadline,
  profileForPlayers,
  projectState,
  setConnected,
  setupGame,
  type Command,
  type DomainEvent,
  type EngineCtx,
  type EngineOptions,
  type GameState,
} from '@ek/engine';
import type { AckResponse, EditionId, GameUpdatePacket, LobbyPlayerView, RoomStatus, RoomView } from '@ek/protocol';
import { cryptoRng, generateSessionToken, hashToken, newId } from './rng.js';
import type { PersistedRoomData, Persistence } from './db/persistence.js';

export interface SocketSender {
  id: string;
  emit(event: string, payload: unknown): void;
  disconnect(reason?: string): void;
}

export interface RoomPlayer {
  id: string;
  nickname: string;
  avatar: string | null;
  seat: number;
  isReady: boolean;
  isConnected: boolean;
  inLobby: boolean;
  joinedAt: number;
  tokenHash: string;
  socket: SocketSender | null;
  /** Clears custom uploaded avatar from memory if player stays disconnected past 10 minutes. */
  avatarExpireTimer?: ReturnType<typeof setTimeout> | null;
  /** LRU of last 200 commandIds -> cached AckResponse (M3 §4.1). */
  recentCommands: Map<string, AckResponse>;
}

const DEFAULT_ENGINE_OPTIONS: EngineOptions = {
  nopeWindowMs: 4000,
  responseTimeoutMs: 50_000,
  turnTimeoutMs: 60_000,
};

const HOST_TRANSFER_DELAY_MS = 30_000;
/** Wait 3 minutes when <= 1 player remains connected or everyone disconnects before closing the room. */
const SOLO_CLOSE_DELAY_MS = 3 * 60_000;
const EMPTY_ROOM_TTL_MS = 3 * 60_000;
/** Auto-close unstarted lobbies after 15 minutes to prevent spam and resource exhaustion. */
export const LOBBY_IDLE_TIMEOUT_MS = 15 * 60_000;
const CUSTOM_AVATAR_TTL_MS = 10 * 60_000;
const COMMAND_LRU_LIMIT = 200;

export class RoomActor {
  readonly id: string;
  readonly code: string;
  readonly maxPlayers: number;
  status: RoomStatus = 'lobby';
  hostPlayerId: string;
  firstPlayerId: string | null = null;
  editions: EditionId[] = ['original'];
  players: RoomPlayer[] = [];
  game: GameState | null = null;

  private queue: Promise<void> = Promise.resolve();
  private gameTimer: ReturnType<typeof setTimeout> | null = null;
  private hostTransferTimer: ReturnType<typeof setTimeout> | null = null;
  private soloCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private emptyRoomTimer: ReturnType<typeof setTimeout> | null = null;
  private lobbyIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private lobbyExpiresAt: number | null = null;
  private readonly onExpired: (code: string) => void;
  private readonly onSessionRegistered: (tokenHash: string, roomCode: string, playerId: string) => void;
  private readonly onSessionTouched: ((tokenHash: string) => void) | undefined;
  private readonly onSessionRevoked: (tokenHash: string) => void;
  private readonly engineOptions: EngineOptions;
  private readonly soloCloseDelayMs: number;
  private readonly lobbyIdleTimeoutMs: number;
  private readonly persistence: Persistence | undefined;

  constructor(opts: {
    id?: string;
    code: string;
    maxPlayers: number;
    hostNickname?: string;
    hostAvatar?: string | null;
    restored?: PersistedRoomData;
    onExpired: (code: string) => void;
    onSessionRegistered: (tokenHash: string, roomCode: string, playerId: string) => void;
    onSessionTouched?: (tokenHash: string) => void;
    onSessionRevoked: (tokenHash: string) => void;
    engineOptions?: EngineOptions;
    soloCloseDelayMs?: number;
    lobbyIdleTimeoutMs?: number;
    persistence?: Persistence;
  }) {
    this.id = opts.restored?.id ?? opts.id ?? newId();
    this.code = opts.restored?.code ?? opts.code;
    this.maxPlayers = opts.restored?.maxPlayers ?? opts.maxPlayers;
    this.onExpired = opts.onExpired;
    this.onSessionRegistered = opts.onSessionRegistered;
    this.onSessionTouched = opts.onSessionTouched;
    this.onSessionRevoked = opts.onSessionRevoked;
    this.engineOptions = opts.engineOptions ?? DEFAULT_ENGINE_OPTIONS;
    this.soloCloseDelayMs = opts.soloCloseDelayMs ?? SOLO_CLOSE_DELAY_MS;
    this.lobbyIdleTimeoutMs = opts.lobbyIdleTimeoutMs ?? LOBBY_IDLE_TIMEOUT_MS;
    this.persistence = opts.persistence;

    if (opts.restored) {
      this.status = opts.restored.status;
      this.hostPlayerId = opts.restored.hostPlayerId;
      this.game = opts.restored.game;
      for (const p of opts.restored.players) {
        const inActiveMatch = this.game?.players.some((gp) => gp.id === p.id) ?? false;
        this.players.push({
          id: p.id,
          nickname: p.nickname,
          avatar: null,
          seat: p.seat,
          isReady: p.isReady,
          isConnected: false,
          inLobby: this.status === 'lobby' || !inActiveMatch,
          joinedAt: p.joinedAt,
          tokenHash: p.tokenHash,
          socket: null,
          recentCommands: new Map(),
        });
        this.onSessionRegistered(p.tokenHash, this.code, p.id);
      }
      if (this.status === 'playing' && this.game) {
        this.scheduleNextGameTimer();
      } else if (this.status === 'lobby') {
        this.scheduleLobbyIdleClose();
      }
      this.scheduleEmptyTimerIfNeeded();
      return;
    }

    const hostId = newId();
    const token = generateSessionToken();
    const tokenHash = hashToken(token);
    this.hostPlayerId = hostId;
    const hostPlayer: RoomPlayer = {
      id: hostId,
      nickname: (opts.hostNickname ?? 'Host').trim(),
      avatar: opts.hostAvatar ?? null,
      seat: 0,
      isReady: true,
      isConnected: false,
      inLobby: true,
      joinedAt: Date.now(),
      tokenHash,
      socket: null,
      recentCommands: new Map(),
    };
    this.players.push(hostPlayer);
    this.onSessionRegistered(tokenHash, this.code, hostId);
    this.initialHostToken = token;
    this.scheduleLobbyIdleClose();
    this.scheduleEmptyTimerIfNeeded();
    this.persistRoom();
    this.persistPlayer(hostPlayer, true);
  }

  private persistPlayer(player: RoomPlayer, saveSession = false): void {
    if (!this.persistence?.enabled) return;
    void this.persistence
      .upsertPlayer(this.id, {
        id: player.id,
        nickname: player.nickname,
        seat: player.seat,
        isReady: player.isReady,
        isConnected: player.isConnected,
      })
      .then(() => (saveSession ? this.persistence?.saveSession(player.id, player.tokenHash) : undefined))
      .catch((err: unknown) => console.error('[persistence] upsertPlayer failed:', err));
  }

  private persistRoom(): void {
    if (!this.persistence?.enabled) return;
    void this.persistence
      .upsertRoom({
        id: this.id,
        code: this.code,
        status: this.status,
        hostPlayerId: this.hostPlayerId,
        maxPlayers: this.maxPlayers,
      })
      .catch((err: unknown) => console.error('[persistence] upsertRoom failed:', err));
  }

  /** Exposed only once right after construction for CreateRoomResponse. */
  private initialHostToken: string | null = null;

  consumeInitialHostCredentials(): { playerId: string; sessionToken: string } {
    const token = this.initialHostToken;
    this.initialHostToken = null;
    if (!token) throw new Error('Initial host credentials already consumed');
    return { playerId: this.hostPlayerId, sessionToken: token };
  }

  /** Serializes every mutation in this room so no race conditions can occur (M3 §2). */
  enqueue<T>(fn: () => T | Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private nextSeat(): number {
    const used = new Set(this.players.map((p) => p.seat));
    for (let s = 0; s < this.maxPlayers; s += 1) {
      if (!used.has(s)) return s;
    }
    return this.players.length;
  }

  private findNicknameConflict(nickname: string): boolean {
    const norm = nickname.trim().toLowerCase();
    return this.players.some((p) => p.nickname.trim().toLowerCase() === norm);
  }

  private suggestNickname(base: string): string {
    const clean = base.trim().slice(0, 16);
    for (let i = 2; i < 100; i += 1) {
      const candidate = `${clean} (${i})`;
      if (!this.findNicknameConflict(candidate)) return candidate;
    }
    return `${clean}_${Math.floor(Math.random() * 900 + 100)}`;
  }

  private makeCtx(now = Date.now()): EngineCtx {
    return {
      rng: cryptoRng,
      now,
      options: this.engineOptions,
      newId,
    };
  }

  // -------------------------------------------------------------------------
  // Lobby & session lifecycle
  // -------------------------------------------------------------------------

  effectiveMaxPlayers(): number {
    return maxPlayersForEditions(this.editions);
  }

  joinLobby(nickname: string, avatar?: string | null): AckResponse<{ playerId: string; sessionToken: string; room: RoomView }> {
    if (this.players.length >= this.effectiveMaxPlayers()) {
      return { ok: false, code: 'ROOM_FULL', message: 'Phòng đã đầy.' };
    }
    const clean = nickname.trim();
    if (this.findNicknameConflict(clean)) {
      return {
        ok: false,
        code: 'NICKNAME_TAKEN',
        message: 'Tên này đã có người dùng trong phòng.',
        suggestedNickname: this.suggestNickname(clean),
      };
    }

    const playerId = newId();
    const sessionToken = generateSessionToken();
    const tokenHash = hashToken(sessionToken);
    // New players joining while a match is running wait in the lobby for the next match.
    const newPlayer: RoomPlayer = {
      id: playerId,
      nickname: clean,
      avatar: avatar ?? null,
      seat: this.nextSeat(),
      isReady: false,
      isConnected: false,
      inLobby: true,
      joinedAt: Date.now(),
      tokenHash,
      socket: null,
      recentCommands: new Map(),
    };
    this.players.push(newPlayer);
    this.onSessionRegistered(tokenHash, this.code, playerId);
    this.persistPlayer(newPlayer, true);
    this.broadcastRoomState();

    return {
      ok: true,
      data: { playerId, sessionToken, room: this.buildRoomView(playerId) },
    };
  }

  attachSocket(playerId: string, socket: SocketSender): RoomView | null {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return null;

    if (player.socket && player.socket.id !== socket.id) {
      player.socket.emit('session:replaced', { reason: 'REPLACED' });
      player.socket.disconnect('REPLACED');
    }

    player.socket = socket;
    player.isConnected = true;
    if (player.avatarExpireTimer) {
      clearTimeout(player.avatarExpireTimer);
      player.avatarExpireTimer = null;
    }
    this.onSessionTouched?.(player.tokenHash);
    this.clearEmptyTimer();
    if (this.connectedCount() >= 2) {
      this.clearSoloCloseTimer();
    }

    if (player.id === this.hostPlayerId) {
      this.clearHostTransferTimer();
    }

    if (this.game) {
      this.game = setConnected(this.game, playerId, true);
    }

    this.broadcastRoomState();
    return this.buildRoomView(playerId);
  }

  detachSocket(playerId: string, socketId: string): void {
    const player = this.players.find((p) => p.id === playerId);
    if (!player || player.socket?.id !== socketId) return;

    player.socket = null;
    player.isConnected = false;
    // Grant a full 10-minute session window starting from the moment of disconnect.
    this.onSessionTouched?.(player.tokenHash);
    // Automatically purge custom uploaded avatar from memory if disconnected > 10 minutes.
    if (player.avatar?.startsWith('data:')) {
      if (player.avatarExpireTimer) clearTimeout(player.avatarExpireTimer);
      player.avatarExpireTimer = setTimeout(() => {
        void this.enqueue(() => {
          player.avatarExpireTimer = null;
          if (!player.isConnected && player.avatar?.startsWith('data:')) {
            player.avatar = null;
            const gp = this.game?.players.find((x) => x.id === player.id);
            if (gp) gp.avatar = null;
            this.broadcastRoomState();
          }
        });
      }, CUSTOM_AVATAR_TTL_MS);
    }

    if (this.game) {
      this.game = setConnected(this.game, playerId, false);
    }

    if (player.id === this.hostPlayerId) {
      this.scheduleHostTransfer();
    }

    // If a room with >= 2 players drops to <= 1 connected player, schedule room cancellation.
    if (this.players.length >= 2 && this.connectedCount() <= 1) {
      this.scheduleSoloClose();
    }

    this.scheduleEmptyTimerIfNeeded();
    this.broadcastRoomState();
  }

  private connectedCount(): number {
    return this.players.filter((p) => p.isConnected).length;
  }

  private closeRoom(message: string, reason = 'NOT_ENOUGH_PLAYERS'): void {
    console.log(`[room ${this.code}] closing: ${message}`);
    for (const p of this.players) {
      p.socket?.emit('room:closed', { roomCode: this.code, reason, message });
    }
    this.dispose();
    this.onExpired(this.code);
  }

  private scheduleSoloClose(): void {
    if (this.soloCloseTimer) return;
    this.soloCloseTimer = setTimeout(() => {
      void this.enqueue(() => {
        this.soloCloseTimer = null;
        if (this.players.length >= 2 && this.connectedCount() <= 1) {
          this.closeRoom('Phòng đã bị hủy vì người chơi mất kết nối và chỉ còn 1 người.');
        }
      });
    }, this.soloCloseDelayMs);
  }

  private clearSoloCloseTimer(): void {
    if (this.soloCloseTimer) {
      clearTimeout(this.soloCloseTimer);
      this.soloCloseTimer = null;
    }
  }

  setReady(playerId: string, ready: boolean): AckResponse {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, code: 'UNAUTHORIZED', message: 'Không tìm thấy người chơi.' };
    this.onSessionTouched?.(player.tokenHash);
    if (!player.inLobby) {
      return { ok: false, code: 'GAME_IN_PROGRESS', message: 'Trận đấu đã bắt đầu.' };
    }
    player.isReady = ready;
    this.broadcastRoomState();
    return { ok: true };
  }

  returnToLobby(playerId: string): AckResponse {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, code: 'UNAUTHORIZED', message: 'Không tìm thấy người chơi.' };
    this.onSessionTouched?.(player.tokenHash);

    if (this.status === 'playing' && this.game) {
      const gp = this.game.players.find((p) => p.id === playerId);
      if (gp && gp.alive) {
        return { ok: false, code: 'STILL_ALIVE', message: 'Bạn vẫn đang chơi trong trận.' };
      }
    }

    player.inLobby = true;
    player.isReady = player.id === this.hostPlayerId;

    // Once the match is finished and everyone connected is back in lobby, reset room status cleanly.
    if (this.status === 'finished' && this.players.every((p) => !p.isConnected || p.inLobby)) {
      this.clearGameTimer();
      this.game = null;
      this.status = 'lobby';
      this.scheduleLobbyIdleClose();
      for (const p of this.players) {
        p.inLobby = true;
        p.recentCommands.clear();
      }
    }

    this.broadcastRoomState();
    return { ok: true };
  }

  setFirstPlayer(actorId: string, firstPlayerId: string | null): AckResponse {
    if (actorId !== this.hostPlayerId) {
      return { ok: false, code: 'NOT_HOST', message: 'Chỉ chủ phòng mới chỉnh được người đi trước.' };
    }
    if (this.status !== 'lobby') {
      return { ok: false, code: 'GAME_IN_PROGRESS', message: 'Trận đấu đã bắt đầu.' };
    }
    if (firstPlayerId !== null && !this.players.some((p) => p.id === firstPlayerId)) {
      return { ok: false, code: 'PLAYER_NOT_FOUND', message: 'Người chơi không có trong phòng.' };
    }
    this.firstPlayerId = firstPlayerId;
    this.broadcastRoomState();
    return { ok: true };
  }

  setEditions(actorId: string, editions: EditionId[]): AckResponse {
    if (actorId !== this.hostPlayerId) {
      return { ok: false, code: 'NOT_HOST', message: 'Chỉ chủ phòng mới chọn được bộ bài.' };
    }
    if (this.status === 'playing') {
      return { ok: false, code: 'GAME_IN_PROGRESS', message: 'Không thể đổi bộ bài khi trận đang diễn ra.' };
    }
    this.editions = Array.from(new Set(editions));
    // Expansions require Original Edition as base deck.
    if ((this.editions.includes('imploding') || this.editions.includes('streaking')) && !this.editions.includes('original')) {
      this.editions.unshift('original');
    }
    this.broadcastRoomState();
    return { ok: true };
  }

  kickPlayer(actorId: string, targetPlayerId: string): AckResponse {
    if (actorId !== this.hostPlayerId) {
      return { ok: false, code: 'NOT_HOST', message: 'Chỉ chủ phòng mới có quyền đuổi người chơi.' };
    }
    if (this.status !== 'lobby') {
      return { ok: false, code: 'GAME_IN_PROGRESS', message: 'Không thể kick khi trận đang diễn ra.' };
    }
    if (actorId === targetPlayerId) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'Không thể tự kick chính mình.' };
    }
    const idx = this.players.findIndex((p) => p.id === targetPlayerId);
    if (idx === -1) return { ok: false, code: 'PLAYER_NOT_FOUND', message: 'Không tìm thấy người chơi.' };

    const [removed] = this.players.splice(idx, 1);
    if (removed) {
      this.onSessionRevoked(removed.tokenHash);
      removed.socket?.emit('room:kicked', { roomCode: this.code });
      removed.socket?.disconnect('KICKED');
      if (this.firstPlayerId === removed.id) this.firstPlayerId = null;
    }
    this.broadcastRoomState();
    return { ok: true };
  }

  leaveRoom(playerId: string): AckResponse {
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, code: 'UNAUTHORIZED', message: 'Không tìm thấy người chơi.' };

    const player = this.players[idx]!;
    if (this.status === 'playing' && this.game) {
      const res = applyCommand(this.game, { type: 'PLAYER_LEFT', playerId }, this.makeCtx());
      if (res.ok) {
        this.game = res.state;
        this.syncPostCommand(res.events);
      }
      player.isConnected = false;
      player.socket?.disconnect('LEFT');
      player.socket = null;
      this.onSessionRevoked(player.tokenHash);
      if (this.connectedCount() <= 1) {
        this.closeRoom('Phòng đã bị hủy vì chỉ còn 1 người chơi.');
        return { ok: true };
      }
      if (player.id === this.hostPlayerId) this.transferHostNow();
      this.scheduleEmptyTimerIfNeeded();
      return { ok: true };
    }

    this.players.splice(idx, 1);
    this.onSessionRevoked(player.tokenHash);
    player.socket?.disconnect('LEFT');
    player.socket = null;
    if (this.firstPlayerId === player.id) this.firstPlayerId = null;
    if (player.id === this.hostPlayerId) this.transferHostNow();
    this.scheduleEmptyTimerIfNeeded();
    this.broadcastRoomState();
    return { ok: true };
  }

  startGame(actorId: string): AckResponse {
    if (actorId !== this.hostPlayerId) {
      return { ok: false, code: 'NOT_HOST', message: 'Chỉ chủ phòng mới được bắt đầu trận.' };
    }
    if (this.status === 'playing') {
      return { ok: false, code: 'GAME_IN_PROGRESS', message: 'Trận đấu hiện tại chưa kết thúc.' };
    }
    if (this.editions.length === 0) {
      return { ok: false, code: 'NO_EDITION_SELECTED', message: 'Hãy chọn ít nhất 1 bộ bài.' };
    }
    if (this.players.length < 2) {
      return { ok: false, code: 'NOT_ENOUGH_PLAYERS', message: 'Cần ít nhất 2 người chơi.' };
    }
    const notInLobby = this.players.some((p) => !p.inLobby);
    if (notInLobby) {
      return { ok: false, code: 'PLAYERS_NOT_READY', message: 'Vẫn còn người chơi chưa trở lại phòng chờ.' };
    }
    const allReady = this.players.every((p) => p.id === this.hostPlayerId || p.isReady);
    if (!allReady) {
      return { ok: false, code: 'PLAYERS_NOT_READY', message: 'Vẫn còn người chơi chưa sẵn sàng.' };
    }

    const profileId = profileForPlayers(this.players.length, this.editions);
    if (!profileId) {
      return {
        ok: false,
        code: 'NOT_ENOUGH_PLAYERS',
        message: `Số người chơi (${this.players.length}) vượt quá giới hạn của bộ bài đã chọn (tối đa ${this.effectiveMaxPlayers()}).`,
      };
    }
    const { state, events } = setupGame(
      {
        gameId: newId(),
        profileId,
        editions: this.editions,
        players: this.players
          .slice()
          .sort((a, b) => a.seat - b.seat)
          .map((p) => ({ id: p.id, nickname: p.nickname, avatar: p.avatar, seat: p.seat })),
        firstPlayerId: this.firstPlayerId ?? undefined,
      },
      this.makeCtx(),
    );

    for (const p of this.players) {
      p.inLobby = false;
      p.recentCommands.clear();
    }
    this.clearLobbyIdleTimer();
    this.game = state;
    this.status = 'playing';
    // room:state already carries the full projected game view, so skip the redundant game:update packet on start.
    this.syncPostCommand(events, false);
    this.broadcastRoomState();
    return { ok: true, version: state.version };
  }

  playAgain(actorId: string): AckResponse {
    if (actorId !== this.hostPlayerId) {
      return { ok: false, code: 'NOT_HOST', message: 'Chỉ chủ phòng mới có thể đưa cả phòng về chờ.' };
    }
    if (this.status !== 'finished') {
      return { ok: false, code: 'WRONG_PHASE', message: 'Ván đấu chưa kết thúc.' };
    }
    this.clearGameTimer();
    this.game = null;
    this.status = 'lobby';
    this.scheduleLobbyIdleClose();
    for (const p of this.players) {
      p.inLobby = true;
      p.isReady = p.id === this.hostPlayerId;
      p.recentCommands.clear();
    }
    this.broadcastRoomState();
    return { ok: true };
  }

  /**
   * Reorders a player's own hand on the server (used for Xáo tay / drag-and-drop,
   * including while another player is picking a face-down card in Pair!).
   * Does not bump game.version so in-flight commands never fail with STALE.
   */
  reorderHand(playerId: string, cardIds: string[]): AckResponse {
    if (!this.game || this.status !== 'playing') {
      return { ok: false, code: 'WRONG_PHASE', message: 'Phòng chưa ở trong trận.' };
    }
    const gp = this.game.players.find((p) => p.id === playerId);
    if (!gp || !gp.alive) {
      return { ok: false, code: 'PLAYER_ELIMINATED', message: 'Không thể xáo bài lúc này.' };
    }
    if (cardIds.length !== gp.hand.length || new Set(cardIds).size !== gp.hand.length) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'Danh sách lá bài không khớp.' };
    }
    const byId = new Map(gp.hand.map((c) => [c.id, c]));
    const reordered = [];
    for (const id of cardIds) {
      const card = byId.get(id);
      if (!card) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Danh sách lá bài không khớp.' };
      reordered.push(card);
    }
    gp.hand = reordered;
    gp.consecutiveTimeouts = 0;

    // Notify the picker if someone is currently picking a face-down card from this player (Pair / Mark).
    if (
      (this.game.awaiting?.kind === 'pair_pick' || this.game.awaiting?.kind === 'mark_pick') &&
      this.game.awaiting.targetId === playerId
    ) {
      const picker = this.players.find((p) => p.id === this.game!.awaiting!.playerId);
      picker?.socket?.emit('hand:shuffled', { playerId });
    }
    return { ok: true };
  }

  /** Resets consecutive AFK timeout counter when the player interacts (e.g. selects cards in hand). */
  markActivity(playerId: string): void {
    if (!this.game || this.status !== 'playing') return;
    const gp = this.game.players.find((p) => p.id === playerId);
    if (gp && gp.alive) gp.consecutiveTimeouts = 0;
  }

  // -------------------------------------------------------------------------
  // In-game commands (idempotent + optimistic version)
  // -------------------------------------------------------------------------

  handleGameCommand(
    playerId: string,
    commandId: string,
    expectedVersion: number,
    cmd: Command,
  ): AckResponse {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, code: 'UNAUTHORIZED', message: 'Không tìm thấy người chơi.' };
    this.onSessionTouched?.(player.tokenHash);

    const cached = player.recentCommands.get(commandId);
    if (cached) return cached;

    if (!this.game || this.status !== 'playing') {
      return { ok: false, code: 'WRONG_PHASE', message: 'Phòng chưa ở trong trận.' };
    }

    // Optimistic version check; relaxed for NOPE in ReactionWindow and rapid manual SHUFFLE_DECK clicks.
    const isNopeInOpenWindow = cmd.type === 'NOPE' && this.game.phase === 'ReactionWindow';
    const isShuffleInWindow =
      cmd.type === 'SHUFFLE_DECK' && this.game.phase === 'AwaitingInput' && this.game.awaiting?.kind === 'shuffle_deck';
    if (!isNopeInOpenWindow && !isShuffleInWindow && expectedVersion !== this.game.version) {
      return { ok: false, code: 'STALE', message: 'Trạng thái đã thay đổi, đang đồng bộ lại.' };
    }

    const res = applyCommand(this.game, cmd, this.makeCtx());
    const ack: AckResponse = res.ok
      ? { ok: true, version: res.state.version }
      : { ok: false, code: res.error.code, message: res.error.message };

    this.rememberCommand(player, commandId, ack);

    if (res.ok) {
      this.game = res.state;
      this.syncPostCommand(res.events);
    }

    return ack;
  }

  private rememberCommand(player: RoomPlayer, commandId: string, ack: AckResponse): void {
    player.recentCommands.set(commandId, ack);
    if (player.recentCommands.size > COMMAND_LRU_LIMIT) {
      const oldest = player.recentCommands.keys().next().value;
      if (oldest !== undefined) player.recentCommands.delete(oldest);
    }
  }

  private syncPostCommand(events: DomainEvent[], broadcastUpdate = true): void {
    if (!this.game) return;
    const justFinished = this.game.phase === 'GameOver';
    if (justFinished) {
      this.status = 'finished';
      this.clearGameTimer();
    } else {
      this.scheduleNextGameTimer();
    }

    if (broadcastUpdate) {
      for (const p of this.players) {
        if (!p.socket) continue;
        const packet: GameUpdatePacket = {
          version: this.game.version,
          events: filterEventsForPlayer(events, p.id),
          view: projectState(this.game, p.id),
        };
        p.socket.emit('game:update', packet);
      }
    }

    if (justFinished) {
      this.broadcastRoomState();
    }

    if (this.persistence?.enabled) {
      void this.persistence
        .recordMatchProgress(this.id, this.game, events)
        .catch((err: unknown) => console.error('[persistence] recordMatchProgress failed:', err));
    }
  }

  // -------------------------------------------------------------------------
  // Views & broadcasts
  // -------------------------------------------------------------------------

  buildRoomView(forPlayerId: string): RoomView {
    const profileId = this.players.length >= 2 ? profileForPlayers(this.players.length, this.editions) : null;
    const isHouseRule = profileId ? getProfile(profileId).isHouseRule : false;
    const lobbyPlayers: LobbyPlayerView[] = this.players
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        seat: p.seat,
        isHost: p.id === this.hostPlayerId,
        isReady: p.isReady,
        isConnected: p.isConnected,
        inLobby: p.inLobby,
      }));
    const me = this.players.find((p) => p.id === forPlayerId);

    return {
      roomCode: this.code,
      status: this.status,
      hostPlayerId: this.hostPlayerId,
      maxPlayers: this.effectiveMaxPlayers(),
      profileId,
      editions: this.editions.slice(),
      isHouseRule,
      firstPlayerId: this.firstPlayerId,
      players: lobbyPlayers,
      youId: forPlayerId,
      youInLobby: this.status === 'lobby' || (me?.inLobby ?? false),
      lobbyExpiresAt: this.status === 'lobby' ? this.lobbyExpiresAt : null,
      game: this.game ? projectState(this.game, forPlayerId) : null,
    };
  }

  broadcastRoomState(): void {
    for (const p of this.players) {
      if (!p.socket) continue;
      p.socket.emit('room:state', this.buildRoomView(p.id));
    }
  }

  // -------------------------------------------------------------------------
  // Timers
  // -------------------------------------------------------------------------

  private scheduleNextGameTimer(): void {
    this.clearGameTimer();
    if (!this.game) return;
    const deadline = nextDeadline(this.game);
    if (deadline === null) return;
    const delay = Math.max(0, deadline - Date.now()) + 15;
    this.gameTimer = setTimeout(() => {
      void this.enqueue(() => {
        if (!this.game || this.status !== 'playing') return;
        const now = Date.now();
        const res = applyCommand(this.game, { type: 'TICK', now }, this.makeCtx(now));
        if (res.ok) {
          this.game = res.state;
          this.syncPostCommand(res.events);
        }
      });
    }, delay);
  }

  private clearGameTimer(): void {
    if (this.gameTimer) {
      clearTimeout(this.gameTimer);
      this.gameTimer = null;
    }
  }

  private scheduleHostTransfer(): void {
    this.clearHostTransferTimer();
    this.hostTransferTimer = setTimeout(() => {
      void this.enqueue(() => {
        const currentHost = this.players.find((p) => p.id === this.hostPlayerId);
        if (currentHost && currentHost.isConnected) return;
        this.transferHostNow();
        this.broadcastRoomState();
      });
    }, HOST_TRANSFER_DELAY_MS);
  }

  private transferHostNow(): void {
    this.clearHostTransferTimer();
    const candidates = this.players
      .filter((p) => p.id !== this.hostPlayerId && p.isConnected)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    const nextHost = candidates[0] ?? this.players.find((p) => p.id !== this.hostPlayerId);
    if (nextHost) {
      this.hostPlayerId = nextHost.id;
      nextHost.isReady = true;
    }
  }

  private clearHostTransferTimer(): void {
    if (this.hostTransferTimer) {
      clearTimeout(this.hostTransferTimer);
      this.hostTransferTimer = null;
    }
  }

  private scheduleEmptyTimerIfNeeded(): void {
    const anyConnected = this.players.some((p) => p.isConnected);
    if (anyConnected) {
      this.clearEmptyTimer();
      return;
    }
    if (this.emptyRoomTimer) return;
    this.emptyRoomTimer = setTimeout(() => {
      this.dispose();
      this.onExpired(this.code);
    }, EMPTY_ROOM_TTL_MS);
  }

  private clearEmptyTimer(): void {
    if (this.emptyRoomTimer) {
      clearTimeout(this.emptyRoomTimer);
      this.emptyRoomTimer = null;
    }
  }

  private scheduleLobbyIdleClose(): void {
    this.clearLobbyIdleTimer();
    this.lobbyExpiresAt = Date.now() + this.lobbyIdleTimeoutMs;
    this.lobbyIdleTimer = setTimeout(() => {
      void this.enqueue(() => {
        this.lobbyIdleTimer = null;
        if (this.status === 'lobby') {
          this.closeRoom('Phòng đã tự đóng sau 15 phút chờ chưa bắt đầu trò chơi.', 'LOBBY_TIMEOUT');
        }
      });
    }, this.lobbyIdleTimeoutMs);
  }

  private clearLobbyIdleTimer(): void {
    if (this.lobbyIdleTimer) {
      clearTimeout(this.lobbyIdleTimer);
      this.lobbyIdleTimer = null;
    }
    this.lobbyExpiresAt = null;
  }

  dispose(): void {
    this.clearGameTimer();
    this.clearHostTransferTimer();
    this.clearSoloCloseTimer();
    this.clearEmptyTimer();
    this.clearLobbyIdleTimer();
    for (const p of this.players) {
      if (p.avatarExpireTimer) {
        clearTimeout(p.avatarExpireTimer);
        p.avatarExpireTimer = null;
      }
      p.avatar = null;
      this.onSessionRevoked(p.tokenHash);
      p.socket?.disconnect('ROOM_CLOSED');
    }
    this.players.length = 0;
  }
}
