import crypto from 'node:crypto';
import { AppError } from '../http.js';
import { normalizePhone } from '../phone.js';

function customerCode() {
  return `SHP-${crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')}`;
}

export function createCustomerService(db) {
  const findByPhone = db.prepare('SELECT id FROM customers WHERE phone = ?');
  const findById = db.prepare('SELECT * FROM customers WHERE id = ?');
  const insert = db.prepare(`
    INSERT INTO customers (customer_code, name, phone, address)
    VALUES (@customer_code, @name, @phone, @address)
  `);

  const create = db.transaction(({ name, phone, address }) => {
    const normalizedPhone = normalizePhone(phone);
    if (findByPhone.get(normalizedPhone)) {
      throw new AppError(409, 'DUPLICATE_PHONE', 'A customer already uses this phone number.');
    }

    for (let attempt = 0; attempt < 12; attempt += 1) {
      try {
        const result = insert.run({
          customer_code: customerCode(),
          name,
          phone: normalizedPhone,
          address
        });
        return findById.get(result.lastInsertRowid);
      } catch (error) {
        // The only expected collision is the randomly generated customer code.
        if (error?.code !== 'SQLITE_CONSTRAINT_UNIQUE') throw error;
        if (findByPhone.get(normalizedPhone)) {
          throw new AppError(409, 'DUPLICATE_PHONE', 'A customer already uses this phone number.');
        }
      }
    }

    throw new AppError(503, 'CUSTOMER_CODE_RETRY_EXHAUSTED', 'Please retry creating this customer.');
  });

  return { create };
}
