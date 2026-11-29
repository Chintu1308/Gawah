import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPin(pin, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hex] = stored.split(':');
  const derived = crypto.scryptSync(String(pin), salt, 32);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createDb(dbPath = process.env.DB_PATH || './data/gawah.db') {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initSchema(db);
  return db;
}

export function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      language TEXT NOT NULL DEFAULT 'hi-IN',
      pin_hash TEXT NOT NULL,
      union_consent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS engagements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worker_id INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
      contractor_name TEXT NOT NULL,
      contractor_key TEXT NOT NULL,
      site TEXT NOT NULL,
      daily_wage INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      started_at TEXT NOT NULL,
      ended_at TEXT
    );

    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worker_id INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
      engagement_id INTEGER NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('full','half','none','overtime','advance','payment','deduction')),
      amount INTEGER NOT NULL DEFAULT 0,
      hours REAL NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      supersedes_id INTEGER REFERENCES entries(id),
      transcript TEXT,
      confidence REAL,
      idempotency_key TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_entries_worker_date ON entries(worker_id, work_date);
    CREATE INDEX IF NOT EXISTS idx_entries_engagement ON entries(engagement_id);

    CREATE TABLE IF NOT EXISTS drafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT UNIQUE NOT NULL,
      worker_id INTEGER REFERENCES workers(id) ON DELETE CASCADE,
      state TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS statements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worker_id INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
      as_of_date TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      canonical_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worker_id INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('requested','reviewed','needs_info')) DEFAULT 'requested',
      note TEXT,
      workdays_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_clock (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      today TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const existingClock = db.prepare('SELECT today FROM app_clock WHERE id = 1').get();
  if (!existingClock) {
    const defaultToday = new Date().toISOString().slice(0, 10);
    db.prepare('INSERT INTO app_clock (id, today, updated_at) VALUES (1, ?, ?)').run(
      defaultToday,
      new Date().toISOString()
    );
  }
}

export function getClock(db) {
  const row = db.prepare('SELECT today, updated_at FROM app_clock WHERE id = 1').get();
  return row ? row.today : new Date().toISOString().slice(0, 10);
}

export function setClock(db, dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Invalid date format: ${dateStr}`);
  }
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO app_clock (id, today, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET today = excluded.today, updated_at = excluded.updated_at'
  ).run(dateStr, now);
  return dateStr;
}

export function advanceClock(db, days = 1) {
  const current = getClock(db);
  const d = new Date(`${current}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Number(days));
  const next = d.toISOString().slice(0, 10);
  return setClock(db, next);
}

