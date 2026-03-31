import crypto from 'node:crypto';

import { ValidationError } from '../domain/errors.js';

const HEX_REGEX = /^[0-9a-f]+$/;
const SECRET_BYTES = 32;
const SECRET_HASH_BYTES = 32;

export function normalizeHex(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (normalized.length === 0 || normalized.length % 2 !== 0 || !HEX_REGEX.test(normalized)) {
    throw new ValidationError('Expected even-length lowercase hex input');
  }

  return normalized;
}

export function validateSecretHex(secretHex: string): string {
  const normalized = normalizeHex(secretHex);
  if (normalized.length !== SECRET_BYTES * 2) {
    throw new ValidationError(`Secret must be ${SECRET_BYTES} bytes`);
  }

  return normalized;
}

export function validateSecretHashHex(secretHashHex: string): string {
  const normalized = normalizeHex(secretHashHex);
  if (normalized.length !== SECRET_HASH_BYTES * 2) {
    throw new ValidationError(`Secret hash must be ${SECRET_HASH_BYTES} bytes`);
  }

  return normalized;
}

export function hash256Hex(secretHex: string): string {
  const secret = Buffer.from(validateSecretHex(secretHex), 'hex');
  const once = crypto.createHash('sha256').update(secret).digest();
  return crypto.createHash('sha256').update(once).digest('hex');
}
