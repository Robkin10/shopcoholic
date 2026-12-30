import crypto from 'node:crypto';
import { AppError, activeFlag, requireText, optionalText, dateOnly, positiveId } from '../http.js';
import { normalizePhone, phoneDigits } from '../phone.js';
import { audit } from './audit.js';

export function match(query, fields, phone = 'c.phone') {
  const q = optionalText(query, 'Search', { maxLength: 120 }) ?? '';
  const digits = phoneDigits(q);
  const parts = fields.map((field) => `instr(lower(${field}),lower(?))>0`);
  const params = fields.map(() => q);
  if (digits) {
    parts.push(`instr(${phone},?)>0`);
    params.push(digits);
  }
  return { sql: q ? '(' + parts.join(' OR ') + ')' : '1', params: q ? params : [] };
}

export function createCustomerService(db) {
  function list({ q, status, page = 1 }) {
    const { sql, params } = match(q, ['c.name', 'c.customer_code']);
    let where = sql;
    if (status) {
      where += ' AND c.is_active=?';
      params.push(activeFlag(status === 'active' ? 1 : status === 'inactive' ? 0 : null));
    }
    const total = db.prepare('SELECT count(*) AS n FROM customers c WHERE ' + where).get(...params).n;
    const customers = db
      .prepare(
        `SELECT c.*, (SELECT max(created_at) FROM orders WHERE customer_id=c.id AND status='COMPLETED') AS last_purchase
      FROM customers c WHERE ${where} ORDER BY c.id DESC LIMIT 25 OFFSET ?`
      )
      .all(...params, (positiveId(page) - 1) * 25);
    return { customers, total };
  }
  function profile(id) {
    const customer = db
      .prepare(
        `SELECT c.*,t.last_purchase,t.gross,t.net,t.frequency,t.discounts,t.earned,t.redeemed,
      a.name AS creator,b.name AS updater FROM customers c LEFT JOIN customer_totals t ON t.customer_id=c.id
      LEFT JOIN users a ON c.created_by=a.id LEFT JOIN users b ON c.updated_by=b.id WHERE c.id=?`
      )
      .get(id);
    if (!customer) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
    const ledger = db
      .prepare(
        `SELECT l.id,l.customer_id,l.order_id,l.entry_type,l.delta_points,l.previous_balance,l.new_balance,
      l.created_at,l.note,u.name AS operator,o.raw_amount,o.discount_mmk,o.net_amount,o.status AS order_status
      FROM point_ledger l LEFT JOIN users u ON u.id=l.operator_id LEFT JOIN orders o ON o.id=l.order_id
      WHERE l.customer_id=? ORDER BY l.id DESC`
      )
      .all(id);
    return { customer, ledger };
  }

  const save = db.transaction((input, user, id = null) => {
    const old = id ? db.prepare('SELECT * FROM customers WHERE id=?').get(id) : null;
    if (id && !old) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
    const data = { ...old, ...input };
    const active = activeFlag(data.is_active === undefined ? 1 : data.is_active);
    if (active !== (old?.is_active ?? 1) && user.role !== 'ADMIN')
      throw new AppError(403, 'FORBIDDEN', 'Administrator access required.');
    const name = requireText(data.name, 'Name', { maxLength: 120 });
    const phone = normalizePhone(data.phone);
    const address = optionalText(data.address, 'Address', { maxLength: 500 });
    const remarks = optionalText(data.remarks, 'Remarks');
    const birthday = optionalText(data.birthday, 'Birthday');
    if (birthday && dateOnly(birthday) > db.prepare("SELECT date('now','+390 minutes') AS day").get().day)
      throw new AppError(400, 'INVALID_DATE', 'Birthday cannot be in the future.');
    if (db.prepare('SELECT 1 FROM customers WHERE phone=? AND id<>?').get(phone, id ?? 0))
      throw new AppError(409, 'DUPLICATE_PHONE', 'A customer already uses this phone number.');
    let action = 'CUSTOMER_CREATED';
    if (old) {
      action =
        active === old.is_active
          ? 'CUSTOMER_UPDATED'
          : active
            ? 'CUSTOMER_ACTIVATED'
            : 'CUSTOMER_DEACTIVATED';
      db.prepare(
        `UPDATE customers SET name=?,phone=?,address=?,birthday=?,remarks=?,is_active=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`
      ).run(name, phone, address, birthday, remarks, active, user.id, id);
    } else {
      const insert =
        db.prepare(`INSERT INTO customers(customer_code,name,phone,address,birthday,remarks,is_active,created_by,updated_by,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(customer_code) DO NOTHING`);
      for (let i = 0; i < 12 && !id; i++) {
        const code = 'SHP-' + crypto.randomInt(1000000).toString().padStart(6, '0');
        const row = insert.run(code, name, phone, address, birthday, remarks, active, user.id, user.id);
        if (row.changes) id = row.lastInsertRowid;
      }
      if (!id) throw new AppError(503, 'CODE_UNAVAILABLE', 'Please retry customer registration.');
    }
    const customer = db.prepare('SELECT * FROM customers WHERE id=?').get(id);
    audit(db, user.id, action, id, old, customer);
    return { customer };
  }).immediate;
  return { list, profile, save };
}
