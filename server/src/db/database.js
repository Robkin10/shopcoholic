import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const defaultDbPath = path.resolve(__dirname, '../../../data/shopcoholic.db');

export function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)'
  );
  const directory = path.join(__dirname, 'migrations');
  db.transaction(() => {
    for (const file of fs
      .readdirSync(directory)
      .filter((name) => name.endsWith('.sql'))
      .sort()) {
      const version = path.basename(file, '.sql');
      if (db.prepare('SELECT 1 FROM schema_migrations WHERE version = ?').get(version)) continue;
      db.exec(fs.readFileSync(path.join(directory, file), 'utf8'));
      db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(version);
    }
  }).immediate();

  return db;
}
