import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { createCheckoutService } from '../src/services/checkoutService.js';

test('sequential checkout transactions accumulate points but not purchase remainders', () => {
  const db = new Database(':memory:');
  try {
    db.pragma('foreign_keys = ON');
    db.exec(readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'));
    const customerId = db.prepare("INSERT INTO customers (customer_code, name, phone) VALUES ('SHP-000001', 'Test customer', '09123456789')").run().lastInsertRowid;
    const service = createCheckoutService(db);

    const first = service.checkout({ customerId, rawAmount: 54_000, pointsToRedeem: 0, idempotencyKey: 'purchase-1' });
    const second = service.checkout({ customerId, rawAmount: 68_000, pointsToRedeem: 0, idempotencyKey: 'purchase-2' });

    assert.equal(first.order.points_earned, 5);
    assert.equal(first.summary.unusedMmk, 4_000);
    assert.equal(second.order.points_earned, 6);
    assert.equal(second.summary.unusedMmk, 8_000);
    assert.equal(second.customer.point_balance, 11);
    assert.equal(db.prepare('SELECT point_balance FROM customers WHERE id = ?').get(customerId).point_balance, 11);
    assert.deepEqual(db.prepare('SELECT delta_points FROM point_ledger ORDER BY id').all().map((row) => row.delta_points), [5, 6]);
  } finally {
    db.close();
  }
});
