export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function requireText(value, fieldName, { maxLength = 255 } = {}) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} is required.`);
  }
  const text = value.trim();
  if (text.length > maxLength) {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} must be at most ${maxLength} characters.`);
  }
  return text;
}

export function optionalText(value, fieldName, { maxLength = 1_000 } = {}) {
  if (value === undefined || value === null || value === '') return null;
  return requireText(value, fieldName, { maxLength });
}

export function nonNegativeInteger(value, fieldName) {
  const number = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value.trim())
      ? Number(value)
      : NaN;

  if (!Number.isSafeInteger(number) || number < 0) {
    throw new AppError(400, 'INVALID_INPUT', `${fieldName} must be a non-negative whole number.`);
  }
  return number;
}
