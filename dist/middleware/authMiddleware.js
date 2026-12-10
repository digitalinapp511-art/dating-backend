import { COOKIE_NAME, JWT_SECRET } from '../config.js';
import { verifyJwt } from '../utils/auth.js';
export function extractTokenFromRequest(req) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        if (token)
            return token;
    }
    const cookieToken = req.cookies?.[COOKIE_NAME];
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
        return cookieToken;
    }
    return null;
}
export function createAuthMiddleware(db, secret = JWT_SECRET) {
    return function requireAuth(req, res, next) {
        const token = extractTokenFromRequest(req);
        if (!token) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        const payload = verifyJwt(token, secret);
        if (!payload) {
            res.status(401).json({ error: 'Invalid or expired session' });
            return;
        }
        const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
        if (!user) {
            res.status(401).json({ error: 'Account no longer exists' });
            return;
        }
        const now = new Date().toISOString();
        db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(now, user.id);
        user.last_active_at = now;
        req.userId = user.id;
        req.user = user;
        next();
    };
}
