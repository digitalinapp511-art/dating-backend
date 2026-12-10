import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_PHOTOS_DIR } from '../config.js';
import { hashPassword, orderedUserPair } from '../utils/auth.js';
function escapeXml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
function ensureLifestyleCardSvg(seedPhotosDir, filename, theme) {
    fs.mkdirSync(seedPhotosDir, { recursive: true });
    const filePath = path.join(seedPhotosDir, filename);
    if (!fs.existsSync(filePath)) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="600" height="800">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme.bg1}" />
      <stop offset="100%" stop-color="${theme.bg2}" />
    </linearGradient>
    <radialGradient id="glow" cx="75%" cy="25%" r="60%">
      <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.45" />
      <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="600" height="800" fill="url(#g)" />
  <rect width="600" height="800" fill="url(#glow)" />
  <circle cx="480" cy="150" r="140" fill="${theme.accent}" fill-opacity="0.16" />
  <circle cx="110" cy="650" r="170" fill="#ffffff" fill-opacity="0.06" />
  <rect x="44" y="56" width="160" height="42" rx="21" fill="#ffffff" fill-opacity="0.16" />
  <text x="124" y="83" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="600" fill="#ffffff">${escapeXml(theme.badge)}</text>
  <rect x="44" y="520" width="512" height="220" rx="28" fill="#0d0e12" fill-opacity="0.45" />
  <text x="76" y="592" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="700" fill="#ffffff">${escapeXml(theme.title)}</text>
  <text x="76" y="646" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="400" fill="#e5e7eb">${escapeXml(theme.subtitle)}</text>
  <line x1="76" y1="684" x2="220" y2="684" stroke="${theme.accent}" stroke-width="4" stroke-linecap="round" />
