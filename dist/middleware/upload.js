import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { UPLOADS_DIR } from '../config.js';
const ALLOWED_MIME_TYPES = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
]);
export function createImageUploadMiddleware(uploadsDir = UPLOADS_DIR) {
    fs.mkdirSync(uploadsDir, { recursive: true });
    const storage = multer.diskStorage({
        destination: (_req, _file, cb) => {
            cb(null, uploadsDir);
        },
        filename: (_req, file, cb) => {
            const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
            const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
            cb(null, `${Date.now()}-${crypto.randomUUID()}${safeExt}`);
        },
    });
    return multer({
        storage,
        limits: {
            fileSize: 5 * 1024 * 1024, // 5 MB
        },
        fileFilter: (_req, file, cb) => {
            if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
                cb(new Error('Only JPG, PNG, WebP, and GIF images are allowed'));
                return;
            }
            cb(null, true);
        },
    });
}
