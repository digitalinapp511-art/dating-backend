import crypto from 'node:crypto';
import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { UPLOADS_DIR } from '../config.js';
import { withTransaction, type AppDatabase } from '../db/database.js';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { createImageUploadMiddleware } from '../middleware/upload.js';
import type { RealtimeHub } from '../socket/index.js';
import { getPhotosByUserIds, getUserPhotos, toPublicProfile, type UserRow } from '../utils/profileMapper.js';

const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

interface MatchRow {
  id: string;
  user1_id: string;
  user2_id: string;
  is_super_like: number;
  created_at: string;
  last_message_at: string | null;
}

interface MessageRow {
  id: string;
  match_id: string;
  sender_id: string;
  content: string;
  image_url: string | null;
  read_at: string | null;
  created_at: string;
}

function toMessageDto(row: MessageRow) {
  return {
    id: row.id,
    matchId: row.match_id,
    senderId: row.sender_id,
    content: row.content,
    imageUrl: row.image_url,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export function createMatchesRouter(
  db: AppDatabase,
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void,
  hub: RealtimeHub,
  uploadsDir = UPLOADS_DIR,
) {
  const router = Router();
  const upload = createImageUploadMiddleware(uploadsDir);

  function getAuthorizedMatch(matchId: string, userId: string): MatchRow | null {
    const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId) as unknown as
      | MatchRow
      | undefined;
    if (!match) return null;
    if (match.user1_id !== userId && match.user2_id !== userId) return null;
    return match;
  }

  router.get('/matches', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const matches = db
      .prepare(
        `SELECT m.*
         FROM matches m
         WHERE (m.user1_id = ? OR m.user2_id = ?)
           AND NOT EXISTS (
             SELECT 1 FROM blocks b
             WHERE (b.blocker_id = m.user1_id AND b.blocked_id = m.user2_id)
                OR (b.blocker_id = m.user2_id AND b.blocked_id = m.user1_id)
           )
         ORDER BY COALESCE(m.last_message_at, m.created_at) DESC`,
      )
      .all(viewer.id, viewer.id) as unknown as MatchRow[];

    const partnerIds = matches.map((m) => (m.user1_id === viewer.id ? m.user2_id : m.user1_id));
    if (partnerIds.length === 0) {
      res.json({ matches: [] });
      return;
    }

    const placeholders = partnerIds.map(() => '?').join(',');
    const partnerRows = db
      .prepare(`SELECT * FROM users WHERE id IN (${placeholders})`)
      .all(...partnerIds) as unknown as UserRow[];
    const partnerMap = new Map(partnerRows.map((p) => [p.id, p]));
    const photosMap = getPhotosByUserIds(db, partnerIds);

    const lastMessageStmt = db.prepare(
      'SELECT * FROM messages WHERE match_id = ? ORDER BY created_at DESC LIMIT 1',
    );
    const unreadStmt = db.prepare(
      'SELECT COUNT(*) AS cnt FROM messages WHERE match_id = ? AND sender_id != ? AND read_at IS NULL',
    );

    const items = matches
      .map((match) => {
        const partnerId = match.user1_id === viewer.id ? match.user2_id : match.user1_id;
        const partnerRow = partnerMap.get(partnerId);
        if (!partnerRow) return null;

        const lastMsg = lastMessageStmt.get(match.id) as unknown as MessageRow | undefined;
        const unreadRow = unreadStmt.get(match.id, viewer.id) as unknown as { cnt: number };

        return {
          id: match.id,
          isSuperLike: Boolean(match.is_super_like),
          createdAt: match.created_at,
          lastMessageAt: match.last_message_at,
          lastMessage: lastMsg ? toMessageDto(lastMsg) : null,
          unreadCount: Number(unreadRow?.cnt ?? 0),
          partner: {
            ...toPublicProfile(partnerRow, photosMap.get(partnerId) ?? [], viewer),
            isOnline: hub.isUserOnline(partnerId),
          },
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    res.json({ matches: items });
  });

  router.get('/matches/:matchId', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const match = getAuthorizedMatch(req.params.matchId, viewer.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const partnerId = match.user1_id === viewer.id ? match.user2_id : match.user1_id;
    const partner = db.prepare('SELECT * FROM users WHERE id = ?').get(partnerId) as unknown as
      | UserRow
      | undefined;
    if (!partner) {
      res.status(404).json({ error: 'Partner account not found' });
      return;
    }

    res.json({
      match: {
        id: match.id,
        isSuperLike: Boolean(match.is_super_like),
        createdAt: match.created_at,
        lastMessageAt: match.last_message_at,
        partner: {
          ...toPublicProfile(partner, getUserPhotos(db, partner.id), viewer),
          isOnline: hub.isUserOnline(partner.id),
        },
      },
    });
  });

  router.delete('/matches/:matchId', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const match = getAuthorizedMatch(req.params.matchId, viewer.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const partnerId = match.user1_id === viewer.id ? match.user2_id : match.user1_id;
    withTransaction(db, () => {
      db.prepare('DELETE FROM matches WHERE id = ?').run(match.id);
      // Also mark as pass so they don't immediately re-appear as a match unless desired
      db.prepare(
        `INSERT INTO swipes (id, swiper_id, target_id, direction, created_at)
         VALUES (?, ?, ?, 'pass', ?)
         ON CONFLICT(swiper_id, target_id) DO UPDATE SET direction = 'pass', created_at = excluded.created_at`,
      ).run(crypto.randomUUID(), viewer.id, partnerId, new Date().toISOString());
    });

    hub.emitToUser(viewer.id, 'match:removed', { matchId: match.id });
    hub.emitToUser(partnerId, 'match:removed', { matchId: match.id });
    res.json({ ok: true });
  });

  router.get('/matches/:matchId/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const match = getAuthorizedMatch(req.params.matchId, viewer.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const rows = db
      .prepare('SELECT * FROM messages WHERE match_id = ? ORDER BY created_at ASC')
      .all(match.id) as unknown as MessageRow[];

    res.json({ messages: rows.map(toMessageDto) });
  });

  router.post('/matches/:matchId/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const match = getAuthorizedMatch(req.params.matchId, viewer.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid message' });
      return;
    }

    const messageId = crypto.randomUUID();
    const now = new Date().toISOString();

    withTransaction(db, () => {
      db.prepare(
        'INSERT INTO messages (id, match_id, sender_id, content, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(messageId, match.id, viewer.id, parsed.data.content, now);
      db.prepare('UPDATE matches SET last_message_at = ? WHERE id = ?').run(now, match.id);
    });

    const message = {
      id: messageId,
      matchId: match.id,
      senderId: viewer.id,
      content: parsed.data.content,
      imageUrl: null,
      readAt: null,
      createdAt: now,
    };

    const partnerId = match.user1_id === viewer.id ? match.user2_id : match.user1_id;
    hub.emitToUser(viewer.id, 'message:new', message);
    hub.emitToUser(partnerId, 'message:new', message);

    res.status(201).json({ message });
  });

  router.post('/matches/:matchId/image', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const match = getAuthorizedMatch(req.params.matchId, viewer.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    upload.single('image')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Image upload failed' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Please select an image' });
        return;
      }

      const caption = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 500) : '';
      const imageUrl = `/uploads/${req.file.filename}`;
      const messageId = crypto.randomUUID();
      const now = new Date().toISOString();

      withTransaction(db, () => {
        db.prepare(
          'INSERT INTO messages (id, match_id, sender_id, content, image_url, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(messageId, match.id, viewer.id, caption, imageUrl, now);
        db.prepare('UPDATE matches SET last_message_at = ? WHERE id = ?').run(now, match.id);
      });

      const message = {
        id: messageId,
        matchId: match.id,
        senderId: viewer.id,
        content: caption,
        imageUrl,
        readAt: null,
        createdAt: now,
      };

      const partnerId = match.user1_id === viewer.id ? match.user2_id : match.user1_id;
      hub.emitToUser(viewer.id, 'message:new', message);
      hub.emitToUser(partnerId, 'message:new', message);

      res.status(201).json({ message });
    });
  });

  router.post('/matches/:matchId/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const match = getAuthorizedMatch(req.params.matchId, viewer.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const now = new Date().toISOString();
    const result = db
      .prepare('UPDATE messages SET read_at = ? WHERE match_id = ? AND sender_id != ? AND read_at IS NULL')
      .run(now, match.id, viewer.id);

    if (result.changes > 0) {
      const partnerId = match.user1_id === viewer.id ? match.user2_id : match.user1_id;
      hub.emitToUser(partnerId, 'messages:read', {
        matchId: match.id,
        readAt: now,
        readerId: viewer.id,
      });
    }

    res.json({ ok: true, updated: Number(result.changes) });
  });

  return router;
}
