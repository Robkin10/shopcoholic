import bcrypt from 'bcryptjs';
import { AppError, activeFlag, positiveId, requireText, optionalText } from '../http.js';
import { normalizePhone } from '../phone.js';
import { BCRYPT_ROUNDS, validateNewUser } from '../auth/users.js';
import { DEFAULT_RATES } from '../domain/loyaltyEngine.js';
import { audit } from './audit.js';

export function requireAdmin(req, res, next) {
  if (req.staff.role !== 'ADMIN') throw new AppError(403, 'FORBIDDEN', 'Administrator access required.');
  next();
}

const publicUser = 'id,name,username,role,is_active,created_at,updated_at,last_login';
const forbidden = () =>
  new AppError(403, 'FORBIDDEN', 'Account or permission changed. Please sign in again.');

export function installAdmin(app, db) {
  const userById = db.prepare(`SELECT ${publicUser} FROM users WHERE id=?`);
  const invalidate = db.prepare("DELETE FROM staff_sessions WHERE json_extract(data,'$.userId')=?");

  app.post('/api/auth/password', async (req, res) => {
    const id = req.staff.id;
    const { current, password } = req.body;
    const { password_hash } = db.prepare('SELECT password_hash FROM users WHERE id=?').get(id);
    if (
      typeof current !== 'string' ||
      Buffer.byteLength(current) > 72 ||
      !(await bcrypt.compare(current, password_hash))
    )
      throw new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect.');
    validateNewUser({ ...req.staff, password });
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    db.transaction(() => {
      const changed = db
        .prepare(
          'UPDATE users SET password_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND is_active=1 AND password_hash=?'
        )
        .run(hash, id, password_hash);
      if (!changed.changes) throw forbidden();
      invalidate.run(id);
      audit(db, id, 'PASSWORD_CHANGED', id);
    }).immediate();
    res.json({ ok: true });
  });

  app.get('/api/users', requireAdmin, (req, res) =>
    res.json({ users: db.prepare(`SELECT ${publicUser} FROM users ORDER BY name`).all() })
  );
  async function saveUser(req, res) {
    const id = req.params.id ? positiveId(req.params.id) : null;
    const admin = req.staff.id;
    const username = requireText(req.body.username, 'Username', { maxLength: 64 });
    const name = requireText(req.body.name, 'Full name', { maxLength: 120 });
    const { role, password } = req.body;
    if (!['ADMIN', 'STAFF'].includes(role)) throw new AppError(400, 'INVALID_ROLE', 'Choose a role.');
    const active = activeFlag(req.body.is_active === undefined ? 1 : req.body.is_active);
    if (!/^[a-zA-Z0-9._-]{3,64}$/.test(username))
      throw new AppError(
        400,
        'INVALID_INPUT',
        'Invalid username. Use 3–64 letters, numbers, dots, underscores or hyphens.'
      );
    let hash;
    if (!id || password !== undefined) {
      validateNewUser({ username, name, password });
      hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    }
    const user = db
      .transaction(() => {
        const actor = userById.get(admin);
        if (
          !actor?.is_active ||
          actor.role !== 'ADMIN' ||
          !db
            .prepare('SELECT 1 FROM staff_sessions WHERE sid=? AND expires_at>?')
            .get(req.sessionID, Date.now())
        )
          throw forbidden();
        const before = id ? userById.get(id) : null;
        if (id && !before) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
        if (db.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').get(username, id ?? 0))
          throw new AppError(409, 'DUPLICATE_USERNAME', 'Username is already taken.');
        if (
          (role !== 'ADMIN' || !active) &&
          !db.prepare("SELECT 1 FROM users WHERE role='ADMIN' AND is_active=1 AND id<>?").get(id ?? 0)
        )
          throw new AppError(409, 'LAST_ADMIN', 'Keep at least one active administrator.');
        let target = id;
        if (id) {
          db.prepare(
            `UPDATE users SET username=?,name=?,role=?,is_active=?,password_hash=coalesce(?,password_hash),updated_at=CURRENT_TIMESTAMP WHERE id=?`
          ).run(username, name, role, active, hash ?? null, id);
          if (hash || !active || role !== before.role) invalidate.run(id);
          if (hash) audit(db, admin, 'PASSWORD_RESET', id);
        } else {
          target = db
            .prepare(
              `INSERT INTO users(username,name,role,is_active,password_hash,updated_at)
          VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)`
            )
            .run(username, name, role, active, hash).lastInsertRowid;
        }
        const after = userById.get(target);
        audit(db, admin, id ? 'USER_UPDATED' : 'USER_CREATED', target, before, after);
        return after;
      })
      .immediate();
    res.status(id ? 200 : 201).json({ user });
  }
  app.post('/api/users', requireAdmin, saveUser);
  app.put('/api/users/:id', requireAdmin, saveUser);

  app.get('/api/audit', requireAdmin, (req, res) => {
    const page = positiveId(req.query.page ?? 1);
    const action = optionalText(req.query.action, 'Action') ?? '';
    const filter = action ? ' WHERE a.action=?' : '';
    const params = action ? [action] : [];
    const actions = db.prepare('SELECT DISTINCT action FROM audit_logs ORDER BY action').pluck().all();
    const total = db
      .prepare('SELECT count(*) FROM audit_logs a' + filter)
      .pluck()
      .get(...params);
    const rows = db
      .prepare(
        `SELECT a.*,u.name AS operator FROM audit_logs a LEFT JOIN users u ON a.user_id=u.id
      ${filter} ORDER BY a.id DESC LIMIT 25 OFFSET ?`
      )
      .all(...params, (page - 1) * 25);
    res.json({ actions, total, rows });
  });

  app.get('/api/settings', requireAdmin, (req, res) => res.json(db.prepare('SELECT * FROM settings').get()));
  app.put('/api/settings', requireAdmin, (req, res) => {
    const result = db
      .transaction(() => {
        const old = db.prepare('SELECT * FROM settings').get();
        const data = { ...old, ...req.body };
        if (req.body.revision !== old.revision)
          throw new AppError(409, 'STALE_SETTINGS', 'Settings changed. Reload before editing.');
        const shop = requireText(data.shop_name, 'Shop name', { maxLength: 100 });
        const phone = data.phone === null || data.phone === '' ? null : normalizePhone(data.phone);
        const address = optionalText(data.address, 'Address', { maxLength: 500 });
        const logo = optionalText(data.logo, 'Logo', { maxLength: 350000 });
        if (logo && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(logo))
          throw new AppError(400, 'INVALID_LOGO', 'Use a PNG, JPEG or WebP image.');
        const rates = {};
        for (const key of Object.keys(DEFAULT_RATES)) rates[key] = positiveId(data[key], key);
        const changed = Object.keys(rates).some((k) => rates[k] !== old[k]);
        if (changed && req.body.confirm !== true)
          throw new AppError(400, 'CONFIRM_REQUIRED', 'Confirm new loyalty rates first.');
        db.prepare(
          `UPDATE settings SET shop_name=?,phone=?,address=?,logo=?,revision=revision+1,
        earning_threshold=?,points_per_threshold=?,redemption_block=?,discount_per_block=? WHERE id=1`
        ).run(
          shop,
          phone,
          address,
          logo,
          rates.earning_threshold,
          rates.points_per_threshold,
          rates.redemption_block,
          rates.discount_per_block
        );
        const after = db.prepare('SELECT * FROM settings').get();
        const summary = (row) => ({ ...row, logo: row.logo ? 'Uploaded' : null });
        audit(
          db,
          req.staff.id,
          changed ? 'LOYALTY_SETTINGS' : 'BUSINESS_SETTINGS',
          1,
          summary(old),
          summary(after)
        );
        return after;
      })
      .immediate();
    res.json(result);
  });
}
