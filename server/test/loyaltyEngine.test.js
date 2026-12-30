import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCheckout, calculateEarning, LoyaltyValidationError } from '../src/domain/loyaltyEngine.js';

const cases = [
  [0, 172000, 17, 17, 10, 10, 3000, 169000, 7],
  [7, 68000, 6, 13, 10, 10, 3000, 65000, 3],
  [3, 95000, 9, 12, 10, 0, 0, 95000, 12],
  [12, 185000, 18, 30, 30, 30, 9000, 176000, 0],
  [0, 9000, 0, 0, 0, 0, 0, 9000, 0],
  [20, 5000, 0, 20, 10, 10, 3000, 2000, 10]
];
cases.forEach(
  (
    [
      previousPoints,
      rawAmount,
      pointsEarned,
      availablePoints,
      maxRedeemablePoints,
      pointsRedeemed,
      discountMmk,
      netAmount,
      projectedBalance
    ],
    i
  ) => {
    test(`Acceptance ${i + 1} – ${rawAmount} MMK with ${pointsRedeemed} points redeemed`, () => {
      assert.deepEqual(
        calculateCheckout({ pointBalance: previousPoints, rawAmount, pointsToRedeem: pointsRedeemed }),
        {
          previousPoints,
          rawAmount,
          pointsEarned,
          availablePoints,
          maxRedeemablePoints,
          pointsRedeemed,
          discountMmk,
          netAmount,
          projectedBalance
        }
      );
    });
  }
);
for (const [n, pointBalance, rawAmount, pointsToRedeem, code] of [
  [7, 25, 9000, 15, 'INVALID_REDEMPTION_UNIT'],
  [8, 9, 9000, 10, 'INSUFFICIENT_POINTS'],
  [9, 50, 2000, 10, 'DISCOUNT_EXCEEDS_GROSS']
])
  test(`Acceptance ${n} – ${code}`, () =>
    assert.throws(() => calculateCheckout({ pointBalance, rawAmount, pointsToRedeem }), { code }));

test('Acceptance 10 – each receipt earns independently', () => {
  const first = calculateCheckout({ pointBalance: 0, rawAmount: 54000 });
  const second = calculateCheckout({ pointBalance: first.projectedBalance, rawAmount: 68000 });
  assert.deepEqual([first.pointsEarned, second.pointsEarned, second.projectedBalance], [5, 6, 11]);
});
test('Whole gross MMK and valid points only', () => {
  for (const amount of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => calculateEarning(amount), LoyaltyValidationError);
  for (const pointsToRedeem of [-10, 0.5, 1, 5, 7, 9, 11, 15, 19, 25, 35])
    assert.throws(
      () => calculateCheckout({ rawAmount: 500000, pointBalance: 50, pointsToRedeem }),
      LoyaltyValidationError
    );
  for (const amount of [9999, 10000, 19999, 20000, 99999, 100000, 125000, 151000])
    assert.equal(calculateEarning(amount).pointsEarned, Math.floor(amount / 10000));
  const sale = calculateCheckout({ pointBalance: 25, rawAmount: 151000, pointsToRedeem: 10 });
  assert.deepEqual([sale.pointsEarned, sale.netAmount, sale.projectedBalance], [15, 148000, 30]);
  assert.equal(calculateCheckout({ pointBalance: 10, rawAmount: 3000, pointsToRedeem: 10 }).netAmount, 0);
});
