import { calculateCheckout, LoyaltyValidationError } from '../domain/loyaltyEngine.js';
import { AppError } from '../http.js';

function toAppError(error) {
  if (error instanceof LoyaltyValidationError) {
    return new AppError(400, error.code, error.message);
  }
  return error;
}

export function createCheckoutService(db) {
  const getCustomer = db.prepare('SELECT * FROM customers WHERE id = ?');
  const getOrder = db.prepare('SELECT * FROM orders WHERE id = ?');
  const getOrderByKey = db.prepare('SELECT * FROM orders WHERE idempotency_key = ?');
  const getOrderWithCustomer = db.prepare(`
    SELECT o.*, c.id AS customer_id, c.customer_code, c.name AS customer_name, c.phone AS customer_phone,
      c.address AS customer_address, c.point_balance
    FROM orders o JOIN customers c ON c.id = o.customer_id
    WHERE o.id = ?
  `);
  const insertOrder = db.prepare(`
    INSERT INTO orders (
      customer_id, raw_amount, discount_mmk, net_amount,
      points_earned, points_redeemed, status, idempotency_key
    ) VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', ?)
  `);
  const insertLedger = db.prepare(`
    INSERT INTO point_ledger (customer_id, order_id, entry_type, delta_points, note)
    VALUES (?, ?, ?, ?, ?)
  `);
  const updateBalance = db.prepare('UPDATE customers SET point_balance = ? WHERE id = ?');
  const getReversalByKey = db.prepare('SELECT * FROM order_reversals WHERE idempotency_key = ?');
  const getReversalByOrder = db.prepare('SELECT * FROM order_reversals WHERE order_id = ?');
  const insertReversal = db.prepare('INSERT INTO order_reversals (order_id, idempotency_key) VALUES (?, ?)');
  const reverseOrder = db.prepare("UPDATE orders SET status = 'REVERSED' WHERE id = ?");

  function customerPayload(row) {
    return {
      id: row.customer_id,
      customer_code: row.customer_code,
      name: row.customer_name,
      phone: row.customer_phone,
      address: row.customer_address,
      point_balance: row.point_balance
    };
  }

  function orderPayload(order) {
    return {
      id: order.id,
      customer_id: order.customer_id,
      raw_amount: order.raw_amount,
      discount_mmk: order.discount_mmk,
      net_amount: order.net_amount,
      points_earned: order.points_earned,
      points_redeemed: order.points_redeemed,
      status: order.status,
      idempotency_key: order.idempotency_key,
      created_at: order.created_at
    };
  }

  const checkout = db.transaction(({ customerId, rawAmount, pointsToRedeem, idempotencyKey }) => {
    const prior = getOrderByKey.get(idempotencyKey);
    if (prior) {
      const row = getOrderWithCustomer.get(prior.id);
      return { order: orderPayload(row), customer: customerPayload(row), idempotent: true };
    }

    const customer = getCustomer.get(customerId);
    if (!customer) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');

    let totals;
    try {
      totals = calculateCheckout({
        rawAmount,
        pointBalance: customer.point_balance,
        pointsToRedeem
      });
    } catch (error) {
      throw toAppError(error);
    }

    const inserted = insertOrder.run(
      customer.id,
      totals.rawAmount,
      totals.discountMmk,
      totals.netAmount,
      totals.pointsEarned,
      totals.pointsRedeemed,
      idempotencyKey
    );
    const orderId = inserted.lastInsertRowid;

    if (totals.pointsRedeemed > 0) {
      insertLedger.run(customer.id, orderId, 'REDEEM', -totals.pointsRedeemed, 'Checkout redemption');
    }
    if (totals.pointsEarned > 0) {
      insertLedger.run(customer.id, orderId, 'EARN', totals.pointsEarned, 'Points earned from raw purchase amount');
    }
    updateBalance.run(totals.projectedBalance, customer.id);

    const row = getOrderWithCustomer.get(orderId);
    return {
      order: orderPayload(row),
      customer: customerPayload(row),
      summary: totals,
      idempotent: false
    };
  });

  const reverse = db.transaction(({ orderId, idempotencyKey }) => {
    const replay = getReversalByKey.get(idempotencyKey);
    if (replay) {
      if (replay.order_id !== orderId) {
        throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'This reversal key belongs to another order.');
      }
      const row = getOrderWithCustomer.get(orderId);
      return { order: orderPayload(row), customer: customerPayload(row), idempotent: true };
    }

    const order = getOrder.get(orderId);
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    if (getReversalByOrder.get(orderId) || order.status === 'REVERSED') {
      throw new AppError(409, 'ORDER_ALREADY_REVERSED', 'This order has already been reversed.');
    }

    const customer = getCustomer.get(order.customer_id);
    const balanceDelta = order.points_redeemed - order.points_earned;

    insertReversal.run(orderId, idempotencyKey);
    if (order.points_earned > 0) {
      insertLedger.run(customer.id, orderId, 'REVERSE', -order.points_earned, 'Reversal: remove earned points');
    }
    if (order.points_redeemed > 0) {
      insertLedger.run(customer.id, orderId, 'REVERSE', order.points_redeemed, 'Reversal: restore redeemed points');
    }
    updateBalance.run(customer.point_balance + balanceDelta, customer.id);
    reverseOrder.run(orderId);

    const row = getOrderWithCustomer.get(orderId);
    return { order: orderPayload(row), customer: customerPayload(row), idempotent: false };
  });

  return { checkout, reverse };
}
