import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import {
  ICEBREAKERS,
  INTERESTS_CATALOG,
  PROMPTS_CATALOG,
  RELATIONSHIP_INTENTS,
  UPLOADS_DIR,
} from '../config.js';
import { withTransaction, type AppDatabase } from '../db/database.js';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { createImageUploadMiddleware } from '../middleware/upload.js';
import { getPhotosByUserIds, getUserPhotos, toPublicProfile, toSelfProfile, type UserRow } from '../utils/profileMapper.js';

const promptItemSchema = z.object({
  prompt: z.string().trim().min(1).max(120),
  answer: z.string().trim().min(1).max(280),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  gender: z.enum(['woman', 'man', 'nonbinary']).optional(),
  bio: z.string().trim().max(500).optional(),
  jobTitle: z.string().trim().max(60).optional(),
  company: z.string().trim().max(60).optional(),
  education: z.string().trim().max(80).optional(),
  city: z.string().trim().max(60).optional(),
  heightCm: z.number().int().min(120).max(235).nullable().optional(),
  relationshipIntent: z.string().trim().min(1).max(40).optional(),
  interests: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  prompts: z.array(promptItemSchema).max(4).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  onboardingCompleted: z.boolean().optional(),
});

const updatePreferencesSchema = z
  .object({
    interestedIn: z.enum(['women', 'men', 'everyone']).optional(),
    minAge: z.number().int().min(18).max(99).optional(),
    maxAge: z.number().int().min(18).max(99).optional(),
    maxDistanceKm: z.number().int().min(2).max(500).optional(),
    showMe: z.boolean().optional(),
  })
  .refine(
    (data) => data.minAge === undefined || data.maxAge === undefined || data.minAge <= data.maxAge,
    { message: 'Minimum age cannot exceed maximum age' },
  );

const reorderSchema = z.object({
  photoIds: z.array(z.string().min(1)).min(1).max(6),
});

