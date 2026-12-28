import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { openDatabase } from './db/database.js';
import { AppError, nonNegativeInteger, optionalText, requireText } from './http.js';
import { createCustomerService } from './services/customerService.js';
import { createCheckoutService } from './services/checkoutService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function positiveId(value, fieldName) {
  const parsed = nonNegativeInteger(value, fieldName);
  if (parsed < 1) throw new AppError(400, 'INVALID_INPUT', `${fieldName} must be greater than zero.`);
  return parsed;
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function normalizedSearchDigits(value) {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('0095')) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith('95')) digits = `0${digits.slice(2)}`;
  else if (digits.startsWith('9')) digits = `0${digits}`;
  return digits;
}

function readPointsToRedeem(body) {
  if (body.points_to_redeem !== undefined) {
    return nonNegativeInteger(body.points_to_redeem, 'points_to_redeem');
  }
  if (body.redeem_units !== undefined) {
    const units = nonNegativeInteger(body.redeem_units, 'redeem_units');
    const points = units * 10;
    if (!Number.isSafeInteger(points)) {
      throw new AppError(400, 'INVALID_INPUT', 'redeem_units is too large.');
    }
    return points;
  }
  return 0;
}

export function createApp({ dbPath = process.env.DB_PATH || '/data/shopcoholic.db' } = {}) {
  const db = openDatabase(dbPath);
  const customerService = createCustomerService(db);
  const checkoutService = createCheckoutService(db);
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const journalMode = db.pragma('journal_mode', { simple: true });
    res.json({ status: 'ok', database: 'ready', journal_mode: String(journalMode).toUpperCase() });
  });

  app.get('/api/customers', (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    let customers;
    if (!query) {
      customers = db.prepare(`
        SELECT id, customer_code, name, phone, address, point_balance, created_at
        FROM customers ORDER BY id DESC LIMIT 100
      `).all();
    } else {
      const textPattern = `%${escapeLike(query.toLowerCase())}%`;
      const phonePattern = `%${escapeLike(normalizedSearchDigits(query))}%`;
      customers = db.prepare(`
        SELECT id, customer_code, name, phone, address, point_balance, created_at
        FROM customers
        WHERE lower(name) LIKE ? ESCAPE '\\'
           OR lower(customer_code) LIKE ? ESCAPE '\\'
           OR phone LIKE ? ESCAPE '\\'
        ORDER BY id DESC LIMIT 100
      `).all(textPattern, textPattern, phonePattern);
    }
    res.json({ customers });
  });

  app.post('/api/customers', (req, res) => {
    const customer = customerService.create({
      name: requireText(req.body?.name, 'name', { maxLength: 120 }),
      phone: req.body?.phone,
      address: optionalText(req.body?.address, 'address', { maxLength: 500 })
    });
    res.status(201).json({ customer });
  });

  app.get('/api/customers/:id/ledger', (req, res) => {
    const customerId = positiveId(req.params.id, 'customer id');
    const customer = db.prepare(`
      SELECT id, customer_code, name, phone, address, point_balance, created_at
      FROM customers WHERE id = ?
    `).get(customerId);
    if (!customer) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');

    const ledger = db.prepare(`
      SELECT l.id, l.order_id, l.entry_type, l.delta_points, l.note, l.created_at,
        o.raw_amount, o.discount_mmk, o.net_amount, o.status AS order_status
      FROM point_ledger l
      LEFT JOIN orders o ON o.id = l.order_id
      WHERE l.customer_id = ?
      ORDER BY l.id DESC
    `).all(customerId);
    res.json({ customer, ledger });
  });

  app.post('/api/checkouts', (req, res) => {
    const idempotencyKey = requireText(req.body?.idempotency_key, 'idempotency_key', { maxLength: 200 });
    const result = checkoutService.checkout({
      customerId: positiveId(req.body?.customer_id, 'customer_id'),
      rawAmount: nonNegativeInteger(req.body?.raw_amount, 'raw_amount'),
      pointsToRedeem: readPointsToRedeem(req.body ?? {}),
      idempotencyKey
    });
    res.status(result.idempotent ? 200 : 201).json(result);
  });

  app.post('/api/orders/:id/reverse', (req, res) => {
    const result = checkoutService.reverse({
      orderId: positiveId(req.params.id, 'order id'),
      idempotencyKey: requireText(req.body?.idempotency_key, 'idempotency_key', { maxLength: 200 })
    });
    res.status(result.idempotent ? 200 : 201).json(result);
  });

  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use((req, _res, next) => next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}.`)));

  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } });
    }
    const status = error instanceof AppError ? error.status : 500;
    if (status >= 500) console.error(error);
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
