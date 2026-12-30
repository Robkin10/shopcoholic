import { calculateCheckout, LoyaltyValidationError } from '../domain/loyaltyEngine.js';
import { AppError, nonNegativeInteger, positiveId, requireText, optionalText } from '../http.js';
import { audit } from './audit.js';

export function ratesFor(db) {
  return db
    .prepare(
      'SELECT earning_threshold,points_per_threshold,redemption_block,discount_per_block FROM settings WHERE id=1'
    )
    .get();
}

function conflict() {
  throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'This key belongs to a different request.');
}

export function createCheckoutService(db) {
  const getCustomer = db.prepare('SELECT * FROM customers WHERE id=?');
  const getOrder = db.prepare('SELECT * FROM orders WHERE id=?');
  const updateBalance = db.prepare('UPDATE customers SET point_balance=? WHERE id=?');
  const insertLedger = db.prepare(`INSERT INTO point_ledger
    (customer_id,order_id,entry_type,delta_points,note,operator_id,previous_balance,new_balance,idempotency_key)
    VALUES(?,?,?,?,?,?,?,?,?)`);

  function post(customer, operator, order, type, delta, note, key = null) {
    if (!delta) return;
    const next = customer.point_balance + delta;
    if (!Number.isSafeInteger(next) || next < 0)
      throw new AppError(409, 'INVALID_BALANCE', 'This change would create an invalid balance.');
    const row = insertLedger.run(
      customer.id,
      order,
      type,
      delta,
      note,
      operator,
      customer.point_balance,
      next,
      key
    );
    customer.point_balance = next;
    return row.lastInsertRowid;
  }

  function result(orderId, idempotent = false) {
    const { idempotency_key, ...order } = getOrder.get(orderId);
    return { order, customer: getCustomer.get(order.customer_id), idempotent };
  }

  const checkout = db.transaction(
    ({
      customerId,
      rawAmount,
      pointsToRedeem,
      redeemUnits,
      idempotencyKey,
      invoice = null,
      remarks = null,
      operator = null,
      preview
    }) => {
      const prior = db.prepare('SELECT * FROM orders WHERE idempotency_key=?').get(idempotencyKey);
      const rates = ratesFor(db);
      const redeemed =
        pointsToRedeem ?? (redeemUnits ?? 0) * (prior?.redemption_block ?? rates.redemption_block);
      if (prior) {
        if (
          prior.customer_id !== customerId ||
          prior.raw_amount !== rawAmount ||
          prior.points_redeemed !== redeemed ||
          prior.invoice !== invoice ||
          prior.remarks !== remarks ||
          prior.operator_id !== operator
        )
          conflict();
        return result(prior.id, true);
      }
      const customer = getCustomer.get(customerId);
      if (!customer) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
      if (!customer.is_active) throw new AppError(409, 'INACTIVE', 'This customer is inactive.');
      const pointBalance = customer.point_balance;
      function stale() {
        throw new AppError(
          409,
          'PREVIEW_CHANGED',
          'Balance or rates changed. Review the updated amounts and confirm again.',
          { customer, rates }
        );
      }
      if (
        preview &&
        (preview.previousPoints !== pointBalance ||
          Object.keys(rates).some((key) => preview.rates?.[key] !== rates[key]))
      )
        stale();
      let totals;
      try {
        totals = calculateCheckout({ rawAmount, pointBalance, pointsToRedeem: redeemed, rates });
      } catch (error) {
        if (error instanceof LoyaltyValidationError) throw new AppError(400, error.code, error.message);
        throw error;
      }
      if (preview && Object.keys(totals).some((key) => preview[key] !== totals[key])) stale();

      const id = db
        .prepare(
          `INSERT INTO orders(customer_id,customer_name,customer_phone,raw_amount,discount_mmk,net_amount,
      points_earned,points_redeemed,previous_points,remaining_points,idempotency_key,operator_id,invoice,remarks,
      earning_threshold,points_per_threshold,redemption_block,discount_per_block)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          customerId,
          customer.name,
          customer.phone,
          rawAmount,
          totals.discountMmk,
          totals.netAmount,
          totals.pointsEarned,
          redeemed,
          pointBalance,
          totals.projectedBalance,
          idempotencyKey,
          operator,
          invoice,
          remarks,
          rates.earning_threshold,
          rates.points_per_threshold,
          rates.redemption_block,
          rates.discount_per_block
        ).lastInsertRowid;
      post(customer, operator, id, 'EARN', totals.pointsEarned, 'Gross purchase');
      post(customer, operator, id, 'REDEEM', -redeemed, 'Loyalty discount');
      updateBalance.run(customer.point_balance, customerId);
      audit(db, operator, 'PURCHASE', id, null, { customerId, ...totals });
      if (redeemed) audit(db, operator, 'REDEMPTION', id, totals.availablePoints, totals.projectedBalance);
      return { ...result(id), summary: totals };
    }
  ).immediate;

  const reverse = db.transaction(({ orderId, idempotencyKey, operator, reason }) => {
    const replay = db.prepare('SELECT * FROM order_reversals WHERE idempotency_key=?').get(idempotencyKey);
    if (replay) {
      if (replay.order_id !== orderId || replay.operator_id !== operator || replay.reason !== reason)
        conflict();
      return result(orderId, true);
    }
    const order = getOrder.get(orderId);
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Transaction not found.');
    if (order.status !== 'COMPLETED') throw new AppError(409, 'ORDER_ALREADY_REVERSED', 'Already reversed.');
    const customer = getCustomer.get(order.customer_id);
    const before = customer.point_balance;
    if (before + order.points_redeemed < order.points_earned) {
      // Commit the review flag alone. No financial rows have changed.
      audit(db, operator, 'REVERSAL_REVIEW', orderId, before, null, reason);
      return { review: true };
    }
    db.prepare(
      'INSERT INTO order_reversals(order_id,idempotency_key,operator_id,reason) VALUES(?,?,?,?)'
    ).run(orderId, idempotencyKey, operator, reason);
    post(customer, operator, orderId, 'REVERSE', order.points_redeemed, 'Restore redemption · ' + reason);
    post(customer, operator, orderId, 'REVERSE', -order.points_earned, 'Remove earnings · ' + reason);
    updateBalance.run(customer.point_balance, customer.id);
    db.prepare("UPDATE orders SET status='REVERSED' WHERE id=?").run(orderId);
    audit(db, operator, 'REVERSAL', orderId, before, customer.point_balance, reason);
    return result(orderId);
  }).immediate;

  const adjust = db.transaction((id, operator, body) => {
    const key = requireText(body.idempotency_key, 'Request key', { maxLength: 200 });
    const reason = requireText(body.reason, 'Reason');
    const amount = positiveId(body.amount, 'Points');
    if (!['credit', 'debit'].includes(body.direction))
      throw new AppError(400, 'INVALID_INPUT', 'Choose add or deduct.');
    const delta = body.direction === 'credit' ? amount : -amount;
    const replay = db.prepare('SELECT * FROM point_ledger WHERE idempotency_key=?').get(key);
    const customer = getCustomer.get(id);
    if (!customer) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
    if (replay) {
      if (
        replay.customer_id !== id ||
        replay.delta_points !== delta ||
        replay.note !== reason ||
        replay.operator_id !== operator
      )
        conflict();
      return { customer, idempotent: true };
    }
    const before = customer.point_balance;
    if (before !== nonNegativeInteger(body.balance, 'Balance'))
      throw new AppError(409, 'PREVIEW_CHANGED', 'Balance changed. Reopen the profile to review it.');
    const entry = post(customer, operator, null, 'ADJUST', delta, reason, key);
    updateBalance.run(customer.point_balance, id);
    audit(
      db,
      operator,
      'POINT_ADJUSTMENT',
      entry,
      { customer_id: id, balance: before },
      { balance: customer.point_balance },
      reason
    );
    return { customer };
  }).immediate;

  return {
    checkout,
    adjust,
    reverse(input) {
      const answer = reverse({ ...input, reason: requireText(input.reason, 'Reversal reason') });
      if (answer.review)
        throw new AppError(
          409,
          'REVERSAL_REVIEW',
          'Insufficient points. Flagged for administrator review in Audit Logs.'
        );
      return answer;
    }
  };
}

export function checkoutInput(body, operator) {
  if (!body.preview || typeof body.preview !== 'object')
    throw new AppError(400, 'PREVIEW_REQUIRED', 'Review the purchase before confirming.');
  if (body.points_to_redeem !== undefined && body.redeem_units !== undefined)
    throw new AppError(400, 'INVALID_INPUT', 'Choose only one redemption format.');
  return {
    customerId: positiveId(body.customer_id, 'Customer'),
    rawAmount: positiveId(body.raw_amount, 'Gross amount'),
    pointsToRedeem:
      body.points_to_redeem === undefined ? undefined : nonNegativeInteger(body.points_to_redeem, 'Points'),
    redeemUnits: body.redeem_units === undefined ? undefined : nonNegativeInteger(body.redeem_units, 'Units'),
    invoice: optionalText(body.invoice, 'Invoice', { maxLength: 100 }),
    remarks: optionalText(body.remarks, 'Remarks'),
    operator,
    preview: body.preview,
    idempotencyKey: requireText(body.idempotency_key, 'Request key', { maxLength: 200 })
  };
}
