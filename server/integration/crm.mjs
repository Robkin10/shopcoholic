import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createApp } from '../src/index.js';
import { createFirstAdmin } from '../src/auth/users.js';
import { calculateCheckout, DEFAULT_RATES } from '../src/domain/loyaltyEngine.js';
import { openDatabase } from '../src/db/database.js';

test('legacy records and opening credit survive migration and reopen', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'shop-migration-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'migration.db');
  const old = new Database(path);
  old.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'));
  old.exec(`INSERT INTO customers(id,name,customer_code,phone,point_balance) VALUES(1,'Legacy','SHP-000001','09123456789',17);
    INSERT INTO orders(customer_id,raw_amount,discount_mmk,net_amount,points_earned,points_redeemed,idempotency_key) VALUES(1,125000,3000,122000,12,10,'legacy');
    INSERT INTO point_ledger(customer_id,order_id,entry_type,delta_points) VALUES(1,1,'REDEEM',-10),(1,1,'EARN',12);`);
  old.close();
  for (let i = 0; i < 2; i++) {
    const db = openDatabase(path);
    assert.deepEqual(
      db.prepare('SELECT previous_points,remaining_points,earning_threshold FROM orders').get(),
      { previous_points: 15, remaining_points: 17, earning_threshold: 10000 }
    );
    assert.deepEqual(db.prepare('SELECT new_balance FROM point_ledger ORDER BY id').pluck().all(), [5, 17]);
    assert.equal(db.prepare('SELECT point_balance FROM customers').pluck().get(), 17);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.equal(db.pragma('journal_mode', { simple: true }), 'wal');
    db.close();
  }
});

