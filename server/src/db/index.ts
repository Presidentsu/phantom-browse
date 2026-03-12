import Database from 'better-sqlite3';
import { config } from '../config';
import { logger } from '../logger';
import fs from 'fs';
import path from 'path';

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return db;
}

export function initDb(): Database.Database {
  // Ensure data directory exists
  const dataDir = path.dirname(config.dbPath);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  db = new Database(config.dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      container_id TEXT,
      vnc_port INTEGER,
      cdp_port INTEGER,
      status TEXT DEFAULT 'starting',
      risk_score INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      expires_at TEXT,
      stopped_at TEXT,
      config_json TEXT
    );

    CREATE TABLE IF NOT EXISTS network_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT REFERENCES sessions(id),
      request_id TEXT,
      method TEXT,
      url TEXT,
      status INTEGER,
      mime_type TEXT,
      response_size INTEGER,
      duration_ms REAL,
      is_redirect INTEGER DEFAULT 0,
      redirect_url TEXT,
      timestamp TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS downloads (
      id TEXT PRIMARY KEY,
      session_id TEXT REFERENCES sessions(id),
      filename TEXT,
      source_url TEXT,
      mime_type TEXT,
      size_bytes INTEGER,
      sha256 TEXT,
      md5 TEXT,
      sha1 TEXT,
      vt_verdict TEXT DEFAULT 'pending',
      vt_detections INTEGER DEFAULT 0,
      vt_total INTEGER DEFAULT 0,
      vt_link TEXT,
      triggered_by TEXT,
      timestamp TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS threat_signals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT REFERENCES sessions(id),
      signal_type TEXT,
      severity TEXT,
      description TEXT,
      raw_data TEXT,
      timestamp TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS screenshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT REFERENCES sessions(id),
      filename TEXT,
      trigger_type TEXT,
      click_x INTEGER,
      click_y INTEGER,
      timestamp TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT REFERENCES sessions(id),
      event_type TEXT,
      data TEXT,
      timestamp TEXT DEFAULT (datetime('now'))
    );
  `);

  // Migrations — add new columns to existing tables (idempotent)
  try {
    db.exec('ALTER TABLE network_requests ADD COLUMN request_body TEXT');
  } catch (e) {
    // Column already exists — safe to ignore
  }

  logger.info('Database initialized');
  return db;
}
