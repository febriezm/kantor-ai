import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { decryptSecret, encryptSecret, resolveMasterKey } from './security.mjs';

export function resolveDbPath(rootDir, env = process.env) {
  const raw = String(env?.DB_PATH || '').trim();
  if (raw) {
    return path.isAbsolute(raw) ? raw : path.resolve(rootDir, raw);
  }
  return path.join(rootDir, 'server', 'kantor-ai.db');
}

/**
 * Layer database persisten memakai SQLite WAL bawaan Node (`node:sqlite`),
 * mendukung penyimpanan JSON atomik, secret terenkripsi AES-256-GCM, serta jejak audit keamanan.
 */
export function createAppDatabase(rootDir, opts = {}) {
  const dbPath = opts.dbPath || resolveDbPath(rootDir, process.env);
  const masterKey = opts.masterKey || resolveMasterKey(rootDir, { keyFile: opts.keyFile });

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS kv_store (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      encrypted INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL
    );
  `);

  const stmtGet = db.prepare('SELECT value, encrypted, updated_at FROM kv_store WHERE key = ?');
  const stmtSet = db.prepare(`
    INSERT INTO kv_store (key, value, encrypted, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      encrypted = excluded.encrypted,
      updated_at = excluded.updated_at
  `);
  const stmtDel = db.prepare('DELETE FROM kv_store WHERE key = ?');
  const stmtHas = db.prepare('SELECT 1 FROM kv_store WHERE key = ? LIMIT 1');
  const stmtInsertAudit = db.prepare('INSERT INTO audit_events (ts, actor, action, detail) VALUES (?, ?, ?, ?)');
  const stmtTrimAudit = db.prepare(`
    DELETE FROM audit_events
    WHERE id NOT IN (SELECT id FROM audit_events ORDER BY id DESC LIMIT 500)
  `);
  const stmtListAudit = db.prepare('SELECT id, ts, actor, action, detail FROM audit_events ORDER BY id DESC LIMIT ?');

  const getJson = (key, fallback = null) => {
    try {
      const row = stmtGet.get(String(key));
      if (!row) return fallback;
      const raw = row.encrypted ? decryptSecret(row.value, masterKey) : row.value;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  };

  const setJson = (key, value) => {
    const serialized = JSON.stringify(value);
    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      stmtSet.run(String(key), serialized, 0, now);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* abaikan */
      }
      throw err;
    }
    return value;
  };

  const setSecret = (key, plainValue) => {
    const cipher = encryptSecret(String(plainValue || ''), masterKey);
    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      stmtSet.run(String(key), cipher, 1, now);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* abaikan */
      }
      throw err;
    }
    return true;
  };

  const getSecret = (key) => {
    const row = stmtGet.get(String(key));
    if (!row) return '';
    return row.encrypted ? decryptSecret(row.value, masterKey) : String(row.value || '');
  };

  const hasKey = (key) => Boolean(stmtHas.get(String(key)));
  const deleteKey = (key) => stmtDel.run(String(key));

  const logSecurityEvent = (actor, action, detail = '') => {
    try {
      stmtInsertAudit.run(
        new Date().toISOString(),
        String(actor || 'system').slice(0, 60),
        String(action || 'event').slice(0, 80),
        String(detail || '').slice(0, 320),
      );
      stmtTrimAudit.run();
    } catch {
      /* abaikan log audit non-fatal */
    }
  };

  const listSecurityEvents = (limit = 20) => {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
    try {
      return stmtListAudit.all(safeLimit);
    } catch {
      return [];
    }
  };

  const getJournalMode = () => {
    try {
      const row = db.prepare('PRAGMA journal_mode').get();
      return row?.journal_mode || 'wal';
    } catch {
      return 'unknown';
    }
  };

  return {
    dbPath,
    masterKey,
    getJson,
    setJson,
    setSecret,
    getSecret,
    hasKey,
    deleteKey,
    logSecurityEvent,
    listSecurityEvents,
    getJournalMode,
    close: () => {
      try {
        db.close();
      } catch {
        /* abaikan */
      }
    },
  };
}
