import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type AppDatabase = DatabaseSync;

export function createDatabase(dbPath: string): AppDatabase {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      birthdate TEXT NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('woman', 'man', 'nonbinary')),
      interested_in TEXT NOT NULL DEFAULT 'everyone' CHECK (interested_in IN ('women', 'men', 'everyone')),
      bio TEXT NOT NULL DEFAULT '',
      job_title TEXT NOT NULL DEFAULT '',
      company TEXT NOT NULL DEFAULT '',
      education TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      height_cm INTEGER,
      relationship_intent TEXT NOT NULL DEFAULT 'long_term',
      interests TEXT NOT NULL DEFAULT '[]',
      prompts TEXT NOT NULL DEFAULT '[]',
      latitude REAL NOT NULL DEFAULT 19.0760,
      longitude REAL NOT NULL DEFAULT 72.8777,
      min_age INTEGER NOT NULL DEFAULT 18,
      max_age INTEGER NOT NULL DEFAULT 45,
      max_distance_km INTEGER NOT NULL DEFAULT 50,
      show_me INTEGER NOT NULL DEFAULT 1,
      is_verified INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      last_active_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS swipes (
      id TEXT PRIMARY KEY,
      swiper_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      direction TEXT NOT NULL CHECK (direction IN ('like', 'pass', 'super_like')),
      created_at TEXT NOT NULL,
      UNIQUE(swiper_id, target_id)
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      user1_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user2_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_super_like INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      last_message_at TEXT,
      UNIQUE(user1_id, user2_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blocks (
      id TEXT PRIMARY KEY,
      blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reported_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_photos_user ON photos(user_id, position);
    CREATE INDEX IF NOT EXISTS idx_swipes_swiper ON swipes(swiper_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_swipes_target ON swipes(target_id, direction);
    CREATE INDEX IF NOT EXISTS idx_matches_u1 ON matches(user1_id);
    CREATE INDEX IF NOT EXISTS idx_matches_u2 ON matches(user2_id);
    CREATE INDEX IF NOT EXISTS idx_messages_match ON messages(match_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_blocks_pair ON blocks(blocker_id, blocked_id);
  `);

  return db;
}

export function withTransaction<T>(db: AppDatabase, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
