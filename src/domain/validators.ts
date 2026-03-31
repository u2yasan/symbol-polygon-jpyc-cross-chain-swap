import { z } from 'zod';

export const symbolAddressSchema = z.string().regex(/^[A-Z2-7]{39}$/);
export const normalizedSymbolAddressSchema = z.string().transform((value) => value.toUpperCase()).pipe(symbolAddressSchema);

export const positiveIntegerStringSchema = z.string().regex(/^[1-9][0-9]*$/);
export const secretHexSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const hash256HexSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const mosaicIdHexSchema = z.string().regex(/^[0-9a-f]{16}$/);
export const txHashHexSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const generationHashHexSchema = z.string().regex(/^[0-9A-F]{64}$/);
export const normalizedGenerationHashHexSchema = z.string().transform((value) => value.toUpperCase()).pipe(generationHashHexSchema);
export const privateKeyHexSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const normalizedPrivateKeyHexSchema = z.string().transform((value) => value.toLowerCase()).pipe(privateKeyHexSchema);
export const persistedErrorSchema = z.string().max(500);

export const evmAddressSchema = z.string().regex(/^0x[0-9a-f]{40}$/);
export const normalizedEvmAddressSchema = z.string().transform((value) => value.toLowerCase()).pipe(evmAddressSchema);
export const evmPrivateKeySchema = z.string().regex(/^0x[0-9a-f]{64}$/);
export const normalizedEvmPrivateKeySchema = z.string().transform((value) => normalizePrefixedHex(value, 32)).pipe(evmPrivateKeySchema);
export const prefixedHex32Schema = z.string().regex(/^0x[0-9a-f]{64}$/);

export function normalizePrefixedHex(value: string, bytes?: number): string {
  const normalized = value.trim().toLowerCase();
  const body = normalized.startsWith('0x') ? normalized.slice(2) : normalized;
  const expectedLength = bytes === undefined ? undefined : bytes * 2;
  if (!/^[0-9a-f]+$/.test(body)) {
    throw new Error('Expected hex value');
  }

  if (expectedLength !== undefined && body.length !== expectedLength) {
    throw new Error(`Expected ${bytes} bytes`);
  }

  return `0x${body}`;
}
