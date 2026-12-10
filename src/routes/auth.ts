import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { COOKIE_NAME, JWT_SECRET } from '../config.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import { calculateAge, hashPassword, signJwt, verifyPassword } from '../utils/auth.js';
import { getUserPhotos, toSelfProfile, type UserRow } from '../utils/profileMapper.js';

const registerSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(40),
  birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Birthdate must be YYYY-MM-DD'),
  gender: z.enum(['woman', 'man', 'nonbinary']),
  interestedIn: z.enum(['women', 'men', 'everyone']).optional(),
  city: z.string().trim().max(60).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwarded = req.get('x-forwarded-proto');
  return typeof forwarded === 'string' && forwarded.split(',')[0]?.trim().toLowerCase() === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    maxAge: 1000 * 60 * 60 * 24 * 14,
    path: '/',
  });
}

export function createAuthRouter(
  db: AppDatabase,
  requireAuth: (req: AuthenticatedRequest, res: Response, next: () => void) => void,
  secret = JWT_SECRET,
) {
  const router = Router();

  router.get('/demo-accounts', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.name, u.birthdate, u.gender, u.city, u.job_title,
          (SELECT url FROM photos p WHERE p.user_id = u.id ORDER BY p.position ASC LIMIT 1) AS photo_url
         FROM users u
         WHERE u.is_demo = 1 AND u.email IN ('maya@ember.app', 'aarav@ember.app')
         ORDER BY u.name ASC`,
      )
      .all() as unknown as Array<{
      id: string;
      email: string;
      name: string;
      birthdate: string;
      gender: string;
      city: string;
      job_title: string;
      photo_url: string | null;
    }>;

    res.json({
      accounts: rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        age: calculateAge(r.birthdate),
        gender: r.gender,
        city: r.city,
        jobTitle: r.job_title,
        photoUrl: r.photo_url,
      })),
    });
  });

  router.post('/register', (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid registration data' });
      return;
    }

    const { email, password, name, birthdate, gender, interestedIn, city } = parsed.data;
    const age = calculateAge(birthdate);
    if (age < 18 || age > 100) {
      res.status(400).json({ error: 'You must be at least 18 years old to join Ember' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);
    const defaultInterested = interestedIn ?? (gender === 'woman' ? 'men' : gender === 'man' ? 'women' : 'everyone');

    db.prepare(
      `INSERT INTO users (
        id, email, password_hash, name, birthdate, gender, interested_in, city,
        last_active_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, email, passwordHash, name, birthdate, gender, defaultInterested, city ?? 'Mumbai', now, now);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
    const photos = getUserPhotos(db, id);
    const token = signJwt(id, secret);
    setSessionCookie(req, res, token);

    res.status(201).json({
      token,
      user: toSelfProfile(user, photos),
    });
  });

  router.post('/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email and password' });
      return;
    }

    const { email, password } = parsed.data;
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as unknown as
      | UserRow
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(now, user.id);
    user.last_active_at = now;

    const photos = getUserPhotos(db, user.id);
    const token = signJwt(user.id, secret);
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: toSelfProfile(user, photos),
    });
  });

  router.post('/logout', (req, res) => {
    res.clearCookie(COOKIE_NAME, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttpsRequest(req),
    });
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const photos = getUserPhotos(db, user.id);
    res.json({ user: toSelfProfile(user, photos) });
  });

  return router;
}
