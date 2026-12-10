import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { CLIENT_DIST_DIR, DEFAULT_DB_PATH, DEV_JWT_SECRET, JWT_SECRET, resolveCorsOrigin, SEED_PHOTOS_DIR, UPLOADS_DIR, } from './config.js';
import { createDatabase } from './db/database.js';
import { seedDemoDatabase } from './db/seed.js';
import { createAuthMiddleware } from './middleware/authMiddleware.js';
import { createAuthRouter } from './routes/auth.js';
import { createDiscoveryRouter } from './routes/discovery.js';
import { createMatchesRouter } from './routes/matches.js';
import { createProfileRouter } from './routes/profile.js';
import { createSafetyRouter } from './routes/safety.js';
import { createSocketServer } from './socket/index.js';
export function createApp(options = {}) {
    const dbPath = options.dbPath ?? DEFAULT_DB_PATH;
    const jwtSecret = options.jwtSecret ?? JWT_SECRET;
    const uploadsDir = options.uploadsDir ?? UPLOADS_DIR;
    const seedPhotosDir = options.seedPhotosDir ?? SEED_PHOTOS_DIR;
    const corsOrigin = resolveCorsOrigin();
    if (process.env.NODE_ENV === 'production' && jwtSecret === DEV_JWT_SECRET) {
        console.warn('[Ember] Warning: JWT_SECRET is not set; using default secret. Set JWT_SECRET in production.');
    }
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.mkdirSync(seedPhotosDir, { recursive: true });
    const db = createDatabase(dbPath);
    if (options.seedDemo !== false) {
        seedDemoDatabase(db, seedPhotosDir);
    }
    const app = express();
    app.set('trust proxy', 1);
    app.use((req, _res, next) => {
        if (req.url.includes('//')) {
            const qIdx = req.url.indexOf('?');
            const pathname = qIdx === -1 ? req.url : req.url.slice(0, qIdx);
            const query = qIdx === -1 ? '' : req.url.slice(qIdx);
            req.url = `${pathname.replace(/\/{2,}/g, '/')}${query}`;
        }
        next();
    });
    const httpServer = http.createServer(app);
    const hub = createSocketServer(httpServer, db, jwtSecret, corsOrigin);
    const requireAuth = createAuthMiddleware(db, jwtSecret);
    app.use(cors({
        origin: corsOrigin,
        credentials: true,
    }));
    app.use(cookieParser());
    app.use(express.json({ limit: '2mb' }));
    app.use('/uploads', express.static(uploadsDir));
    app.use('/seed-photos', express.static(seedPhotosDir));
    app.get('/api/health', (_req, res) => {
        db.prepare('SELECT 1 AS ok').get();
        res.json({ ok: true, service: 'ember-api', db: 'connected', timestamp: new Date().toISOString() });
    });
    app.use('/api/auth', createAuthRouter(db, requireAuth, jwtSecret));
    app.use('/api', createProfileRouter(db, requireAuth, uploadsDir));
    app.use('/api', createDiscoveryRouter(db, requireAuth, hub));
    app.use('/api', createMatchesRouter(db, requireAuth, hub, uploadsDir));
    app.use('/api', createSafetyRouter(db, requireAuth, hub));
    app.use('/api', (_req, res) => {
        res.status(404).json({ error: 'API endpoint not found' });
    });
    if (options.serveClient !== false && fs.existsSync(CLIENT_DIST_DIR)) {
        app.use(express.static(CLIENT_DIST_DIR));
        app.get('*', (req, res, next) => {
            if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/seed-photos')) {
                next();
                return;
            }
            res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
        });
    }
    else {
        app.get('/', (_req, res) => {
            res.json({
                ok: true,
                service: 'ember-api',
                status: 'running',
                health: '/api/health',
            });
        });
    }
    app.use((err, _req, res, _next) => {
        if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
            res.status(400).json({ error: 'Invalid JSON request body' });
            return;
        }
        console.error('[Ember] Unhandled error:', err);
        res.status(500).json({ error: 'Internal server error' });
    });
    const closeDbSafely = () => {
        try {
            if (dbPath !== ':memory:') {
                db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
            }
        }
        catch {
            // Ignore checkpoint errors during shutdown
        }
        db.close();
    };
    const close = () => new Promise((resolve) => {
        hub.io.close(() => {
            if (httpServer.listening) {
                httpServer.close(() => {
                    closeDbSafely();
                    resolve();
                });
            }
            else {
                closeDbSafely();
                resolve();
            }
        });
    });
    return { app, httpServer, db, hub, close };
}
