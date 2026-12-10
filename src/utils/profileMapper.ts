import type { AppDatabase } from '../db/database.js';
import { calculateAge, calculateDistanceKm } from './auth.js';

export interface PromptAnswer {
  prompt: string;
  answer: string;
}

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  birthdate: string;
  gender: 'woman' | 'man' | 'nonbinary';
  interested_in: 'women' | 'men' | 'everyone';
  bio: string;
  job_title: string;
  company: string;
  education: string;
  city: string;
  height_cm: number | null;
  relationship_intent: string;
  interests: string;
  prompts: string;
  latitude: number;
  longitude: number;
  min_age: number;
  max_age: number;
  max_distance_km: number;
  show_me: number;
  is_verified: number;
  is_demo: number;
  onboarding_completed: number;
  last_active_at: string;
  created_at: string;
}

export interface PhotoDto {
  id: string;
  url: string;
  position: number;
}

export interface PublicProfileDto {
  id: string;
  name: string;
  age: number;
  gender: 'woman' | 'man' | 'nonbinary';
  bio: string;
  jobTitle: string;
  company: string;
  education: string;
  city: string;
  heightCm: number | null;
  relationshipIntent: string;
  interests: string[];
  prompts: PromptAnswer[];
  photos: PhotoDto[];
  isVerified: boolean;
  lastActiveAt: string;
  distanceKm?: number;
  sharedInterests?: string[];
  compatibilityScore?: number;
  likedYou?: boolean;
  superLikedYou?: boolean;
}

export interface SelfProfileDto extends PublicProfileDto {
  email: string;
  birthdate: string;
  interestedIn: 'women' | 'men' | 'everyone';
  latitude: number;
  longitude: number;
  minAge: number;
  maxAge: number;
  maxDistanceKm: number;
  showMe: boolean;
  onboardingCompleted: boolean;
  profileCompletion: number;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getUserPhotos(db: AppDatabase, userId: string): PhotoDto[] {
  const rows = db
    .prepare('SELECT id, url, position FROM photos WHERE user_id = ? ORDER BY position ASC, created_at ASC')
    .all(userId) as unknown as PhotoDto[];
  return rows;
}

export function getPhotosByUserIds(db: AppDatabase, userIds: string[]): Map<string, PhotoDto[]> {
  const map = new Map<string, PhotoDto[]>();
  if (userIds.length === 0) return map;

  const placeholders = userIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT id, user_id, url, position FROM photos WHERE user_id IN (${placeholders}) ORDER BY position ASC, created_at ASC`,
    )
    .all(...userIds) as unknown as Array<PhotoDto & { user_id: string }>;

  for (const row of rows) {
    const existing = map.get(row.user_id) ?? [];
    existing.push({ id: row.id, url: row.url, position: row.position });
    map.set(row.user_id, existing);
  }
  return map;
}

export function computeProfileCompletion(user: UserRow, photos: PhotoDto[]): number {
  let score = 20; // account + name + birthdate + gender
  if (photos.length >= 1) score += 20;
  if (photos.length >= 2) score += 10;
  if (user.bio.trim().length >= 15) score += 15;
  const interests = safeJsonParse<string[]>(user.interests, []);
  if (interests.length >= 3) score += 15;
  const prompts = safeJsonParse<PromptAnswer[]>(user.prompts, []);
  if (prompts.some((p) => p.answer.trim().length > 0)) score += 10;
  if (user.job_title.trim().length > 0 || user.education.trim().length > 0) score += 5;
  if (user.city.trim().length > 0) score += 5;
  return Math.min(100, score);
}

export function toPublicProfile(
  row: UserRow,
  photos: PhotoDto[],
  viewer?: UserRow,
  incomingDirection?: string | null,
): PublicProfileDto {
  const interests = safeJsonParse<string[]>(row.interests, []);
  const prompts = safeJsonParse<PromptAnswer[]>(row.prompts, []);
  const age = calculateAge(row.birthdate);

  const profile: PublicProfileDto = {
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
    const viewerInterests = new Set(safeJsonParse<string[]>(viewer.interests, []));
    const sharedInterests = interests.filter((item) => viewerInterests.has(item));
    const distanceKm = calculateDistanceKm(viewer.latitude, viewer.longitude, row.latitude, row.longitude);

    let score = 50 + sharedInterests.length * 10;
    if (viewer.relationship_intent === row.relationship_intent) score += 12;
    if (distanceKm <= 10) score += 10;
    else if (distanceKm <= 25) score += 5;
    if (incomingDirection === 'super_like') score += 15;
    else if (incomingDirection === 'like') score += 8;

    profile.distanceKm = distanceKm;
    profile.sharedInterests = sharedInterests;
    profile.compatibilityScore = Math.min(99, score);
    profile.likedYou = incomingDirection === 'like' || incomingDirection === 'super_like';
    profile.superLikedYou = incomingDirection === 'super_like';
  }

  return profile;
}

export function toSelfProfile(row: UserRow, photos: PhotoDto[]): SelfProfileDto {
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
