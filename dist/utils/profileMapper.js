import { calculateAge, calculateDistanceKm } from './auth.js';
function safeJsonParse(raw, fallback) {
    try {
        return JSON.parse(raw);
    }
    catch {
        return fallback;
    }
}
export function getUserPhotos(db, userId) {
    const rows = db
        .prepare('SELECT id, url, position FROM photos WHERE user_id = ? ORDER BY position ASC, created_at ASC')
        .all(userId);
    return rows;
}
export function getPhotosByUserIds(db, userIds) {
    const map = new Map();
    if (userIds.length === 0)
        return map;
    const placeholders = userIds.map(() => '?').join(',');
    const rows = db
        .prepare(`SELECT id, user_id, url, position FROM photos WHERE user_id IN (${placeholders}) ORDER BY position ASC, created_at ASC`)
        .all(...userIds);
    for (const row of rows) {
        const existing = map.get(row.user_id) ?? [];
        existing.push({ id: row.id, url: row.url, position: row.position });
        map.set(row.user_id, existing);
    }
    return map;
}
export function computeProfileCompletion(user, photos) {
    let score = 20; // account + name + birthdate + gender
    if (photos.length >= 1)
        score += 20;
    if (photos.length >= 2)
        score += 10;
    if (user.bio.trim().length >= 15)
        score += 15;
    const interests = safeJsonParse(user.interests, []);
    if (interests.length >= 3)
        score += 15;
    const prompts = safeJsonParse(user.prompts, []);
    if (prompts.some((p) => p.answer.trim().length > 0))
        score += 10;
    if (user.job_title.trim().length > 0 || user.education.trim().length > 0)
        score += 5;
    if (user.city.trim().length > 0)
        score += 5;
    return Math.min(100, score);
}
export function toPublicProfile(row, photos, viewer, incomingDirection) {
    const interests = safeJsonParse(row.interests, []);
    const prompts = safeJsonParse(row.prompts, []);
    const age = calculateAge(row.birthdate);
    const profile = {
        id: row.id,
        name: row.name,
        age,
        gender: row.gender,
        bio: row.bio,
        jobTitle: row.job_title,
        company: row.company,
        education: row.education,
        city: row.city,
        heightCm: row.height_cm,
        relationshipIntent: row.relationship_intent,
        interests,
        prompts,
        photos,
        isVerified: Boolean(row.is_verified),
        lastActiveAt: row.last_active_at,
    };
    if (viewer) {
        const viewerInterests = new Set(safeJsonParse(viewer.interests, []));
        const sharedInterests = interests.filter((item) => viewerInterests.has(item));
        const distanceKm = calculateDistanceKm(viewer.latitude, viewer.longitude, row.latitude, row.longitude);
        let score = 50 + sharedInterests.length * 10;
        if (viewer.relationship_intent === row.relationship_intent)
            score += 12;
        if (distanceKm <= 10)
            score += 10;
        else if (distanceKm <= 25)
            score += 5;
        if (incomingDirection === 'super_like')
            score += 15;
        else if (incomingDirection === 'like')
            score += 8;
        profile.distanceKm = distanceKm;
        profile.sharedInterests = sharedInterests;
        profile.compatibilityScore = Math.min(99, score);
        profile.likedYou = incomingDirection === 'like' || incomingDirection === 'super_like';
        profile.superLikedYou = incomingDirection === 'super_like';
    }
    return profile;
}
export function toSelfProfile(row, photos) {
    const base = toPublicProfile(row, photos);
    return {
        ...base,
        email: row.email,
        birthdate: row.birthdate,
        interestedIn: row.interested_in,
        latitude: row.latitude,
        longitude: row.longitude,
        minAge: row.min_age,
        maxAge: row.max_age,
        maxDistanceKm: row.max_distance_km,
        showMe: Boolean(row.show_me),
        onboardingCompleted: Boolean(row.onboarding_completed),
        profileCompletion: computeProfileCompletion(row, photos),
    };
}
