import session from 'express-session';

export class SqliteSessionStore extends session.Store {
  constructor(db) {
    super();
    this.find = db.prepare('SELECT data FROM staff_sessions WHERE sid = ? AND expires_at > ?');
    this.upsert = db.prepare(
      'INSERT INTO staff_sessions (sid, data, expires_at) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at'
    );
    this.remove = db.prepare('DELETE FROM staff_sessions WHERE sid = ?');
    this.cleanup = db.prepare('DELETE FROM staff_sessions WHERE expires_at <= ?');
    this.cleanup.run(Date.now());
  }

  get(sid, callback) {
    try {
      const row = this.find.get(sid, Date.now());
      callback(null, row ? JSON.parse(row.data) : null);
    } catch (error) {
      callback(error);
    }
  }

  set(sid, value, callback = () => {}) {
    try {
      if (!Number.isSafeInteger(value.expiresAt)) return callback(new Error('Session expiry is missing.'));
      this.upsert.run(sid, JSON.stringify(value), value.expiresAt);
      this.cleanup.run(Date.now());
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, value, callback = () => {}) {
    // Sessions have an absolute expiry; activity never extends their lifetime.
    callback(null);
  }

  destroy(sid, callback = () => {}) {
    try {
      this.remove.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }
}