test('internal CRM through HTTP', async (t) => {
  const { app, db } = createApp({ dbPath: ':memory:', sessionSecret: randomBytes(36).toString('hex') });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    db.close();
  });
  const password = randomUUID();
  await createFirstAdmin(db, { username: 'owner', name: 'Owner', password });
  const session = () => {
    let cookie = '';
    return async (path, body, status = 200, method = body ? 'POST' : 'GET') => {
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
        method,
        headers: { 'Content-Type': 'application/json', cookie },
        body: body ? JSON.stringify(body) : undefined
      });
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      const json = await res.json();
      if (status)
        assert.equal(res.status, status, path + ': ' + (json.error?.message ?? 'unexpected success'));
      return json;
    };
  };
  const owner = session(),
    staff = session();
  const user = { username: 'clerk', name: 'Clerk', role: 'STAFF', password: randomUUID() };
  const one = (sql) => db.prepare(sql).pluck().get();
  const sale = (pointBalance, rawAmount, pointsToRedeem = 0, rates = DEFAULT_RATES, customer_id = 1) => ({
    customer_id,
    raw_amount: rawAmount,
    points_to_redeem: pointsToRedeem,
    invoice: 'ABC-99',
    idempotency_key: randomUUID(),
    preview: { ...calculateCheckout({ pointBalance, rawAmount, pointsToRedeem, rates }), rates }
  });
  await owner('auth/login', { username: 'owner', password });
  await t.test('staff permissions, admin protection and access checks', async () => {
    await owner('users', user, 201);
    await owner('users/1', { name: 'Owner', username: 'owner', role: 'ADMIN', is_active: 0 }, 409, 'PUT');
    await staff('auth/login', { username: user.username, password: user.password });
    for (const path of ['users', 'reports/daily', 'insights/spending', 'audit', 'settings'])
      await staff(path, null, 403);
    for (const path of ['users', 'customers/1/adjust', 'orders/1/reverse']) await staff(path, {}, 403);
    await staff('settings', {}, 403, 'PUT');
    assert.equal('lifetime' in (await staff('dashboard')), false);
  });
  await t.test('phone uniqueness, registration, literal search and status control', async () => {
    const { customer } = await staff(
      'customers',
      { name: 'May', phone: '+95 9 123 456 789', birthday: '2001-01-31' },
      201
    );
    assert.equal(customer.phone, '09123456789');
    await owner('customers', { name: 'June', phone: '09 123456789' }, 409);
    await owner('customers', { name: 'June', phone: '09911111111' }, 201);
    for (const q of ['May', customer.customer_code, '%2B959123456789', '၀၉၁၂၃၄၅၆၇၈၉'])
      assert.equal((await owner('customers?q=' + q)).total, 1);
    assert.equal((await owner('customers?q=absent')).total, 0);
    await staff('customers/1', { is_active: 0 }, 403, 'PUT');
    await staff('customers/1', { address: 'Yangon' }, 200, 'PUT');
    await owner('customers/1', { is_active: 0 }, 200, 'PUT');
    await staff('checkouts', sale(0, 172000, 10), 409);
    await owner('customers/1', { is_active: 1 }, 200, 'PUT');
  });
  await t.test('immediate redemption, retry and key conflict', async () => {
    const input = sale(0, 172000, 10);
    assert.equal((await staff('checkouts', input, 201)).customer.point_balance, 7);
    assert.equal((await staff('checkouts', input)).idempotent, true);
    await staff('checkouts', { ...input, invoice: 'changed' }, 409);
    await staff('checkouts', { ...sale(7, 68000), preview: null }, 400);
    assert.deepEqual(db.prepare('SELECT new_balance FROM point_ledger ORDER BY id').pluck().all(), [17, 7]);
    assert.equal(one('SELECT count(*) FROM orders'), 1);
  });
  await t.test('concurrent requests cannot spend the same points', async () => {
    const results = await Promise.all([1, 2].map(() => staff('checkouts', sale(7, 68000, 10), null)));
    assert.equal(results.filter((r) => r.error?.code === 'PREVIEW_CHANGED').length, 1);
    assert.equal(one('SELECT point_balance FROM customers WHERE id=1'), 3);
    assert.equal(one('SELECT count(*) FROM orders'), 2);
  });
  await t.test('failure after ledger inserts rolls back order, ledger, balance and totals', async () => {
    db.exec(
      "CREATE TRIGGER fail BEFORE UPDATE OF point_balance ON customers BEGIN SELECT RAISE(ABORT,'test'); END"
    );
    await owner('checkouts', sale(3, 95000, 10), 500);
    db.exec('DROP TRIGGER fail');
    assert.equal(one('SELECT count(*) FROM point_ledger'), 4);
    assert.equal(one('SELECT net FROM customer_totals WHERE customer_id=1'), 234000);
    assert.equal(one('SELECT point_balance FROM customers WHERE id=1'), 3);
  });
  await t.test('review flag, manual credit/debit, compensating reversal, zero-point order', async () => {
    const reverse = { reason: 'Return', idempotency_key: randomUUID() };
    await owner('orders/1/reverse', reverse, 409);
    assert.equal((await owner('audit?action=REVERSAL_REVIEW')).total, 1);
    const credit = {
      balance: 3,
      direction: 'credit',
      amount: 10,
      reason: 'Correction',
      idempotency_key: randomUUID()
    };
    await owner('customers/1/adjust', { ...credit, direction: 'debit' }, 409);
    await owner('customers/1/adjust', credit);
    assert.ok((await owner('customers/1/adjust', credit)).idempotent);
    await owner('customers/1/adjust', {
      ...credit,
      direction: 'debit',
      balance: 13,
      amount: 1,
      idempotency_key: randomUUID()
    });
    assert.equal((await owner('orders/1/reverse', reverse, 201)).customer.point_balance, 5);
    assert.ok((await owner('orders/1/reverse', reverse)).idempotent);
    await owner('orders/1/reverse', { ...reverse, idempotency_key: randomUUID() }, 409);
    await owner('checkouts', sale(5, 9000), 201);
    assert.equal((await owner('orders?q=ABC&status=COMPLETED')).total, 2);
    assert.equal((await staff('orders?export=1')).total, 2);
    await owner('orders/3/reverse', { ...reverse, idempotency_key: randomUUID() }, 201);
    assert.equal(one('SELECT min(new_balance) FROM point_ledger') >= 0, true);
  });
  await t.test('rates require confirmation, stale previews fail and old rates survive', async () => {
    const config = await owner('settings');
    const update = {
      ...config,
      earning_threshold: 20000,
      points_per_threshold: 2,
      redemption_block: 5,
      discount_per_block: 1500
    };
    await owner('settings', update, 400, 'PUT');
    await owner('settings', { ...update, confirm: true }, 200, 'PUT');
    await owner('checkouts', sale(5, 20000), 409);
    const rates = (await owner('context')).rates;
    const { order } = await owner('checkouts', sale(5, 20000, 5, rates), 201);
    assert.deepEqual([order.earning_threshold, order.remaining_points, order.net_amount], [20000, 2, 18500]);
    assert.equal(one('SELECT earning_threshold FROM orders WHERE id=2'), 10000);
  });
  await t.test('reports exclude reversals, avoid ledger duplication and enforce filters', async () => {
    for (const type of [
      'daily',
      'monthly',
      'history',
      'spending',
      'earned',
      'redeemed',
      'discounts',
      'staff'
    ]) {
      const data = await owner('reports/' + type);
      assert.deepEqual(data.summary, {
        purchases: 2,
        gross: 88000,
        net: 83500,
        discounts: 4500,
        earned: 8,
        redeemed: 15
      });
    }
    assert.equal((await owner('reports/outstanding')).summary.balance, 2);
    assert.equal((await owner('reports/adjustments')).summary.delta_points, 9);
    assert.equal((await owner('reports/reversals')).summary.gross, 181000);
    assert.equal((await owner('reports/daily?operator=2&customer=1')).summary.net, 65000);
    assert.equal((await owner('reports/daily?customer=2')).summary.net, 0);
    assert.equal((await owner('reports/daily?to=2000-01-01')).summary.net, 0);
    const dashboard = await owner('dashboard');
    assert.equal(dashboard.today.net, 83500);
    assert.equal(dashboard.trend.length, 14);
    for (const type of ['birthdays', 'inactive', 'eligible', 'spending', 'frequent', 'balance', 'recent'])
      await owner('insights/' + type);
    assert.equal((await owner('customers/1/ledger')).customer.frequency, 2);
    assert.ok(!JSON.stringify((await owner('audit')).rows).includes(password));
    db.prepare("UPDATE orders SET created_at='2025-03-31 17:30:00' WHERE id=2").run();
    assert.equal((await owner('reports/daily?from=2025-04-01&to=2025-04-01')).summary.net, 65000);
  });
  await t.test('password changes, reset and deactivation revoke sessions', async () => {
    const changed = randomUUID();
    await staff('auth/password', { current: user.password, password: changed });
    await staff('auth/me', null, 401);
    await staff('auth/login', { username: user.username, password: changed });
    await owner('users/2', user, 200, 'PUT');
    await staff('auth/me', null, 401);
    await staff('auth/login', user);
    await owner('users/2', { ...user, password: undefined, is_active: 0 }, 200, 'PUT');
    await staff('auth/me', null, 401);
    await staff('auth/login', user, 401);
  });
});
