export const EARNING_THRESHOLD_MMK = 10_000;
export const REDEMPTION_POINTS_UNIT = 10;
export const REDEMPTION_DISCOUNT_MMK = 3_000;

export class LoyaltyValidationError extends Error {
  constructor(message, code = 'LOYALTY_VALIDATION_ERROR') {
    super(message);
    this.name = 'LoyaltyValidationError';
    this.code = code;
  }
}

function assertMoney(value, fieldName) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new LoyaltyValidationError(`${fieldName} must be a non-negative whole number.`, 'INVALID_AMOUNT');
  }
}

function assertPoints(value, fieldName) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new LoyaltyValidationError(`${fieldName} must be a non-negative whole number.`, 'INVALID_POINTS');
  }
}

function assertBalance(value) {
  if (!Number.isSafeInteger(value)) {
    throw new LoyaltyValidationError('point_balance must be a whole number.', 'INVALID_POINTS');
  }
}

/** Calculates rewards from the original purchase amount, never the discounted amount. */
export function calculateEarning(rawAmount) {
  assertMoney(rawAmount, 'raw_amount');

  const pointsEarned = Math.floor(rawAmount / EARNING_THRESHOLD_MMK);
  const unusedMmk = rawAmount % EARNING_THRESHOLD_MMK;

  return {
    pointsEarned,
    unusedMmk,
    hint: `${pointsEarned} pts earned · ${unusedMmk.toLocaleString('en-US')} MMK unused on this purchase (no carryover)`
  };
}

export function calculateDiscount(pointsToRedeem) {
  assertPoints(pointsToRedeem, 'points_to_redeem');
  if (pointsToRedeem % REDEMPTION_POINTS_UNIT !== 0) {
    throw new LoyaltyValidationError(
      `Points redeemed must be in ${REDEMPTION_POINTS_UNIT}-point units.`,
      'INVALID_REDEMPTION_UNIT'
    );
  }

  return (pointsToRedeem / REDEMPTION_POINTS_UNIT) * REDEMPTION_DISCOUNT_MMK;
}

export function calculateCheckout({ rawAmount, pointBalance, pointsToRedeem = 0 }) {
  assertMoney(rawAmount, 'raw_amount');
  assertBalance(pointBalance);
  assertPoints(pointsToRedeem, 'points_to_redeem');

  if (pointsToRedeem > 0 && pointsToRedeem > pointBalance) {
    throw new LoyaltyValidationError('Insufficient point balance for this redemption.', 'INSUFFICIENT_POINTS');
  }

  const earning = calculateEarning(rawAmount);
  const discountMmk = calculateDiscount(pointsToRedeem);

  return {
    rawAmount,
    discountMmk,
    netAmount: Math.max(0, rawAmount - discountMmk),
    pointsEarned: earning.pointsEarned,
    pointsRedeemed: pointsToRedeem,
    unusedMmk: earning.unusedMmk,
    remainderHint: earning.hint,
    projectedBalance: pointBalance - pointsToRedeem + earning.pointsEarned
  };
}
