import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import { DEFAULT_TARGETS } from '../shared/prepPillars.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

export function resolveDefaultDbPath() {
  if (process.env.DB_PATH) return path.resolve(process.env.DB_PATH);
  const dataDir = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(PROJECT_ROOT, 'data');
  return path.join(dataDir, 'tracker.sqlite');
}

export async function createDatabase(dbPath = resolveDefaultDbPath()) {
  const SQL = await initSqlJs();
  const isMemory = dbPath === ':memory:';

  let existingBytes = null;
  if (!isMemory) {
    await fs.mkdir(path.dirname(dbPath), { recursive: true });
    try {
      existingBytes = await fs.readFile(dbPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }

  const db = existingBytes ? new SQL.Database(existingBytes) : new SQL.Database();

  let persistChain = Promise.resolve();
  async function persistNow() {
    if (isMemory) return;
    const data = Buffer.from(db.export());
    const tmpPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, data);
    await fs.rename(tmpPath, dbPath);
  }

  function schedulePersist() {
    if (isMemory) return Promise.resolve();
    persistChain = persistChain.then(persistNow, persistNow);
    return persistChain;
  }

  function all(sql, params = []) {
    const stmt = db.prepare(sql);
    try {
      if (params.length > 0) stmt.bind(params);
      const rows = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  function get(sql, params = []) {
    const stmt = db.prepare(sql);
    try {
      if (params.length > 0) stmt.bind(params);
      return stmt.step() ? stmt.getAsObject() : null;
    } finally {
      stmt.free();
    }
  }

  function run(sql, params = []) {
    db.run(sql, params);
    const row = get('SELECT last_insert_rowid() AS id');
    return row ? row.id : null;
  }

  function initSchemaAndSeed() {
    db.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        avatar_color TEXT NOT NULL,
        pin_hash TEXT,
        email TEXT NOT NULL DEFAULT '',
        reminders_enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS daily_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id TEXT NOT NULL,
        log_date TEXT NOT NULL,
        dsa_count INTEGER NOT NULL DEFAULT 0,
        dsa_notes TEXT NOT NULL DEFAULT '',
        projects_done INTEGER NOT NULL DEFAULT 0,
        projects_minutes INTEGER NOT NULL DEFAULT 0,
        projects_notes TEXT NOT NULL DEFAULT '',
        jobs_count INTEGER NOT NULL DEFAULT 0,
        jobs_notes TEXT NOT NULL DEFAULT '',
        aptitude_done INTEGER NOT NULL DEFAULT 0,
        aptitude_count INTEGER NOT NULL DEFAULT 0,
        aptitude_notes TEXT NOT NULL DEFAULT '',
        communication_done INTEGER NOT NULL DEFAULT 0,
        communication_minutes INTEGER NOT NULL DEFAULT 0,
        communication_notes TEXT NOT NULL DEFAULT '',
        core_done INTEGER NOT NULL DEFAULT 0,
        core_subjects TEXT NOT NULL DEFAULT '',
        core_notes TEXT NOT NULL DEFAULT '',
        system_design_done INTEGER NOT NULL DEFAULT 0,
        system_design_track TEXT NOT NULL DEFAULT '',
        system_design_notes TEXT NOT NULL DEFAULT '',
        daily_reflection TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        UNIQUE(member_id, log_date),
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_daily_logs_date ON daily_logs(log_date);
      CREATE INDEX IF NOT EXISTS idx_daily_logs_member_date ON daily_logs(member_id, log_date);

      CREATE TABLE IF NOT EXISTS dsa_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id TEXT NOT NULL,
        log_date TEXT NOT NULL,
        title TEXT NOT NULL,
        platform TEXT NOT NULL DEFAULT 'LeetCode',
        difficulty TEXT NOT NULL DEFAULT 'Medium',
        topic TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_dsa_entries_member_date ON dsa_entries(member_id, log_date);

      CREATE TABLE IF NOT EXISTS job_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id TEXT NOT NULL,
        log_date TEXT NOT NULL,
        company TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Applied',
        url TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_job_entries_member_date ON job_entries(member_id, log_date);

      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'In Progress',
        tech_stack TEXT NOT NULL DEFAULT '',
        repo_url TEXT NOT NULL DEFAULT '',
        live_url TEXT NOT NULL DEFAULT '',
        progress INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS reminder_sends (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id TEXT NOT NULL,
        log_date TEXT NOT NULL,
        slot TEXT NOT NULL,
        sent_at TEXT NOT NULL,
        UNIQUE(member_id, log_date, slot),
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_reminder_sends_member_date ON reminder_sends(member_id, log_date);
    `);

    // Idempotent column migrations for existing databases
    const memberColumns = new Set(all('PRAGMA table_info(members)').map((col) => col.name));
    if (!memberColumns.has('email')) {
      db.exec("ALTER TABLE members ADD COLUMN email TEXT NOT NULL DEFAULT ''");
    }
    if (!memberColumns.has('reminders_enabled')) {
      db.exec('ALTER TABLE members ADD COLUMN reminders_enabled INTEGER NOT NULL DEFAULT 1');
    }

    const defaultSettings = {
      auth_secret: crypto.randomBytes(32).toString('hex'),
      team_name: DEFAULT_TARGETS.teamName,
      dsa_target: String(DEFAULT_TARGETS.dsaTarget),
      jobs_target: String(DEFAULT_TARGETS.jobsTarget),
    };

    for (const [key, value] of Object.entries(defaultSettings)) {
      const existing = get('SELECT key FROM settings WHERE key = ?', [key]);
      if (!existing) {
        run('INSERT INTO settings (key, value) VALUES (?, ?)', [key, value]);
      }
    }

    const memberCount = get('SELECT COUNT(*) AS count FROM members')?.count || 0;
    if (memberCount === 0) {
      const now = new Date().toISOString();
      const starterMembers = [
        { id: 'm1', name: 'Nikhil', avatar_color: '#6366f1', sort_order: 1 },
        { id: 'm2', name: 'Rohit', avatar_color: '#10b981', sort_order: 2 },
        { id: 'm3', name: 'Aman', avatar_color: '#f59e0b', sort_order: 3 },
      ];
      for (const m of starterMembers) {
        run(
          'INSERT INTO members (id, name, avatar_color, pin_hash, sort_order, created_at) VALUES (?, ?, ?, NULL, ?, ?)',
          [m.id, m.name, m.avatar_color, m.sort_order, now]
        );
      }
    }
  }

  initSchemaAndSeed();
  await schedulePersist();

  return {
    dbPath,
    all,
    get,
    run,
    persist: schedulePersist,
    close: async () => {
      await persistChain;
      db.close();
    },
  };
}
