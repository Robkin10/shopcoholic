import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/index.js';
import { createFirstAdmin } from '../src/auth/users.js';

test('staff authentication protects APIs and preserves existing loyalty records', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shopcoholic-auth-test-'));
  const dbPath = path.join(directory, 'test.db');
  const oldDb = new Database(dbPath);
  oldDb.exec(fs.readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'));
  oldDb
    .prepare(
      "INSERT INTO customers (customer_code, name, phone, point_balance) VALUES ('SHP-000001', 'Existing customer', '09123456789', 25)"
    )
    .run();
  oldDb.close();

  assert.throws(() => createApp({ dbPath, sessionSecret: '' }), /SESSION_SECRET/);
  const secret = randomBytes(48).toString('hex');
  const { app, db } = createApp({ dbPath, sessionSecret: secret });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (url, { method = 'GET', body, cookie, headers = {} } = {}) =>
    fetch(base + url, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
  const cookieFrom = (response) => response.headers.get('set-cookie')?.split(';')[0];
  const login = (username, password, remember = false, cookie) =>
    call('/api/auth/login', {
      method: 'POST',
      body: { username, password, remember },
      cookie
    });

  assert.equal(db.prepare('SELECT point_balance FROM customers WHERE id = 1').get().point_balance, 25);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '001_staff_auth'").get().n,
    1
  );
  assert.equal((await call('/api/health')).status, 200);
  for (const [method, route] of [
    ['GET', '/api/customers'],
    ['POST', '/api/customers'],
    ['GET', '/api/customers/1/ledger'],
    ['POST', '/api/checkouts'],
    ['POST', '/api/orders/1/reverse'],
    ['GET', '/api/auth/me']
  ]) {
    assert.equal(
      (await call(route, { method, ...(method === 'POST' ? { body: {} } : {}) })).status,
      401,
      route
    );
  }

  const password = randomBytes(24).toString('hex');
  const otherPassword = randomBytes(24).toString('hex');
  const first = await createFirstAdmin(db, { username: 'staff-admin', name: 'Staff Admin', password });
  assert.equal(first.role, 'ADMIN');
  const stored = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(first.id);
  assert.notEqual(stored.password_hash, password);
  assert.equal(await bcrypt.compare(password, stored.password_hash), true);
  await assert.rejects(
    createFirstAdmin(db, { username: 'another', name: 'Another', password }),
    /already exists/
  );

  const invalid = await login('staff-admin', otherPassword);
  assert.equal(invalid.status, 401);
  assert.equal((await invalid.json()).error.message, 'Invalid username or password');
  const missing = await login('missing-user', password);
  assert.equal(missing.status, 401);
  assert.equal((await missing.json()).error.message, 'Invalid username or password');

  db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(first.id);
  assert.equal((await login('staff-admin', password)).status, 401);
  db.prepare('UPDATE users SET is_active = 1 WHERE id = ?').run(first.id);

  const signedIn = await login('staff-admin', password);
  assert.equal(signedIn.status, 200);
  const loginBody = await signedIn.json();
  assert.equal(loginBody.user.name, 'Staff Admin');
  assert.equal('password_hash' in loginBody.user, false);
  const sessionHeader = signedIn.headers.get('set-cookie');
  assert.match(sessionHeader, /HttpOnly/i);
  assert.match(sessionHeader, /SameSite=Lax/i);
  assert.doesNotMatch(sessionHeader, /Max-Age/i);
  const cookie = cookieFrom(signedIn);
  assert.equal((await call('/api/auth/me', { cookie })).status, 200);
  assert.equal(
    (await call('/api/auth/me', { cookie })).status,
    200,
    'session persists across a new request as on refresh'
  );
  assert.equal((await call('/api/customers', { cookie })).status, 200);
  assert.equal(
    (
      await call('/api/customers', {
        method: 'POST',
        body: {},
        cookie,
        headers: { Origin: 'https://example.invalid' }
      })
    ).status,
    403
  );
  assert.equal((await call('/api/auth/logout', { method: 'POST', cookie })).status, 415);

  const remembered = await login('staff-admin', password, true, cookie);
  assert.equal(remembered.status, 200);
  const expires = /Expires=([^;]+)/i.exec(remembered.headers.get('set-cookie'));
  const rememberedExpiry = (await remembered.json()).expiresAt;
  assert.ok(Math.abs(rememberedExpiry - Date.now() - 2592000000) < 5000);
  assert.ok(expires && Math.abs(Date.parse(expires[1]) - rememberedExpiry) < 2000);
  const rememberedCookie = cookieFrom(remembered);
  assert.notEqual(rememberedCookie, cookie, 'login regenerates the session identifier');
  assert.equal((await call('/api/auth/me', { cookie })).status, 401);

  const logout = await call('/api/auth/logout', { method: 'POST', body: {}, cookie: rememberedCookie });
  assert.equal(logout.status, 200);
  assert.equal((await call('/api/auth/me', { cookie: rememberedCookie })).status, 401);

  const newLogin = await login('staff-admin', password);
  const newCookie = cookieFrom(newLogin);
  db.prepare('UPDATE staff_sessions SET expires_at = 0').run();
  assert.equal(
    (await call('/api/auth/me', { cookie: newCookie })).status,
    401,
    'expired sessions cannot be used'
  );

  const activeLogin = await login('staff-admin', password);
  const activeCookie = cookieFrom(activeLogin);
  db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(first.id);
  assert.equal(
    (await call('/api/customers', { cookie: activeCookie })).status,
    401,
    'disabled staff lose existing access'
  );
  assert.equal(db.prepare('SELECT point_balance FROM customers WHERE id = 1').get().point_balance, 25);
});

test('login attempts are rate limited', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shopcoholic-rate-test-'));
  const { app, db } = createApp({
    dbPath: path.join(directory, 'test.db'),
    sessionSecret: randomBytes(48).toString('hex')
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  for (let i = 0; i < 10; i += 1) {
    const response = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'unknown', password: 'incorrect' })
    });
    assert.equal(response.status, 401);
  }
  const blocked = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'unknown', password: 'incorrect' })
  });
  assert.equal(blocked.status, 429);
});
