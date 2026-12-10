import crypto from 'node:crypto';
import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { withTransaction, type AppDatabase } from '../db/database.js';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import type { RealtimeHub } from '../socket/index.js';
import { calculateAge, calculateDistanceKm, orderedUserPair } from '../utils/auth.js';
import {
  getPhotosByUserIds,
  getUserPhotos,
  toPublicProfile,
  type UserRow,
} from '../utils/profileMapper.js';

const swipeSchema = z.object({
  targetId: z.string().min(1),
  direction: z.enum(['like', 'pass', 'super_like']),
});

function matchesGenderPreferences(viewer: UserRow, candidate: UserRow): boolean {
  if (viewer.interested_in === 'women' && candidate.gender !== 'woman') return false;
  if (viewer.interested_in === 'men' && candidate.gender !== 'man') return false;

  if (viewer.gender === 'woman' && candidate.interested_in === 'men') return false;
  if (viewer.gender === 'man' && candidate.interested_in === 'women') return false;
  if (viewer.gender === 'nonbinary' && candidate.interested_in !== 'everyone') return false;

  return true;
}

export function createDiscoveryRouter(
  db: AppDatabase,
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void,
  hub: RealtimeHub,
) {
  const router = Router();

  router.get('/discover', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const candidates = db
      .prepare(
        `SELECT u.*
         FROM users u
         WHERE u.id != ?
           AND u.show_me = 1
           AND u.onboarding_completed = 1
           AND NOT EXISTS (
             SELECT 1 FROM swipes s
             WHERE s.swiper_id = ? AND s.target_id = u.id
           )
           AND NOT EXISTS (
             SELECT 1 FROM blocks b
             WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
                OR (b.blocker_id = u.id AND b.blocked_id = ?)
           )`,
      )
      .all(viewer.id, viewer.id, viewer.id, viewer.id) as unknown as UserRow[];

    const incomingSwipes = db
      .prepare(
        `SELECT swiper_id, direction
         FROM swipes
         WHERE target_id = ? AND direction IN ('like', 'super_like')`,
      )
      .all(viewer.id) as unknown as Array<{ swiper_id: string; direction: string }>;

    const incomingMap = new Map(incomingSwipes.map((s) => [s.swiper_id, s.direction]));

    const filtered = candidates.filter((candidate) => {
      if (!matchesGenderPreferences(viewer, candidate)) return false;
      const age = calculateAge(candidate.birthdate);
      if (age < viewer.min_age || age > viewer.max_age) return false;
      const dist = calculateDistanceKm(
        viewer.latitude,
        viewer.longitude,
        candidate.latitude,
        candidate.longitude,
      );
      if (dist > viewer.max_distance_km) return false;
      return true;
    });

    const photosMap = getPhotosByUserIds(
      db,
      filtered.map((c) => c.id),
    );

    const profiles = filtered
      .map((c) => toPublicProfile(c, photosMap.get(c.id) ?? [], viewer, incomingMap.get(c.id)))
      .sort((a, b) => (b.compatibilityScore ?? 0) - (a.compatibilityScore ?? 0));

    const lastSwipe = db
      .prepare(
        `SELECT s.id, s.target_id
         FROM swipes s
         WHERE s.swiper_id = ?
         ORDER BY s.created_at DESC
         LIMIT 1`,
      )
      .get(viewer.id) as unknown as { id: string; target_id: string } | undefined;

    let canRewind = false;
    if (lastSwipe) {
      const [u1, u2] = orderedUserPair(viewer.id, lastSwipe.target_id);
      const existingMatch = db
        .prepare('SELECT id FROM matches WHERE user1_id = ? AND user2_id = ?')
        .get(u1, u2);
      canRewind = !existingMatch;
    }

    res.json({ profiles, canRewind });
  });

  router.post('/swipes', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = swipeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid swipe payload' });
      return;
    }

    const viewer = req.user!;
    const { targetId, direction } = parsed.data;
    if (targetId === viewer.id) {
      res.status(400).json({ error: 'Cannot swipe on yourself' });
      return;
    }

    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as unknown as
      | UserRow
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }

    const blocked = db
      .prepare(
        `SELECT id FROM blocks
         WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`,
      )
      .get(viewer.id, targetId, targetId, viewer.id);
    if (blocked) {
      res.status(403).json({ error: 'Cannot interact with blocked user' });
      return;
    }

    const now = new Date().toISOString();
    const result = withTransaction(db, () => {
      const swipeId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO swipes (id, swiper_id, target_id, direction, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(swiper_id, target_id) DO UPDATE SET
           direction = excluded.direction,
           created_at = excluded.created_at`,
      ).run(swipeId, viewer.id, targetId, direction, now);

      let createdMatch: {
        id: string;
        user1_id: string;
        user2_id: string;
        is_super_like: number;
        created_at: string;
      } | null = null;
      let newlyMatched = false;

      if (direction === 'like' || direction === 'super_like') {
        const reciprocal = db
          .prepare(
            `SELECT direction FROM swipes
             WHERE swiper_id = ? AND target_id = ? AND direction IN ('like', 'super_like')`,
          )
          .get(targetId, viewer.id) as unknown as { direction: string } | undefined;

        if (reciprocal) {
          const [u1, u2] = orderedUserPair(viewer.id, targetId);
          const existing = db
            .prepare('SELECT * FROM matches WHERE user1_id = ? AND user2_id = ?')
            .get(u1, u2) as unknown as
            | {
                id: string;
                user1_id: string;
                user2_id: string;
                is_super_like: number;
                created_at: string;
              }
            | undefined;

          if (existing) {
            createdMatch = existing;
          } else {
            const matchId = crypto.randomUUID();
            const isSuper = direction === 'super_like' || reciprocal.direction === 'super_like' ? 1 : 0;
            db.prepare(
              `INSERT INTO matches (id, user1_id, user2_id, is_super_like, created_at)
               VALUES (?, ?, ?, ?, ?)`,
            ).run(matchId, u1, u2, isSuper, now);

            createdMatch = {
              id: matchId,
              user1_id: u1,
              user2_id: u2,
              is_super_like: isSuper,
              created_at: now,
            };
            newlyMatched = true;
          }
        }
      }

      return { createdMatch, newlyMatched };
    });

    if (result.createdMatch) {
      const viewerPhotos = getUserPhotos(db, viewer.id);
      const targetPhotos = getUserPhotos(db, target.id);

      const matchForViewer = {
        id: result.createdMatch.id,
        isSuperLike: Boolean(result.createdMatch.is_super_like),
        createdAt: result.createdMatch.created_at,
        lastMessageAt: null,
        lastMessage: null,
        unreadCount: 0,
        partner: {
          ...toPublicProfile(target, targetPhotos, viewer),
          isOnline: hub.isUserOnline(target.id),
        },
      };

      const matchForTarget = {
        id: result.createdMatch.id,
        isSuperLike: Boolean(result.createdMatch.is_super_like),
        createdAt: result.createdMatch.created_at,
        lastMessageAt: null,
        lastMessage: null,
        unreadCount: 0,
        partner: {
          ...toPublicProfile(viewer, viewerPhotos, target),
          isOnline: hub.isUserOnline(viewer.id),
        },
      };

      if (result.newlyMatched) {
        hub.emitToUser(viewer.id, 'match:new', matchForViewer);
        hub.emitToUser(target.id, 'match:new', matchForTarget);
      }

      res.json({
        direction,
        matched: true,
        match: matchForViewer,
      });
      return;
    }

    res.json({
      direction,
      matched: false,
      match: null,
    });
  });

  router.post('/swipes/rewind', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const lastSwipe = db
      .prepare(
        `SELECT id, target_id, direction
         FROM swipes
         WHERE swiper_id = ?
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get(viewer.id) as unknown as { id: string; target_id: string; direction: string } | undefined;

    if (!lastSwipe) {
      res.status(404).json({ error: 'No recent swipe to rewind' });
      return;
    }

    const [u1, u2] = orderedUserPair(viewer.id, lastSwipe.target_id);
    const existingMatch = db
      .prepare('SELECT id FROM matches WHERE user1_id = ? AND user2_id = ?')
      .get(u1, u2);
    if (existingMatch) {
      res.status(400).json({ error: 'Cannot rewind a swipe that already resulted in a match' });
      return;
    }

    db.prepare('DELETE FROM swipes WHERE id = ?').run(lastSwipe.id);

    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(lastSwipe.target_id) as unknown as
      | UserRow
      | undefined;

    const profile = target
      ? toPublicProfile(target, getUserPhotos(db, target.id), viewer)
      : null;

    res.json({
      rewoundTargetId: lastSwipe.target_id,
      profile,
    });
  });

  router.get('/likes/received', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const rows = db
      .prepare(
        `SELECT u.*, s.direction AS incoming_direction, s.created_at AS liked_at
         FROM swipes s
         JOIN users u ON u.id = s.swiper_id
         WHERE s.target_id = ?
           AND s.direction IN ('like', 'super_like')
           AND NOT EXISTS (
             SELECT 1 FROM swipes mine
             WHERE mine.swiper_id = ? AND mine.target_id = u.id
           )
           AND NOT EXISTS (
             SELECT 1 FROM blocks b
             WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
                OR (b.blocker_id = u.id AND b.blocked_id = ?)
           )
         ORDER BY CASE WHEN s.direction = 'super_like' THEN 0 ELSE 1 END, s.created_at DESC`,
      )
      .all(viewer.id, viewer.id, viewer.id, viewer.id) as unknown as Array<
      UserRow & { incoming_direction: string; liked_at: string }
    >;

    const photosMap = getPhotosByUserIds(
      db,
      rows.map((r) => r.id),
    );

    const likes = rows.map((row) => ({
      ...toPublicProfile(row, photosMap.get(row.id) ?? [], viewer, row.incoming_direction),
      likedAt: row.liked_at,
    }));

    res.json({ likes });
  });

  return router;
}
