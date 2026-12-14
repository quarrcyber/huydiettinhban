import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { createPersistence } from './db/persistence.js';
import {
  AlterFuturePayloadSchema,
  ChooseDiscardPayloadSchema,
  CreateRoomBodySchema,
  DrawPayloadSchema,
  GarbageGivePayloadSchema,
  JoinRoomBodySchema,
  LobbyKickPayloadSchema,
  LobbyReadyPayloadSchema,
  LobbySetEditionsPayloadSchema,
  LobbySetFirstPlayerPayloadSchema,
  NopePayloadSchema,
  PassPayloadSchema,
  PickCardPayloadSchema,
  PlaceKittenPayloadSchema,
  PlayCardsPayloadSchema,
  ReorderHandPayloadSchema,
  RespondFavorPayloadSchema,
  RoomCodeSchema,
  ShuffleDeckPayloadSchema,
  type AckResponse,
} from '@ek/protocol';
import { RoomManager } from './roomManager.js';

const RATE_LIMIT_WINDOW_MS = 1000;
const RATE_LIMIT_MAX_COMMANDS = 20;

interface RateBucket {
  windowStart: number;
  count: number;
}

function allowRate(bucket: RateBucket, now: number): boolean {
  if (now - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    bucket.windowStart = now;
    bucket.count = 1;
    return true;
  }
  bucket.count += 1;
  return bucket.count <= RATE_LIMIT_MAX_COMMANDS;
}

export interface ServerBundle {
  app: FastifyInstance;
  io: SocketIOServer;
  rooms: RoomManager;
}

