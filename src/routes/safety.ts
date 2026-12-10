import crypto from 'node:crypto';
import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { withTransaction, type AppDatabase } from '../db/database.js';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import type { RealtimeHub } from '../socket/index.js';
import { orderedUserPair } from '../utils/auth.js';

const blockSchema = z.object({
  userId: z.string().min(1),
});

const reportSchema = z.object({
  userId: z.string().min(1),
  reason: z.enum([
    'fake_profile',
    'inappropriate_content',
    'harassment',
    'spam',
    'underage',
    'other',
  ]),
  details: z.string().trim().max(500).optional(),
  alsoBlock: z.boolean().optional(),
});

export function createSafetyRouter(
  db: AppDatabase,
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void,
  hub: RealtimeHub,
) {
  const router = Router();

  function blockUserPair(blockerId: string, blockedId: string): string | null {
    const now = new Date().toISOString();
    const [u1, u2] = orderedUserPair(blockerId, blockedId);
    let removedMatchId: string | null = null;

    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO blocks (id, blocker_id, blocked_id, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(blocker_id, blocked_id) DO NOTHING`,
      ).run(crypto.randomUUID(), blockerId, blockedId, now);

      const match = db
        .prepare('SELECT id FROM matches WHERE user1_id = ? AND user2_id = ?')
        .get(u1, u2) as unknown as { id: string } | undefined;
      if (match) {
        removedMatchId = match.id;
        db.prepare('DELETE FROM matches WHERE id = ?').run(match.id);
      }
    });

    if (removedMatchId) {
      hub.emitToUser(blockerId, 'match:removed', { matchId: removedMatchId });
      hub.emitToUser(blockedId, 'match:removed', { matchId: removedMatchId });
    }

    return removedMatchId;
  }

  router.get('/safety/blocks', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const rows = db
      .prepare(
        `SELECT u.id, u.name, u.city, b.created_at AS blocked_at,
          (SELECT url FROM photos p WHERE p.user_id = u.id ORDER BY p.position ASC LIMIT 1) AS photo_url
         FROM blocks b
         JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = ?
         ORDER BY b.created_at DESC`,
      )
      .all(viewer.id) as unknown as Array<{
      id: string;
      name: string;
      city: string;
      blocked_at: string;
      photo_url: string | null;
    }>;

    res.json({
      blocks: rows.map((r) => ({
        userId: r.id,
        name: r.name,
        city: r.city,
        blockedAt: r.blocked_at,
        photoUrl: r.photo_url,
      })),
    });
  });

  router.post('/safety/block', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = blockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }

    const viewer = req.user!;
    const { userId } = parsed.data;
    if (userId === viewer.id) {
      res.status(400).json({ error: 'Cannot block yourself' });
      return;
    }

    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const removedMatchId = blockUserPair(viewer.id, userId);
    res.json({ ok: true, removedMatchId });
  });

  router.delete('/safety/block/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(
      viewer.id,
      req.params.userId,
    );
    res.json({ ok: true });
  });

  router.post('/safety/report', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report submission' });
      return;
    }

    const viewer = req.user!;
    const { userId, reason, details, alsoBlock } = parsed.data;
    if (userId === viewer.id) {
      res.status(400).json({ error: 'Cannot report yourself' });
      return;
    }

    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO reports (id, reporter_id, reported_id, reason, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(crypto.randomUUID(), viewer.id, userId, reason, details ?? '', now);

    if (alsoBlock !== false) {
      blockUserPair(viewer.id, userId);
    }

    res.status(201).json({ ok: true });
  });

  return router;
}