export function createWorker(db, { name, phone, language = 'hi-IN', pin, unionConsent = false }) {
  const now = new Date().toISOString();
  const pinHash = hashPin(pin || '0000');
  const info = db
    .prepare(
      'INSERT INTO workers (name, phone, language, pin_hash, union_consent, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(name.trim(), phone.trim(), language, pinHash, unionConsent ? 1 : 0, now);
  return getWorkerById(db, info.lastInsertRowid);
}

export function getWorkerById(db, id) {
  return db.prepare('SELECT * FROM workers WHERE id = ?').get(id) || null;
}

export function getWorkerByPhone(db, phone) {
  const clean = String(phone).replace(/\D/g, '').slice(-10);
  return db.prepare('SELECT * FROM workers WHERE phone = ?').get(clean) || null;
}

export function listWorkers(db, { consentedOnly = false } = {}) {
  if (consentedOnly) {
    return db.prepare('SELECT * FROM workers WHERE union_consent = 1 ORDER BY id DESC').all();
  }
  return db.prepare('SELECT * FROM workers ORDER BY id DESC').all();
}

export function createEngagement(
  db,
  { workerId, contractorName, contractorKey, site, dailyWage, startedAt, deactivatePrevious = true }
) {
  const tx = db.transaction(() => {
    if (deactivatePrevious) {
      db.prepare('UPDATE engagements SET active = 0, ended_at = ? WHERE worker_id = ? AND active = 1').run(
        startedAt,
        workerId
      );
    }
    const info = db
      .prepare(
        'INSERT INTO engagements (worker_id, contractor_name, contractor_key, site, daily_wage, active, started_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
      )
      .run(workerId, contractorName.trim(), contractorKey, site.trim(), Number(dailyWage), startedAt);
    return db.prepare('SELECT * FROM engagements WHERE id = ?').get(info.lastInsertRowid);
  });
  return tx();
}

export function getActiveEngagement(db, workerId) {
  return (
    db
      .prepare('SELECT * FROM engagements WHERE worker_id = ? AND active = 1 ORDER BY id DESC LIMIT 1')
      .get(workerId) || null
  );
}

export function getEngagementsByWorker(db, workerId) {
  return db.prepare('SELECT * FROM engagements WHERE worker_id = ? ORDER BY id ASC').all(workerId);
}

export function findEngagementByContractorKey(db, workerId, contractorKey) {
  return (
    db
      .prepare('SELECT * FROM engagements WHERE worker_id = ? AND contractor_key = ? ORDER BY id DESC LIMIT 1')
      .get(workerId, contractorKey) || null
  );
}

export function insertEntry(
  db,
  {
    workerId,
    engagementId,
    workDate,
    kind,
    amount = 0,
    hours = 0,
    version = 1,
    supersedesId = null,
    transcript = null,
    confidence = null,
    idempotencyKey,
  }
) {
  const existing = db.prepare('SELECT * FROM entries WHERE idempotency_key = ?').get(idempotencyKey);
  if (existing) return existing;

  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO entries (
        worker_id, engagement_id, work_date, kind, amount, hours, version, supersedes_id, transcript, confidence, idempotency_key, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      workerId,
      engagementId,
      workDate,
      kind,
      Math.round(Number(amount)),
      Number(hours || 0),
      version,
      supersedesId,
      transcript,
      confidence,
      idempotencyKey,
      now
    );
  return db.prepare('SELECT * FROM entries WHERE id = ?').get(info.lastInsertRowid);
}

export function getAllEntriesForWorker(db, workerId) {
  return db
    .prepare(
      `SELECT e.*, eng.contractor_name, eng.contractor_key, eng.site, eng.daily_wage
       FROM entries e
       JOIN engagements eng ON eng.id = e.engagement_id
       WHERE e.worker_id = ?
       ORDER BY e.work_date DESC, e.id DESC`
    )
    .all(workerId);
}

export function getLatestEntriesForWorker(db, workerId) {
  const rows = getAllEntriesForWorker(db, workerId);
  const supersededIds = new Set(rows.filter((r) => r.supersedes_id !== null).map((r) => r.supersedes_id));
  return rows.filter((r) => !supersededIds.has(r.id));
}

export function getLatestEntryForDateAndKind(db, workerId, workDate, kinds) {
  const latest = getLatestEntriesForWorker(db, workerId);
  const kindSet = new Set(Array.isArray(kinds) ? kinds : [kinds]);
  return latest.find((r) => r.work_date === workDate && kindSet.has(r.kind)) || null;
}

export function saveDraft(db, { sessionId, workerId = null, state, payload }) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO drafts (session_id, worker_id, state, payload, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(session_id) DO UPDATE SET
       worker_id = COALESCE(excluded.worker_id, drafts.worker_id),
       state = excluded.state,
       payload = excluded.payload,
       updated_at = excluded.updated_at`
  ).run(sessionId, workerId, state, JSON.stringify(payload || {}), now);
}

export function getDraft(db, sessionId) {
  const row = db.prepare('SELECT * FROM drafts WHERE session_id = ?').get(sessionId);
  if (!row) return null;
  return { ...row, payload: JSON.parse(row.payload) };
}

export function getLatestUnconfirmedDraftForWorker(db, workerId) {
  const row = db
    .prepare('SELECT * FROM drafts WHERE worker_id = ? ORDER BY updated_at DESC LIMIT 1')
    .get(workerId);
  if (!row) return null;
  return { ...row, payload: JSON.parse(row.payload) };
}

export function deleteDraft(db, sessionId) {
  db.prepare('DELETE FROM drafts WHERE session_id = ?').run(sessionId);
}

export function saveStatement(db, { workerId, asOfDate, sha256, canonicalJson }) {
  const now = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO statements (worker_id, as_of_date, sha256, canonical_json, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(workerId, asOfDate, sha256, canonicalJson, now);
  return db.prepare('SELECT * FROM statements WHERE id = ?').get(info.lastInsertRowid);
}

export function getStatementsForWorker(db, workerId) {
  return db.prepare('SELECT * FROM statements WHERE worker_id = ? ORDER BY id DESC').all(workerId);
}

export function createOrUpdateReview(db, { workerId, status = 'requested', note = null, workdaysCount = 0 }) {
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT * FROM reviews WHERE worker_id = ? ORDER BY id DESC LIMIT 1').get(workerId);
  if (existing && status === 'requested' && existing.status === 'requested') {
    db.prepare('UPDATE reviews SET workdays_count = ?, updated_at = ? WHERE id = ?').run(
      workdaysCount,
      now,
      existing.id
    );
    return db.prepare('SELECT * FROM reviews WHERE id = ?').get(existing.id);
  }
  if (existing && (status === 'reviewed' || status === 'needs_info')) {
    db.prepare('UPDATE reviews SET status = ?, note = ?, updated_at = ? WHERE id = ?').run(
      status,
      note,
      now,
      existing.id
    );
    return db.prepare('SELECT * FROM reviews WHERE id = ?').get(existing.id);
  }
  const info = db
    .prepare(
      'INSERT INTO reviews (worker_id, status, note, workdays_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(workerId, status, note, workdaysCount, now, now);
  return db.prepare('SELECT * FROM reviews WHERE id = ?').get(info.lastInsertRowid);
}

export function getLatestReviewForWorker(db, workerId) {
  return db.prepare('SELECT * FROM reviews WHERE worker_id = ? ORDER BY id DESC LIMIT 1').get(workerId) || null;
}

export function resetAllData(db) {
  db.exec(`
    DELETE FROM reviews;
    DELETE FROM statements;
    DELETE FROM drafts;
    DELETE FROM entries;
    DELETE FROM engagements;
    DELETE FROM workers;
  `);
}
