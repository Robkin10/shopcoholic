import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { audit } from '../services/audit.js';
import { AppError } from '../http.js';

export const BCRYPT_ROUNDS = 12;
export const DUMMY_HASH = bcrypt.hashSync(randomBytes(32).toString('hex'), BCRYPT_ROUNDS);

export function validateNewUser({ username, name, password }) {
  if (typeof username !== 'string' || !/^[a-zA-Z0-9._-]{3,64}$/.test(username)) {
    throw new AppError(
      400,
      'INVALID_INPUT',
      'Username must be 3-64 letters, numbers, dots, underscores, or hyphens.'
    );
  }
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
    throw new AppError(400, 'INVALID_INPUT', 'Name must be between 1 and 120 characters.');
  }
  if (
    typeof password !== 'string' ||
    password.trim().length < 12 ||
    Buffer.byteLength(password, 'utf8') > 72
  ) {
    throw new AppError(
      400,
      'INVALID_INPUT',
      'Password must be at least 12 characters and at most 72 UTF-8 bytes.'
    );
  }
}

export async function createFirstAdmin(db, input) {
  validateNewUser(input);
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  return db
    .transaction(() => {
      if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
        throw new Error(
          'A staff account already exists. Initial administrator setup is only available for an empty users table.'
        );
      }
      const result = db
        .prepare(
          "INSERT INTO users (username, name, password_hash, role,updated_at) VALUES (?, ?, ?, 'ADMIN',CURRENT_TIMESTAMP)"
        )
        .run(input.username, input.name.trim(), passwordHash);
      const user = {
        id: result.lastInsertRowid,
        username: input.username,
        name: input.name.trim(),
        role: 'ADMIN'
      };
      audit(db, user.id, 'USER_CREATED', user.id, null, user);
      return user;
    })
    .immediate();
}
