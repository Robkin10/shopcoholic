import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import { defaultDbPath, openDatabase } from './db/database.js';
import { AppError, positiveId, requireText } from './http.js';
import { createCustomerService } from './services/customerService.js';
import { requireAdmin, installAdmin } from './services/admin.js';
import { dashboard, report, history, insights } from './services/reporting.js';
import { createCheckoutService, checkoutInput, ratesFor } from './services/checkoutService.js';
import { createAuth, protectMutations, SESSION_COOKIE } from './auth/auth.js';
import { SqliteSessionStore } from './auth/sessionStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({
  dbPath = process.env.DB_PATH || defaultDbPath,
  sessionSecret = process.env.SESSION_SECRET,
  secureCookies = process.env.SESSION_COOKIE_SECURE === 'true',
  trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0)
} = {}) {
  if (typeof sessionSecret !== 'string' || sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be set to a random value of at least 32 characters.');
  }
  if (!Number.isSafeInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
  }
  const db = openDatabase(dbPath);
  const customerService = createCustomerService(db);
  const checkoutService = createCheckoutService(db);
  const app = express();

  app.disable('x-powered-by');
  if (trustProxyHops) app.set('trust proxy', trustProxyHops);
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', protectMutations);
  app.use(express.json({ limit: '375kb' }));
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'"
    });
    if (!req.body) req.body = {};
    next();
  });
  app.use(
    session({
      name: SESSION_COOKIE,
      secret: sessionSecret,
      store: new SqliteSessionStore(db),
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'lax', secure: secureCookies || 'auto', path: '/' }
    })
  );

  app.get('/api/health', (_req, res) => {
    const journalMode = db.pragma('journal_mode', { simple: true });
    res.json({ status: 'ok', database: 'ready', journal_mode: String(journalMode).toUpperCase() });
  });

  const auth = createAuth(db, { secureCookies });
  app.use('/api/auth', auth.router);
  app.use('/api', auth.requireStaff);

  installAdmin(app, db);
  app.get('/api/context', (req, res) => {
    const brand = db.prepare('SELECT shop_name,logo FROM settings').get();
    res.json({ brand, rates: ratesFor(db) });
  });
  app.get('/api/dashboard', (req, res) =>
    res.json(dashboard(db, req.staff, positiveId(req.query.days ?? 14)))
  );
  app.get('/api/customers', (req, res) => res.json(customerService.list(req.query)));
  app.post('/api/customers', (req, res) => res.status(201).json(customerService.save(req.body, req.staff)));
  app.put('/api/customers/:id', (req, res) =>
    res.json(customerService.save(req.body, req.staff, positiveId(req.params.id)))
  );
  app.get(['/api/customers/:id/ledger', '/api/customers/:id'], (req, res) => {
    const data = customerService.profile(positiveId(req.params.id));
    if (req.staff.role !== 'ADMIN') {
      data.ledger = data.ledger.map(({ raw_amount, discount_mmk, net_amount, note, ...entry }) => entry);
      for (const field of ['gross', 'net', 'discounts']) delete data.customer[field];
    }
    res.json(data);
  });
  app.post('/api/customers/:id/adjust', requireAdmin, (req, res) => {
    res.json(checkoutService.adjust(positiveId(req.params.id), req.staff.id, req.body));
  });
  app.post('/api/checkouts', (req, res) => {
    const result = checkoutService.checkout(checkoutInput(req.body, req.staff.id));
    res.status(result.idempotent ? 200 : 201).json(result);
  });
  app.get('/api/orders', (req, res) => res.json(history(db, req.query, req.staff)));
  app.post('/api/orders/:id/reverse', requireAdmin, (req, res) => {
    const result = checkoutService.reverse({
      orderId: positiveId(req.params.id),
      operator: req.staff.id,
      reason: req.body.reason,
      idempotencyKey: requireText(req.body.idempotency_key, 'Request key', { maxLength: 200 })
    });
    res.status(result.idempotent ? 200 : 201).json(result);
  });
  app.get('/api/reports/:type', requireAdmin, (req, res) => res.json(report(db, req.params.type, req.query)));
  app.get('/api/insights/:type', requireAdmin, (req, res) => res.json(insights(db, req.params.type)));

  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use((req, _res, next) =>
    next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}.`))
  );

  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && 'body' in error) {
      return res
        .status(400)
        .json({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } });
    }
    if (error.type === 'entity.too.large')
      return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Request too large.' } });
    const status = error instanceof AppError ? error.status : 500;
    if (status >= 500) console.error(error.code ?? error.name);
    return res.status(status).json({
      error: {
        code: error instanceof AppError ? error.code : 'INTERNAL_ERROR',
        message: error instanceof AppError ? error.message : 'An unexpected server error occurred.',
        ...(error instanceof AppError && error.details ? { details: error.details } : {})
      }
    });
  });

  return { app, db };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const { app, db } = createApp();
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Shopcoholic API listening on port ${port}`);
  });

  const stop = () => {
    server.close(() => db.close());
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
