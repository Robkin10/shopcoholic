import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCheckout,
  calculateEarning,
  LoyaltyValidationError
} from '../src/domain/loyaltyEngine.js';

test('earns points from the raw MMK amount at the locked threshold', () => {
  const cases = [
    [0, 0, 0],
    [9_999, 0, 9_999],
    [10_000, 1, 0],
    [19_000, 1, 9_000],
    [125_000, 12, 5_000],
    [151_000, 15, 1_000]
  ];

  for (const [rawAmount, pointsEarned, unusedMmk] of cases) {
    const result = calculateEarning(rawAmount);
    assert.equal(result.pointsEarned, pointsEarned, `${rawAmount} MMK earned points`);
    assert.equal(result.unusedMmk, unusedMmk, `${rawAmount} MMK remainder`);
    assert.equal(
      result.hint,
      `${pointsEarned} pts earned · ${unusedMmk.toLocaleString('en-US')} MMK unused on this purchase (no carryover)`
    );
  }
});

test('separate purchases add earned points without carrying over MMK remainders', () => {
  const first = calculateCheckout({ rawAmount: 54_000, pointBalance: 0 });
  const second = calculateCheckout({ rawAmount: 68_000, pointBalance: first.projectedBalance });

  assert.equal(first.pointsEarned, 5);
  assert.equal(first.unusedMmk, 4_000);
  assert.equal(first.projectedBalance, 5);
  assert.equal(second.pointsEarned, 6);
  assert.equal(second.unusedMmk, 8_000);
  assert.equal(second.projectedBalance, 11);
  assert.equal(second.remainderHint, '6 pts earned · 8,000 MMK unused on this purchase (no carryover)');
});

test('a 10-point redemption discounts 3,000 MMK while still earning from raw amount', () => {
  const example125k = calculateCheckout({ rawAmount: 125_000, pointBalance: 25, pointsToRedeem: 10 });
  assert.equal(example125k.discountMmk, 3_000);
  assert.equal(example125k.netAmount, 122_000);
  assert.equal(example125k.pointsEarned, 12);
  assert.equal(example125k.projectedBalance, 27);

  const example151k = calculateCheckout({ rawAmount: 151_000, pointBalance: 25, pointsToRedeem: 10 });
  assert.deepEqual(example151k, {
    rawAmount: 151_000,
    discountMmk: 3_000,
    netAmount: 148_000,
    pointsEarned: 15,
    pointsRedeemed: 10,
    unusedMmk: 1_000,
    remainderHint: '15 pts earned · 1,000 MMK unused on this purchase (no carryover)',
    projectedBalance: 30
  });
});

test('supports multiple 10-point redemption units and never makes net amount negative', () => {
  const result = calculateCheckout({ rawAmount: 5_000, pointBalance: 20, pointsToRedeem: 20 });
  assert.equal(result.discountMmk, 6_000);
  assert.equal(result.netAmount, 0);
  assert.equal(result.projectedBalance, 0);
});

test('rejects an insufficient point balance', () => {
  assert.throws(
    () => calculateCheckout({ rawAmount: 125_000, pointBalance: 9, pointsToRedeem: 10 }),
    (error) => error instanceof LoyaltyValidationError && error.code === 'INSUFFICIENT_POINTS'
  );
});