export function createProfileRouter(
  db: AppDatabase,
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void,
  uploadsDir = UPLOADS_DIR,
) {
  const router = Router();
  const upload = createImageUploadMiddleware(uploadsDir);

  router.get('/meta/options', (_req, res) => {
    res.json({
      relationshipIntents: RELATIONSHIP_INTENTS,
      interestsCatalog: INTERESTS_CATALOG,
      promptsCatalog: PROMPTS_CATALOG,
      icebreakers: ICEBREAKERS,
    });
  });

  router.put('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid profile data' });
      return;
    }

    const user = req.user!;
    const d = parsed.data;

    db.prepare(
      `UPDATE users SET
        name = ?,
        gender = ?,
        bio = ?,
        job_title = ?,
        company = ?,
        education = ?,
        city = ?,
        height_cm = ?,
        relationship_intent = ?,
        interests = ?,
        prompts = ?,
        latitude = ?,
        longitude = ?,
        onboarding_completed = ?
       WHERE id = ?`,
    ).run(
      d.name ?? user.name,
      d.gender ?? user.gender,
      d.bio ?? user.bio,
      d.jobTitle ?? user.job_title,
      d.company ?? user.company,
      d.education ?? user.education,
      d.city ?? user.city,
      d.heightCm !== undefined ? d.heightCm : user.height_cm,
      d.relationshipIntent ?? user.relationship_intent,
      d.interests !== undefined ? JSON.stringify(d.interests) : user.interests,
      d.prompts !== undefined ? JSON.stringify(d.prompts) : user.prompts,
      d.latitude ?? user.latitude,
      d.longitude ?? user.longitude,
      d.onboardingCompleted !== undefined
        ? d.onboardingCompleted
          ? 1
          : 0
        : user.onboarding_completed,
      user.id,
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    const photos = getUserPhotos(db, user.id);
    res.json({ user: toSelfProfile(updated, photos) });
  });

  router.put('/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = updatePreferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid preferences' });
      return;
    }

    const user = req.user!;
    const d = parsed.data;
    const minAge = d.minAge ?? user.min_age;
    const maxAge = d.maxAge ?? user.max_age;
    if (minAge > maxAge) {
      res.status(400).json({ error: 'Minimum age cannot exceed maximum age' });
      return;
    }

    db.prepare(
      `UPDATE users SET
        interested_in = ?,
        min_age = ?,
        max_age = ?,
        max_distance_km = ?,
        show_me = ?
       WHERE id = ?`,
    ).run(
      d.interestedIn ?? user.interested_in,
      minAge,
      maxAge,
      d.maxDistanceKm ?? user.max_distance_km,
      d.showMe !== undefined ? (d.showMe ? 1 : 0) : user.show_me,
      user.id,
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    const photos = getUserPhotos(db, user.id);
    res.json({ user: toSelfProfile(updated, photos) });
  });

  router.post('/profile/complete-onboarding', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    db.prepare('UPDATE users SET onboarding_completed = 1 WHERE id = ?').run(user.id);

    // Give newly onboarded non-demo users up to 2 compatible demo likes so instant matching works out of the box
    if (!user.is_demo) {
      const existingIncoming = db
        .prepare('SELECT COUNT(*) AS cnt FROM swipes WHERE target_id = ?')
        .get(user.id) as unknown as { cnt: number };

      if (existingIncoming.cnt === 0) {
        const demos = db
          .prepare('SELECT * FROM users WHERE is_demo = 1 AND id != ?')
          .all(user.id) as unknown as UserRow[];

        const compatible = demos.filter((d) => {
          if (user.interested_in === 'women' && d.gender !== 'woman') return false;
          if (user.interested_in === 'men' && d.gender !== 'man') return false;
          return true;
        });

        const now = new Date().toISOString();
        const stmt = db.prepare(
          `INSERT INTO swipes (id, swiper_id, target_id, direction, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(swiper_id, target_id) DO NOTHING`,
        );
        compatible.slice(0, 2).forEach((demoUser, idx) => {
          stmt.run(
            crypto.randomUUID(),
            demoUser.id,
            user.id,
            idx === 0 ? 'super_like' : 'like',
            now,
          );
        });
      }
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    const photos = getUserPhotos(db, user.id);
    res.json({ user: toSelfProfile(updated, photos) });
  });

  router.get('/profiles/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.user!;
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.userId) as unknown as
      | UserRow
      | undefined;

    if (!target) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }

    const photosMap = getPhotosByUserIds(db, [target.id]);
    const incoming = db
      .prepare('SELECT direction FROM swipes WHERE swiper_id = ? AND target_id = ?')
      .get(target.id, viewer.id) as unknown as { direction: string } | undefined;

    res.json({
      profile: toPublicProfile(target, photosMap.get(target.id) ?? [], viewer, incoming?.direction),
    });
  });

  router.post('/profile/verify', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const photos = getUserPhotos(db, user.id);
    if (photos.length === 0) {
      res.status(400).json({ error: 'Please add at least one profile photo to verify your profile' });
      return;
    }

    db.prepare('UPDATE users SET is_verified = 1 WHERE id = ?').run(user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    res.json({ user: toSelfProfile(updated, photos) });
  });

  router.post('/profile/photos', requireAuth, (req: AuthenticatedRequest, res) => {
    upload.single('photo')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Photo upload failed' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'Please choose an image file to upload' });
        return;
      }

      const user = req.user!;
      const existingPhotos = getUserPhotos(db, user.id);
      if (existingPhotos.length >= 6) {
        fs.unlink(req.file.path, () => undefined);
        res.status(400).json({ error: 'Maximum 6 photos allowed per profile' });
        return;
      }

      const photoId = crypto.randomUUID();
      const url = `/uploads/${req.file.filename}`;
      const position = existingPhotos.length;
      const now = new Date().toISOString();

      db.prepare('INSERT INTO photos (id, user_id, url, position, created_at) VALUES (?, ?, ?, ?, ?)').run(
        photoId,
        user.id,
        url,
        position,
        now,
      );

      const photos = getUserPhotos(db, user.id);
      const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
      res.status(201).json({
        photo: { id: photoId, url, position },
        photos,
        user: toSelfProfile(updated, photos),
      });
    });
  });

  router.put('/profile/photos/reorder', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = reorderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid photo order payload' });
      return;
    }

    const user = req.user!;
    const existing = getUserPhotos(db, user.id);
    const existingIds = new Set(existing.map((p) => p.id));

    if (
      parsed.data.photoIds.length !== existing.length ||
      parsed.data.photoIds.some((id) => !existingIds.has(id))
    ) {
      res.status(400).json({ error: 'Photo list does not match your current photos' });
      return;
    }

    withTransaction(db, () => {
      const stmt = db.prepare('UPDATE photos SET position = ? WHERE id = ? AND user_id = ?');
      parsed.data.photoIds.forEach((photoId, idx) => {
        stmt.run(idx, photoId, user.id);
      });
    });

    const photos = getUserPhotos(db, user.id);
    res.json({ photos, user: toSelfProfile(user, photos) });
  });

  router.delete('/profile/photos/:photoId', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { photoId } = req.params;

    const photo = db
      .prepare('SELECT id, url FROM photos WHERE id = ? AND user_id = ?')
      .get(photoId, user.id) as unknown as { id: string; url: string } | undefined;

    if (!photo) {
      res.status(404).json({ error: 'Photo not found' });
      return;
    }

    withTransaction(db, () => {
      db.prepare('DELETE FROM photos WHERE id = ? AND user_id = ?').run(photoId, user.id);
      const remaining = getUserPhotos(db, user.id);
      const stmt = db.prepare('UPDATE photos SET position = ? WHERE id = ?');
      remaining.forEach((p, idx) => stmt.run(idx, p.id));
    });

    if (photo.url.startsWith('/uploads/')) {
      const filePath = path.join(uploadsDir, path.basename(photo.url));
      fs.unlink(filePath, () => undefined);
    }

    const photos = getUserPhotos(db, user.id);
    res.json({ photos, user: toSelfProfile(user, photos) });
  });

  return router;
}
