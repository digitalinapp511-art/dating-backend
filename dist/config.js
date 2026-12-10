import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const SERVER_ROOT = path.resolve(__dirname, '..');
const parsedPort = Number(process.env.PORT);
export const DEFAULT_PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3001;
export const DEV_JWT_SECRET = 'ember-local-dev-secret-change-in-prod-2026';
export const JWT_SECRET = process.env.JWT_SECRET?.trim() || DEV_JWT_SECRET;
export const COOKIE_NAME = 'ember_token';
export const DEFAULT_DB_PATH = process.env.DB_PATH?.trim() || path.join(SERVER_ROOT, 'data', 'dating.db');
export const UPLOADS_DIR = process.env.UPLOADS_DIR?.trim() || path.join(SERVER_ROOT, 'uploads');
export const SEED_PHOTOS_DIR = process.env.SEED_PHOTOS_DIR?.trim() || path.join(SERVER_ROOT, 'public', 'seed-photos');
export const CLIENT_DIST_DIR = path.resolve(SERVER_ROOT, '../client/dist');
export function resolveCorsOrigin() {
    const raw = process.env.CORS_ORIGIN?.trim();
    if (!raw || raw === '*')
        return true;
    const list = raw
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
    return list.length > 0 ? list : true;
}
export const RELATIONSHIP_INTENTS = [
    { id: 'long_term', label: 'Long-term partner', emoji: '💫' },
    { id: 'long_term_open', label: 'Long-term, open to short', emoji: '✨' },
    { id: 'short_term_fun', label: 'Short-term fun', emoji: '🔥' },
    { id: 'new_friends', label: 'New friends', emoji: '☕' },
    { id: 'figuring_out', label: 'Still figuring it out', emoji: '🌿' },
];
export const INTERESTS_CATALOG = [
    'Specialty Coffee',
    'Hiking & Trails',
    'Indie Music',
    'Film & Cinema',
    'Street Food',
    'Cooking',
    'Photography',
    'Travel',
    'Reading',
    'Fitness & Gym',
    'Yoga & Mindfulness',
    'Art Galleries',
    'Live Concerts',
    'Board Games',
    'Tech & Startups',
    'Cycling',
    'Dogs & Pets',
    'Stand-up Comedy',
    'Architecture',
    'Vinyl Records',
    'Baking',
    'Road Trips',
    'Late Night Drives',
    'Podcasts',
];
export const PROMPTS_CATALOG = [
    'My ideal Sunday looks like...',
    'Two truths and a lie',
    'Green flag I look for',
    'I get way too competitive about',
    'The way to my heart is',
    'Unpopular opinion I stand by',
    'A spontaneous thing I did recently',
    'We will get along instantly if',
    'My go-to comfort food spot',
    'Currently obsessed with',
];
export const ICEBREAKERS = [
    'What is the best meal you have had recently?',
    'Which of your prompt answers deserves the full story?',
    'Coffee walk, art gallery, or street food crawl for a first hangout?',
    'What song has been on repeat for you all week?',
];