</svg>`;
        fs.writeFileSync(filePath, svg, 'utf8');
    }
    return `/seed-photos/${filename}`;
}
export const SEED_PROFILES = [
    {
        id: 'seed-maya',
        email: 'maya@ember.app',
        name: 'Maya',
        birthdate: '2001-04-18',
        gender: 'woman',
        interestedIn: 'everyone',
        bio: 'Design nerd who hunts down hidden pour-over cafes, coastal sunset walks, and indie film festivals.',
        jobTitle: 'Product Designer',
        company: 'Studio Kora',
        education: 'NID Ahmedabad',
        city: 'Bandra West',
        heightCm: 165,
        relationshipIntent: 'long_term',
        interests: ['Specialty Coffee', 'Film & Cinema', 'Photography', 'Art Galleries', 'Coastal Walks', 'Street Food'].slice(0, 5),
        prompts: [
            { prompt: 'My ideal Sunday looks like...', answer: 'Iced cortado by Carter Road, sketching in a sunny corner, and dumplings for dinner.' },
            { prompt: 'Green flag I look for', answer: 'Kindness to waiters and genuinely curating playlists for long drives.' },
        ],
        latitude: 19.0596,
        longitude: 72.8295,
        primaryPhotoFile: 'maya.jpg',
        cardTheme: {
            bg1: '#231942',
            bg2: '#5e548e',
            accent: '#ff758f',
            title: 'Golden Hour & Espresso',
            subtitle: 'Bandra cafes, film cameras, and ocean breeze',
            badge: 'WEEKEND VIBE',
        },
        isVerified: true,
    },
    {
        id: 'seed-aarav',
        email: 'aarav@ember.app',
        name: 'Aarav',
        birthdate: '1999-09-12',
        gender: 'man',
        interestedIn: 'everyone',
        bio: 'Building clean web apps by day, experimenting with sourdough and acoustic guitar chords by night.',
        jobTitle: 'Staff Engineer',
        company: 'Verge Labs',
        education: 'IIT Bombay',
        city: 'Lower Parel',
        heightCm: 180,
        relationshipIntent: 'long_term',
        interests: ['Specialty Coffee', 'Tech & Startups', 'Indie Music', 'Cooking', 'Hiking & Trails'],
        prompts: [
            { prompt: 'The way to my heart is', answer: 'Spontaneous late-night ice cream runs and deep talks about sci-fi films.' },
            { prompt: 'I get way too competitive about', answer: 'Catan, Mario Kart, and making the crispiest garlic naan.' },
        ],
        latitude: 18.9977,
        longitude: 72.8376,
        primaryPhotoFile: 'aarav.jpg',
        cardTheme: {
            bg1: '#0f172a',
            bg2: '#1e3a5f',
            accent: '#38bdf8',
            title: 'Bookstores & Late Night Code',
            subtitle: 'Vinyl corners, pour-overs, and weekend treks',
            badge: 'LIFESTYLE',
        },
        isVerified: true,
    },
    {
        id: 'seed-ananya',
        email: 'ananya@ember.app',
        name: 'Ananya',
        birthdate: '2000-07-23',
        gender: 'woman',
        interestedIn: 'everyone',
        bio: 'Architect obsessed with sunlit courtyards, matcha lattes, and finding the best momos in town.',
        jobTitle: 'Urban Architect',
        company: 'Form & Space',
        education: 'JJ School of Architecture',
        city: 'Colaba',
        heightCm: 168,
        relationshipIntent: 'long_term',
        interests: ['Architecture', 'Specialty Coffee', 'Art Galleries', 'Travel', 'Photography'],
        prompts: [
            { prompt: 'We will get along instantly if', answer: 'You love museums, street markets, and walking everywhere instead of taking cabs.' },
            { prompt: 'Currently obsessed with', answer: 'Restoring vintage film cameras and trying every bakery in South Mumbai.' },
        ],
        latitude: 18.9067,
        longitude: 72.8147,
        primaryPhotoFile: 'ananya.jpg',
        cardTheme: {
            bg1: '#3b1d2a',
            bg2: '#6b2d43',
            accent: '#fb923c',
            title: 'Sunlit Heritage Walks',
            subtitle: 'Kala Ghoda galleries & iced oat lattes',
            badge: 'CITY EXPLORER',
        },
        isVerified: true,
    },
    {
        id: 'seed-kabir',
        email: 'kabir@ember.app',
        name: 'Kabir',
        birthdate: '1998-03-04',
        gender: 'man',
        interestedIn: 'everyone',
        bio: 'Documentary filmmaker and weekend cyclist. Always down for live gigs, street tacos, or an impromptu road trip.',
        jobTitle: 'Documentary Director',
        company: 'Framehouse',
        education: 'FTII Pune',
        city: 'Khar West',
        heightCm: 183,
        relationshipIntent: 'long_term_open',
        interests: ['Film & Cinema', 'Cycling', 'Live Concerts', 'Road Trips', 'Street Food'],
        prompts: [
            { prompt: 'A spontaneous thing I did recently', answer: 'Booked a 5 AM train to Lonavala just to catch the monsoon mist with a thermos of chai.' },
            { prompt: 'Two truths and a lie', answer: 'I met Martin Scorsese once, I can juggle 4 oranges, I hate mangoes.' },
        ],
        latitude: 19.07,
        longitude: 72.834,
        primaryPhotoFile: 'kabir.jpg',
        cardTheme: {
            bg1: '#14213d',
            bg2: '#1f4068',
            accent: '#fca311',
            title: 'Frames & Coastal Rides',
            subtitle: 'Dawn cycling loops and indie cinema nights',
            badge: 'ON SET',
        },
        isVerified: true,
    },
    {
        id: 'seed-meera',
        email: 'meera@ember.app',
        name: 'Meera',
        birthdate: '2000-11-15',
        gender: 'woman',
        interestedIn: 'everyone',
        bio: 'Botanical illustrator & ceramicist. My apartment is basically a jungle with good Wi-Fi and great tea.',
        jobTitle: 'Creative Director',
        company: 'Clay & Leaf',
        education: 'Srishti Manipal',
        city: 'Juhu',
        heightCm: 162,
        relationshipIntent: 'long_term',
        interests: ['Art Galleries', 'Yoga & Mindfulness', 'Baking', 'Indie Music', 'Reading'],
        prompts: [
            { prompt: 'My ideal Sunday looks like...', answer: 'Throwing clay on the wheel, baking cardamom buns, and reading on the balcony.' },
            { prompt: 'My go-to comfort food spot', answer: 'Tiny South Indian filter coffee joint tucked behind Juhu Tara Road.' },
        ],
        latitude: 19.1075,
        longitude: 72.8263,
        primaryPhotoFile: 'meera.jpg',
        cardTheme: {
            bg1: '#1b4332',
            bg2: '#2d6a4f',
            accent: '#95d5b2',
            title: 'Ceramics & Sunlit Plants',
            subtitle: 'Handcrafted mugs, indie folk, & slow mornings',
            badge: 'STUDIO NOTES',
        },
        isVerified: true,
    },
    {
        id: 'seed-rohan',
        email: 'rohan@ember.app',
        name: 'Rohan',
        birthdate: '1997-12-28',
        gender: 'man',
        interestedIn: 'everyone',
        bio: 'Product lead in fintech who leaves spreadsheets behind at 6 PM for rooftop dinners, tennis, and jazz.',
        jobTitle: 'Product Lead',
        company: 'ArcPay',
        education: 'ISB Hyderabad',
        city: 'Worli',
        heightCm: 178,
        relationshipIntent: 'long_term',
        interests: ['Fitness & Gym', 'Cooking', 'Travel', 'Stand-up Comedy', 'Live Concerts'],
        prompts: [
            { prompt: 'Unpopular opinion I stand by', answer: 'Pineapple actually belongs on wood-fired pizza when paired with jalapenos.' },
            { prompt: 'Green flag I look for', answer: 'Someone who can laugh at themselves when Google Maps takes us down a weird alley.' },
        ],
        latitude: 19.0176,
        longitude: 72.8162,
        primaryPhotoFile: 'rohan.jpg',
        cardTheme: {
            bg1: '#2b2d42',
            bg2: '#4a4e69',
            accent: '#ff6b6b',
            title: 'Rooftop Evenings & Jazz',
            subtitle: 'Sea Link views, home-cooked pasta, & tennis',
            badge: 'AFTER HOURS',
        },
        isVerified: true,
    },
    {
        id: 'seed-zoya',
        email: 'zoya@ember.app',
        name: 'Zoya',
        birthdate: '1999-06-08',
        gender: 'woman',
        interestedIn: 'everyone',
        bio: 'Trail runner, wildlife photographer, and incurable optimist. Looking for a co-pilot for mountains and city adventures.',
        jobTitle: 'Brand Strategist',
        company: 'Northstar Media',
        education: 'St. Xavier’s Mumbai',
        city: 'Powai',
        heightCm: 170,
        relationshipIntent: 'long_term_open',
        interests: ['Hiking & Trails', 'Photography', 'Dogs & Pets', 'Travel', 'Fitness & Gym'],
        prompts: [
            { prompt: 'A spontaneous thing I did recently', answer: 'Joined a sunrise hike in the Sahyadris with strangers and came back with 4 new friends.' },
            { prompt: 'We will get along instantly if', answer: 'You stop to pet every golden retriever we pass on the street.' },
        ],
        latitude: 19.1176,
        longitude: 72.906,
        primaryPhotoFile: 'zoya.jpg',
        cardTheme: {
            bg1: '#3c1518',
            bg2: '#69140e',
            accent: '#f2f3ae',
            title: 'Summit Trails & Chai',
            subtitle: 'Chasing misty sunrises and golden retrievers',
            badge: 'OUTDOORS',
        },
        isVerified: true,
    },
    {
        id: 'seed-vivaan',
        email: 'vivaan@ember.app',
        name: 'Vivaan',
        birthdate: '1998-08-19',
        gender: 'man',
        interestedIn: 'everyone',
        bio: 'Audio engineer collecting rare vinyls and perfecting cold brew recipes. Tell me your top 3 desert island albums.',
        jobTitle: 'Sound Designer',
        company: 'Echo Studio',
        education: 'KM Music Conservatory',
        city: 'Andheri West',
        heightCm: 176,
        relationshipIntent: 'long_term_open',
        interests: ['Vinyl Records', 'Indie Music', 'Specialty Coffee', 'Live Concerts', 'Late Night Drives'],
        prompts: [
            { prompt: 'Currently obsessed with', answer: '70s funk records, spicy ramen, and late-night marine drive playlists.' },
            { prompt: 'The way to my heart is', answer: 'Sharing headphones on a rainy evening and debating best live shows.' },
        ],
        latitude: 19.1364,
        longitude: 72.8296,
        primaryPhotoFile: 'vivaan.jpg',
        cardTheme: {
            bg1: '#220901',
            bg2: '#621708',
            accent: '#f6aa1c',
            title: 'Analog Sound & Vinyl',
            subtitle: 'Midnight sessions, warm tubes, & cold brew',
            badge: 'NOW PLAYING',
        },
        isVerified: false,
    },
    {
        id: 'seed-tara',
        email: 'tara@ember.app',
        name: 'Tara',
        birthdate: '1998-02-11',
        gender: 'woman',
        interestedIn: 'everyone',
        bio: 'Food writer and pastry enthusiast. Happy to judge croissants with you every Saturday morning.',
        jobTitle: 'Culinary Editor',
        company: 'Table & Spice',
        education: 'Le Cordon Bleu',
        city: 'Dadar',
        heightCm: 164,
        relationshipIntent: 'long_term',
        interests: ['Cooking', 'Baking', 'Street Food', 'Podcasts', 'Reading'],
        prompts: [
            { prompt: 'My go-to comfort food spot', answer: 'Freshly steamed vada pav at Shivaji Park right after the evening rain.' },
            { prompt: 'I get way too competitive about', answer: 'NYT Connections and blind taste-testing dark chocolates.' },
        ],
        latitude: 19.0178,
        longitude: 72.8478,
        primaryPhotoFile: 'tara.jpg',
        cardTheme: {
            bg1: '#4a2c2a',
            bg2: '#8a5a44',
            accent: '#ffd166',
            title: 'Farmers Markets & Pastry',
            subtitle: 'Fresh blooms, flaky croissants, & spicy chutneys',
            badge: 'BON APPETIT',
        },
        isVerified: true,
    },
    {
        id: 'seed-dev',
        email: 'dev@ember.app',
        name: 'Dev',
        birthdate: '2000-05-30',
        gender: 'man',
        interestedIn: 'everyone',
        bio: 'Marine conservation researcher who loves scuba diving, board game nights, and terrible puns.',
        jobTitle: 'Marine Biologist',
        company: 'Coastal Trust',
        education: 'University of Mumbai',
        city: 'Versova',
        heightCm: 181,
        relationshipIntent: 'figuring_out',
        interests: ['Travel', 'Board Games', 'Stand-up Comedy', 'Photography', 'Cycling'],
        prompts: [
            { prompt: 'Two truths and a lie', answer: 'I have dived with manta rays, I make killer Thai curry, I have never seen Star Wars.' },
            { prompt: 'My ideal Sunday looks like...', answer: 'Beach cleanup at 7 AM, hearty breakfast, and Codenames with friends.' },
        ],
        latitude: 19.131,
        longitude: 72.8131,
        primaryPhotoFile: 'dev.jpg',
        cardTheme: {
            bg1: '#03045e',
            bg2: '#0077b6',
            accent: '#90e0ef',
            title: 'Ocean Tides & Board Games',
            subtitle: 'Coral reefs, sunset ferries, and dry humor',
            badge: 'COASTAL LIFE',
        },
        isVerified: true,
    },
];
export function seedDemoDatabase(db, seedPhotosDir = SEED_PHOTOS_DIR) {
    const existingCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
    if (existingCount.cnt > 0) {
        return;
    }
    const demoPasswordHash = hashPassword('demo1234');
    const now = Date.now();
    const insertUser = db.prepare(`INSERT INTO users (
      id, email, password_hash, name, birthdate, gender, interested_in, bio,
      job_title, company, education, city, height_cm, relationship_intent,
      interests, prompts, latitude, longitude, min_age, max_age, max_distance_km,
      show_me, is_verified, is_demo, onboarding_completed, last_active_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertPhoto = db.prepare('INSERT INTO photos (id, user_id, url, position, created_at) VALUES (?, ?, ?, ?, ?)');
    for (let i = 0; i < SEED_PROFILES.length; i++) {
        const spec = SEED_PROFILES[i];
        const ts = new Date(now - (i + 1) * 3600 * 1000).toISOString();
        insertUser.run(spec.id, spec.email, demoPasswordHash, spec.name, spec.birthdate, spec.gender, spec.interestedIn, spec.bio, spec.jobTitle, spec.company, spec.education, spec.city, spec.heightCm, spec.relationshipIntent, JSON.stringify(spec.interests), JSON.stringify(spec.prompts), spec.latitude, spec.longitude, 20, 38, 60, 1, spec.isVerified ? 1 : 0, 1, 1, ts, ts);
        const primaryUrl = `/seed-photos/${spec.primaryPhotoFile}`;
        const cardSvgUrl = ensureLifestyleCardSvg(seedPhotosDir, `${spec.id}-vibe.svg`, spec.cardTheme);
        insertPhoto.run(crypto.randomUUID(), spec.id, primaryUrl, 0, ts);
        insertPhoto.run(crypto.randomUUID(), spec.id, cardSvgUrl, 1, ts);
    }
    // Seed realistic initial interactions:
    // 1. Maya & Kabir already matched and chatted
    const insertSwipe = db.prepare('INSERT INTO swipes (id, swiper_id, target_id, direction, created_at) VALUES (?, ?, ?, ?, ?)');
    const insertMatch = db.prepare('INSERT INTO matches (id, user1_id, user2_id, is_super_like, created_at, last_message_at) VALUES (?, ?, ?, ?, ?, ?)');
    const insertMessage = db.prepare('INSERT INTO messages (id, match_id, sender_id, content, read_at, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    const t1 = new Date(now - 7200_000).toISOString();
    const t2 = new Date(now - 7100_000).toISOString();
    const t3 = new Date(now - 3600_000).toISOString();
    const t4 = new Date(now - 1800_000).toISOString();
    // Maya <-> Kabir match
    insertSwipe.run(crypto.randomUUID(), 'seed-maya', 'seed-kabir', 'like', t1);
    insertSwipe.run(crypto.randomUUID(), 'seed-kabir', 'seed-maya', 'like', t2);
    const [mk1, mk2] = orderedUserPair('seed-maya', 'seed-kabir');
    const mayaKabirMatchId = 'match-maya-kabir';
    insertMatch.run(mayaKabirMatchId, mk1, mk2, 0, t2, t4);
    insertMessage.run(crypto.randomUUID(), mayaKabirMatchId, 'seed-kabir', 'Wait, Carter Road cortados AND dumplings? You just described my ideal weekend.', t3, t3);
    insertMessage.run(crypto.randomUUID(), mayaKabirMatchId, 'seed-maya', 'Haha right?! Also I still need to hear the full story behind meeting Scorsese!', t4, new Date(now - 2400_000).toISOString());
    insertMessage.run(crypto.randomUUID(), mayaKabirMatchId, 'seed-kabir', 'Deal—coffee at Boojee this Saturday and I will spill everything.', null, t4);
    // Incoming likes for Maya (so Maya gets instant matches when swiping right & sees Likes You!)
    insertSwipe.run(crypto.randomUUID(), 'seed-aarav', 'seed-maya', 'super_like', new Date(now - 900_000).toISOString());
    insertSwipe.run(crypto.randomUUID(), 'seed-rohan', 'seed-maya', 'like', new Date(now - 1200_000).toISOString());
    insertSwipe.run(crypto.randomUUID(), 'seed-vivaan', 'seed-maya', 'like', new Date(now - 1500_000).toISOString());
    // Aarav <-> Ananya match
    insertSwipe.run(crypto.randomUUID(), 'seed-aarav', 'seed-ananya', 'like', t1);
    insertSwipe.run(crypto.randomUUID(), 'seed-ananya', 'seed-aarav', 'super_like', t2);
    const [aa1, aa2] = orderedUserPair('seed-aarav', 'seed-ananya');
    const aaravAnanyaMatchId = 'match-aarav-ananya';
    insertMatch.run(aaravAnanyaMatchId, aa1, aa2, 1, t2, t4);
    insertMessage.run(crypto.randomUUID(), aaravAnanyaMatchId, 'seed-ananya', 'Okay I need to know: what is your secret for crispy garlic naan at home?', null, t4);
    // Incoming likes for Aarav
    insertSwipe.run(crypto.randomUUID(), 'seed-meera', 'seed-aarav', 'like', new Date(now - 800_000).toISOString());
    insertSwipe.run(crypto.randomUUID(), 'seed-zoya', 'seed-aarav', 'super_like', new Date(now - 1100_000).toISOString());
}
