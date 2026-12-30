import { AppError } from './http.js';

export function phoneDigits(value) {
  if (typeof value !== 'string' || !/^\+?[\d၀-၉()\s-]+$/.test(value.trim())) return '';
  const digits = value.replace(/[၀-၉]/g, (digit) => digit.charCodeAt(0) - 0x1040).replace(/\D/g, '');
  if (/^(0095|95)/.test(digits)) return digits.replace(/^(0095|95)0?/, '0');
  if (value.trim().startsWith('+')) return '';
  return digits.startsWith('9') ? '0' + digits : digits;
}

export function normalizePhone(value) {
  const digits = phoneDigits(value);
  if (!/^0[1-9]\d{5,9}$/.test(digits)) {
    throw new AppError(400, 'INVALID_PHONE', 'Enter a Myanmar phone number in local or +95 format.');
  }
  return digits;
}
