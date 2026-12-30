import express from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { DUMMY_HASH } from './users.js';
import { audit } from '../services/audit.js';

export const SESSION_COOKIE = 'shopcoholic.sid';
export const SESSION_DURATION = 12 * 60 * 60 * 1000;
export const REMEMBER_DURATION = 30 * 24 * 60 * 60 * 1000;

export function protectMutations(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('Origin');
  const expected = `${req.protocol}://${req.get('host')}`;
  if (req.get('Sec-Fetch-Site') === 'cross-site' || (origin && origin !== expected)) {
    return res
      .status(403)
      .json({ error: { code: 'INVALID_ORIGIN', message: 'Request origin is not allowed.' } });
  }
  if (!req.is('application/json')) {
    return res
      .status(415)
      .json({ error: { code: 'JSON_REQUIRED', message: 'Request must use application/json.' } });
  }
  return next();
}

export function createAuth(db, { secureCookies = false } = {}) {
  const findUserByName = db.prepare(
    'SELECT id, username, name, password_hash, role, is_active FROM users WHERE username = ? COLLATE NOCASE'
  );
  const findUserById = db.prepare('SELECT id, username, name, role, is_active FROM users WHERE id = ?');
  const router = express.Router();
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json({
          error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Please try again later.' }
        })
  });

  function requireStaff(req, res, next) {
    const userId = req.session?.userId;
    const expiry = req.session?.expiresAt;
    const user =
      Number.isSafeInteger(userId) && Number.isSafeInteger(expiry) && expiry > Date.now()
        ? findUserById.get(userId)
        : null;
    if (!user || user.is_active !== 1) {
      if (req.session && userId) req.session.destroy(() => {});
      return res
        .status(401)
        .json({ error: { code: 'AUTH_REQUIRED', message: 'Please sign in to continue.' } });
    }
    req.staff = { id: user.id, username: user.username, name: user.name, role: user.role };
    return next();
  }

  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const { username, password, remember } = req.body ?? {};
      const validName = typeof username === 'string' && /^[a-zA-Z0-9._-]{3,64}$/.test(username.trim());
      const validPassword = typeof password === 'string' && Buffer.byteLength(password, 'utf8') <= 72;
      const candidate = validName ? findUserByName.get(username.trim()) : null;
      const matches = await bcrypt.compare(
        validPassword ? password : '',
        candidate?.password_hash || DUMMY_HASH
      );
      const user = candidate && findUserByName.get(candidate.username);
      if (
        !user ||
        user.password_hash !== candidate.password_hash ||
        user.is_active !== 1 ||
        !validPassword ||
        !matches
      ) {
        audit(db, user?.id ?? null, 'LOGIN_FAILED');
        return res
          .status(401)
          .json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password' } });
      }

      return req.session.regenerate((error) => {
        if (error) return next(error);
        db.transaction(() => {
          db.prepare('UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?').run(user.id);
          audit(db, user.id, 'LOGIN');
        }).immediate();
        const rememberMe = remember === true;
        req.session.userId = user.id;
        req.session.expiresAt = Date.now() + (rememberMe ? REMEMBER_DURATION : SESSION_DURATION);
        req.session.cookie.maxAge = rememberMe ? REMEMBER_DURATION : null;
        return req.session.save((saveError) => {
          if (saveError) return next(saveError);
          return res.json({
            user: { id: user.id, username: user.username, name: user.name, role: user.role },
            expiresAt: req.session.expiresAt
          });
        });
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/me', requireStaff, (req, res) =>
    res.json({ user: req.staff, expiresAt: req.session.expiresAt })
  );

  router.post('/logout', requireStaff, (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      audit(db, req.staff.id, 'LOGOUT');
      res.clearCookie(SESSION_COOKIE, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookies || req.secure
      });
      return res.json({ ok: true });
    });
  });

  return { router, requireStaff };
}
