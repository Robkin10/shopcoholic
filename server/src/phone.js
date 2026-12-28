import { AppError } from './http.js';

/** Stores Myanmar numbers consistently: +95 9... / 959... / 09... become 09.... */
export function normalizePhone(value) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new AppError(400, 'INVALID_PHONE', 'phone is required.');
  }

  let digits = String(value).replace(/\D/g, '');
  if (digits.startsWith('0095')) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith('95')) digits = `0${digits.slice(2)}`;
  else if (digits.startsWith('9')) digits = `0${digits}`;

  if (digits.length < 6 || digits.length > 16 || !digits.startsWith('0')) {
    throw new AppError(400, 'INVALID_PHONE', 'Enter a valid phone number.');
  }
  return digits;
}
