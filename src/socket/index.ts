import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { COOKIE_NAME, JWT_SECRET } from '../config.js';
import { withTransaction, type AppDatabase } from '../db/database.js';
import { verifyJwt } from '../utils/auth.js';

export interface RealtimeHub {
  io: SocketIOServer;
  isUserOnline: (userId: string) => boolean;
  emitToUser: (userId: string, event: string, payload: unknown) => void;
}

interface AuthedSocket extends Socket {
  data: {
    userId?: string;
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) result[k] = decodeURIComponent(v);
  }
  return result;
}

export function createSocketServer(
  httpServer: HttpServer,
  db: AppDatabase,
  secret = JWT_SECRET,
  corsOrigin: boolean | string[] = true,
): RealtimeHub {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: corsOrigin,
      credentials: true,
    },
  });

  const onlineSockets = new Map<string, Set<string>>();

  const isUserOnline = (userId: string): boolean => {
    const sockets = onlineSockets.get(userId);
    return Boolean(sockets && sockets.size > 0);
  };

  const emitToUser = (userId: string, event: string, payload: unknown): void => {
    io.to(`user:${userId}`).emit(event, payload);
  };

  const getPartnerIdsForUser = (userId: string): string[] => {
    const rows = db
      .prepare(
        `SELECT CASE WHEN user1_id = ? THEN user2_id ELSE user1_id END AS partner_id
         FROM matches
         WHERE user1_id = ? OR user2_id = ?`,
      )
      .all(userId, userId, userId) as unknown as Array<{ partner_id: string }>;
    return rows.map((r) => r.partner_id);
  };

  io.use((socket: AuthedSocket, next) => {
    const authToken =
      typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : null;
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const token = authToken || cookies[COOKIE_NAME] || null;

    if (!token) {
      next(new Error('Authentication required'));
      return;
    }

    const payload = verifyJwt(token, secret);
    if (!payload) {
      next(new Error('Invalid token'));
      return;
    }

    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(payload.sub);
    if (!user) {
      next(new Error('User not found'));
      return;
    }

    socket.data.userId = payload.sub;
    next();
  });

  io.on('connection', (socket: AuthedSocket) => {
    const userId = socket.data.userId!;
    socket.join(`user:${userId}`);

    let set = onlineSockets.get(userId);
    const wasOffline = !set || set.size === 0;
    if (!set) {
      set = new Set();
      onlineSockets.set(userId, set);
    }
    set.add(socket.id);

    if (wasOffline) {
      for (const partnerId of getPartnerIdsForUser(userId)) {
        emitToUser(partnerId, 'presence:update', { userId, isOnline: true });
      }
    }

    socket.on('typing:start', (payload: { matchId?: string }) => {
      if (typeof payload?.matchId !== 'string' || !payload.matchId) return;
      const match = db
        .prepare('SELECT user1_id, user2_id FROM matches WHERE id = ?')
        .get(payload.matchId) as unknown as { user1_id: string; user2_id: string } | undefined;
      if (!match) return;
      if (match.user1_id !== userId && match.user2_id !== userId) return;

      const partnerId = match.user1_id === userId ? match.user2_id : match.user1_id;
      emitToUser(partnerId, 'typing:update', {
        matchId: payload.matchId,
        userId,
        isTyping: true,
      });
    });

    socket.on('typing:stop', (payload: { matchId?: string }) => {
      if (typeof payload?.matchId !== 'string' || !payload.matchId) return;
      const match = db
        .prepare('SELECT user1_id, user2_id FROM matches WHERE id = ?')
        .get(payload.matchId) as unknown as { user1_id: string; user2_id: string } | undefined;
      if (!match) return;
      if (match.user1_id !== userId && match.user2_id !== userId) return;

      const partnerId = match.user1_id === userId ? match.user2_id : match.user1_id;
      emitToUser(partnerId, 'typing:update', {
        matchId: payload.matchId,
        userId,
        isTyping: false,
      });
    });

    socket.on(
      'message:send',
      (
        payload: { matchId?: string; content?: string; tempId?: string },
        ack?: (res: { ok: boolean; message?: unknown; error?: string }) => void,
      ) => {
        const matchId = typeof payload?.matchId === 'string' ? payload.matchId : '';
        const content = typeof payload?.content === 'string' ? payload.content.trim() : '';
        if (!matchId || !content || content.length > 2000) {
          ack?.({ ok: false, error: 'Invalid message' });
          return;
        }

        const match = db
          .prepare('SELECT id, user1_id, user2_id FROM matches WHERE id = ?')
          .get(matchId) as unknown as
          | { id: string; user1_id: string; user2_id: string }
          | undefined;

        if (!match || (match.user1_id !== userId && match.user2_id !== userId)) {
          ack?.({ ok: false, error: 'Match not found' });
          return;
        }

        const messageId = crypto.randomUUID();
        const now = new Date().toISOString();

        withTransaction(db, () => {
          db.prepare(
            'INSERT INTO messages (id, match_id, sender_id, content, created_at) VALUES (?, ?, ?, ?, ?)',
          ).run(messageId, matchId, userId, content, now);
          db.prepare('UPDATE matches SET last_message_at = ? WHERE id = ?').run(now, matchId);
        });

        const messageDto = {
          id: messageId,
          matchId,
          senderId: userId,
          content,
          imageUrl: null,
          readAt: null,
          createdAt: now,
          tempId: payload.tempId,
        };

        const partnerId = match.user1_id === userId ? match.user2_id : match.user1_id;
        emitToUser(userId, 'message:new', messageDto);
        emitToUser(partnerId, 'message:new', messageDto);
        emitToUser(partnerId, 'typing:update', { matchId, userId, isTyping: false });
        ack?.({ ok: true, message: messageDto });
      },
    );

    socket.on('messages:read', (payload: { matchId?: string }) => {
      const matchId = typeof payload?.matchId === 'string' ? payload.matchId : '';
      if (!matchId) return;
      const match = db
        .prepare('SELECT id, user1_id, user2_id FROM matches WHERE id = ?')
        .get(matchId) as unknown as
        | { id: string; user1_id: string; user2_id: string }
        | undefined;
      if (!match || (match.user1_id !== userId && match.user2_id !== userId)) return;

      const now = new Date().toISOString();
      const result = db
        .prepare('UPDATE messages SET read_at = ? WHERE match_id = ? AND sender_id != ? AND read_at IS NULL')
        .run(now, matchId, userId);

      if (result.changes > 0) {
        const partnerId = match.user1_id === userId ? match.user2_id : match.user1_id;
        emitToUser(partnerId, 'messages:read', { matchId, readAt: now, readerId: userId });
      }
    });

    socket.on('disconnect', () => {
      const current = onlineSockets.get(userId);
      if (!current) return;
      current.delete(socket.id);
      if (current.size === 0) {
        onlineSockets.delete(userId);
        const now = new Date().toISOString();
        db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(now, userId);
        for (const partnerId of getPartnerIdsForUser(userId)) {
          emitToUser(partnerId, 'presence:update', {
            userId,
            isOnline: false,
            lastActiveAt: now,
          });
        }
      }
    });
  });

  return { io, isUserOnline, emitToUser };
}
