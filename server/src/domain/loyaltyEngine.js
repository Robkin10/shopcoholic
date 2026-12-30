export const DEFAULT_RATES = Object.freeze({
  earning_threshold: 10000,
  points_per_threshold: 1,
  redemption_block: 10,
  discount_per_block: 3000
});

export class LoyaltyValidationError extends Error {
  constructor(message, code = 'LOYALTY_VALIDATION_ERROR') {
    super(message);
    this.name = 'LoyaltyValidationError';
    this.code = code;
  }
}

function whole(n, label, minimum = 0) {
  if (!Number.isSafeInteger(n) || n < minimum) {
    throw new LoyaltyValidationError(
      `${label} must be a whole number of at least ${minimum}.`,
      'INVALID_AMOUNT'
    );
  }
  return n;
}

export function calculateEarning(rawAmount, rates = DEFAULT_RATES) {
  whole(rawAmount, 'Gross purchase amount', 1);
  const units = Math.floor(rawAmount / whole(rates.earning_threshold, 'Earning threshold', 1));
  return {
    pointsEarned: whole(units * whole(rates.points_per_threshold, 'Points per threshold', 1), 'Points earned')
  };
}

export function calculateDiscount(points, rates = DEFAULT_RATES) {
  whole(points, 'Redeemed points');
  const block = whole(rates.redemption_block, 'Redemption block', 1);
  if (points % block)
    throw new LoyaltyValidationError(`Redeem in blocks of ${block} points.`, 'INVALID_REDEMPTION_UNIT');
  return whole((points / block) * whole(rates.discount_per_block, 'Discount per block', 1), 'Discount');
}

export function redeemablePoints(balance, rates, grossAmount = Number.MAX_SAFE_INTEGER) {
  const block = whole(rates.redemption_block, 'Redemption block', 1);
  const discount = whole(rates.discount_per_block, 'Discount per block', 1);
  return Math.min(Math.floor(balance / block), Math.floor(grossAmount / discount)) * block;
}

// Called by both the live preview and the server inside the write transaction.
export function calculateCheckout({ rawAmount, pointBalance, pointsToRedeem = 0, rates = DEFAULT_RATES }) {
  whole(pointBalance, 'Previous balance');
  const { pointsEarned } = calculateEarning(rawAmount, rates);
  const availablePoints = whole(pointBalance + pointsEarned, 'Available points');
  const maxRedeemablePoints = redeemablePoints(availablePoints, rates, rawAmount);
  const discountMmk = calculateDiscount(pointsToRedeem, rates);
  if (pointsToRedeem > availablePoints)
    throw new LoyaltyValidationError('Insufficient points.', 'INSUFFICIENT_POINTS');
  if (pointsToRedeem > maxRedeemablePoints || discountMmk > rawAmount) {
    throw new LoyaltyValidationError('Discount exceeds the purchase amount.', 'DISCOUNT_EXCEEDS_GROSS');
  }
  return {
    rawAmount,
    previousPoints: pointBalance,
    pointsEarned,
    availablePoints,
    maxRedeemablePoints,
    pointsRedeemed: pointsToRedeem,
    discountMmk,
    netAmount: rawAmount - discountMmk,
    projectedBalance: availablePoints - pointsToRedeem
  };
}