export async function createServer(opts?: { publicOrigin?: string; corsOrigin?: string | boolean }): Promise<ServerBundle> {
  const publicOrigin = opts?.publicOrigin ?? process.env.PUBLIC_ORIGIN ?? 'http://localhost:5173';
  const corsOrigin = opts?.corsOrigin ?? (process.env.CORS_ORIGIN || true);

  const app = Fastify({ logger: false });
  await app.register(cors, { origin: corsOrigin });

  const persistence = createPersistence();
  const rooms = new RoomManager(persistence);
  if (persistence.enabled) {
    void persistence.seedCatalog().catch((err: unknown) => console.error('[persistence] seedCatalog failed:', err));
    const restoredCount = await rooms.restoreFromPersistence().catch((err: unknown) => {
      console.error('[persistence] restoreFromPersistence failed:', err);
      return 0;
    });
    if (restoredCount > 0) console.log(`[persistence] restored ${restoredCount} active room(s)`);
  }

  // Production single-container SPA serving (M10): serve apps/web/dist when built & present.
  const webDistDir = resolve(process.cwd(), process.env.WEB_DIST_DIR ?? '../web/dist');
  const hasWebDist = existsSync(resolve(webDistDir, 'index.html'));
  if (hasWebDist) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes('assets')) {
          res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        } else if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    });
  }

  // -------------------------------------------------------------------------
  // REST API (M3 §2 & §4.5)
  // -------------------------------------------------------------------------

  app.get('/health', async () => ({ ok: true }));

  app.post('/api/rooms', async (req, reply) => {
    const parsed = CreateRoomBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        code: 'INVALID_PAYLOAD',
        message: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.',
      });
    }
    const created = rooms.createRoom(parsed.data.nickname, parsed.data.maxPlayers, publicOrigin, parsed.data.avatar);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { code: string } }>('/api/rooms/:code', async (req, reply) => {
    const parsed = RoomCodeSchema.safeParse(req.params.code);
    if (!parsed.success) {
      return reply.code(400).send({ exists: false, roomCode: req.params.code });
    }
    return reply.send(rooms.checkRoom(parsed.data));
  });

  app.post<{ Params: { code: string } }>('/api/rooms/:code/join', async (req, reply) => {
    const codeParsed = RoomCodeSchema.safeParse(req.params.code);
    if (!codeParsed.success) {
      return reply.code(404).send({ ok: false, code: 'ROOM_NOT_FOUND', message: 'Phòng không tồn tại.' });
    }
    const bodyParsed = JoinRoomBodySchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return reply.code(400).send({
        ok: false,
        code: 'INVALID_PAYLOAD',
        message: bodyParsed.error.issues[0]?.message ?? 'Tên hiển thị không hợp lệ.',
      });
    }
    const room = rooms.getRoom(codeParsed.data);
    if (!room) {
      return reply.code(404).send({ ok: false, code: 'ROOM_NOT_FOUND', message: 'Phòng không tồn tại.' });
    }
    const result = await room.enqueue(() => room.joinLobby(bodyParsed.data.nickname, bodyParsed.data.avatar));
    if (!result.ok) {
      const status = result.code === 'NICKNAME_TAKEN' ? 409 : 400;
      return reply.code(status).send(result);
    }
    return reply.code(200).send({
      roomCode: room.code,
      playerId: result.data!.playerId,
      sessionToken: result.data!.sessionToken,
      room: result.data!.room,
    });
  });

  // -------------------------------------------------------------------------
  // Socket.IO 4 gateway (M3 §4.1, §4.2, §4.4)
  // -------------------------------------------------------------------------

  const io = new SocketIOServer(app.server, {
    cors: { origin: corsOrigin },
    // Generous pingTimeout prevents background browser tabs or brief Wi-Fi drops from disconnecting mid-match.
    pingInterval: 25_000,
    pingTimeout: 60_000,
  });

  io.use((socket, next) => {
    const auth = socket.handshake.auth as { roomCode?: unknown; sessionToken?: unknown } | undefined;
    if (typeof auth?.roomCode !== 'string' || typeof auth?.sessionToken !== 'string') {
      return next(new Error('UNAUTHORIZED'));
    }
    const session = rooms.resolveSession(auth.sessionToken, auth.roomCode);
    if (!session) return next(new Error('UNAUTHORIZED'));
    socket.data.roomCode = session.roomCode;
    socket.data.playerId = session.playerId;
    return next();
  });

  io.on('connection', (socket: Socket) => {
    const roomCode = socket.data.roomCode as string;
    const playerId = socket.data.playerId as string;
    const room = rooms.getRoom(roomCode);
    if (!room) {
      socket.disconnect(true);
      return;
    }

    const rateBucket: RateBucket = { windowStart: Date.now(), count: 0 };

    const wrapHandler = <T>(
      handler: (payload: T) => Promise<AckResponse> | AckResponse,
    ) => {
      return async (payload: T, ack?: (res: AckResponse) => void) => {
        const respond = (res: AckResponse) => {
          if (typeof ack === 'function') ack(res);
        };
        if (!allowRate(rateBucket, Date.now())) {
          respond({ ok: false, code: 'RATE_LIMITED', message: 'Thao tác quá nhanh, vui lòng thử lại.' });
          return;
        }
        try {
          const res = await room.enqueue(() => handler(payload));
          respond(res);
        } catch {
          respond({ ok: false, code: 'INTERNAL_ERROR', message: 'Lỗi xử lý phía máy chủ.' });
        }
      };
    };

    void room.enqueue(() => {
      room.attachSocket(playerId, {
        id: socket.id,
        emit: (event, payload) => socket.emit(event, payload),
        disconnect: () => socket.disconnect(true),
      });
    });

    socket.on('sync:request', (_: unknown, ack?: (res: AckResponse<unknown>) => void) => {
      void room.enqueue(() => {
        const view = room.buildRoomView(playerId);
        socket.emit('room:state', view);
        if (typeof ack === 'function') ack({ ok: true, data: view });
      });
    });

    socket.on(
      'lobby:ready',
      wrapHandler((raw) => {
        const p = LobbyReadyPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.setReady(playerId, p.data.ready);
      }),
    );

    socket.on(
      'lobby:kick',
      wrapHandler((raw) => {
        const p = LobbyKickPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.kickPlayer(playerId, p.data.targetPlayerId);
      }),
    );

    socket.on(
      'lobby:setFirstPlayer',
      wrapHandler((raw) => {
        const p = LobbySetFirstPlayerPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.setFirstPlayer(playerId, p.data.firstPlayerId);
      }),
    );

    socket.on(
      'lobby:setEditions',
      wrapHandler((raw) => {
        const p = LobbySetEditionsPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.setEditions(playerId, p.data.editions);
      }),
    );

    socket.on(
      'lobby:start',
      wrapHandler(() => room.startGame(playerId)),
    );

    socket.on(
      'lobby:playAgain',
      wrapHandler(() => room.playAgain(playerId)),
    );

    socket.on(
      'room:returnLobby',
      wrapHandler(() => room.returnToLobby(playerId)),
    );

    socket.on(
      'room:leave',
      wrapHandler(() => room.leaveRoom(playerId)),
    );

    socket.on(
      'game:playCards',
      wrapHandler((raw) => {
        const p = PlayCardsPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'PLAY_CARDS',
          playerId,
          cardIds: p.data.cardIds,
          targetId: p.data.targetId,
          namedType: p.data.namedType,
        });
      }),
    );

    socket.on(
      'game:nope',
      wrapHandler((raw) => {
        const p = NopePayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'NOPE',
          playerId,
          cardId: p.data.cardId,
        });
      }),
    );

    socket.on(
      'game:pass',
      wrapHandler((raw) => {
        const p = PassPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'PASS',
          playerId,
        });
      }),
    );

    socket.on(
      'game:draw',
      wrapHandler((raw) => {
        const p = DrawPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'DRAW',
          playerId,
        });
      }),
    );

    socket.on(
      'game:placeKitten',
      wrapHandler((raw) => {
        const p = PlaceKittenPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'PLACE_KITTEN',
          playerId,
          index: p.data.index,
        });
      }),
    );

    socket.on(
      'game:respondFavor',
      wrapHandler((raw) => {
        const p = RespondFavorPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'GIVE_CARD',
          playerId,
          cardId: p.data.cardId,
        });
      }),
    );

    socket.on(
      'game:pickCard',
      wrapHandler((raw) => {
        const p = PickCardPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'PICK_CARD',
          playerId,
          index: p.data.index,
        });
      }),
    );

    socket.on(
      'game:shuffleDeck',
      wrapHandler((raw) => {
        const p = ShuffleDeckPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'SHUFFLE_DECK',
          playerId,
          done: p.data.done,
        });
      }),
    );

    socket.on(
      'game:alterFuture',
      wrapHandler((raw) => {
        const p = AlterFuturePayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'ALTER_FUTURE',
          playerId,
          order: p.data.order,
        });
      }),
    );

    socket.on(
      'game:chooseFromDiscard',
      wrapHandler((raw) => {
        const p = ChooseDiscardPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'CHOOSE_DISCARD',
          playerId,
          cardId: p.data.cardId,
        });
      }),
    );

    socket.on(
      'game:garbageGive',
      wrapHandler((raw) => {
        const p = GarbageGivePayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.handleGameCommand(playerId, p.data.commandId, p.data.expectedVersion, {
          type: 'GARBAGE_GIVE',
          playerId,
          cardId: p.data.cardId,
        });
      }),
    );

    socket.on(
      'game:reorderHand',
      wrapHandler((raw) => {
        const p = ReorderHandPayloadSchema.safeParse(raw);
        if (!p.success) return { ok: false, code: 'INVALID_PAYLOAD', message: 'Payload không hợp lệ.' };
        return room.reorderHand(playerId, p.data.cardIds);
      }),
    );

    socket.on('game:activity', () => {
      void room.enqueue(() => {
        room.markActivity(playerId);
      });
    });

    socket.on('disconnect', () => {
      void room.enqueue(() => {
        room.detachSocket(playerId, socket.id);
      });
    });
  });

  if (hasWebDist) {
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/socket.io/')) {
        return reply.code(404).send({ ok: false, code: 'NOT_FOUND', message: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  app.addHook('onClose', async () => {
    rooms.disposeAll();
    io.close();
    await persistence.close();
  });

  return { app, io, rooms };
}
