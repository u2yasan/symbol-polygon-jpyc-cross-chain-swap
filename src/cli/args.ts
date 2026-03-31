import { CliUsageError } from './error.js';

export function parseFlagArgs(args: string[]): Record<string, string> {
  const parsed: Record<string, string> = {};

  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    if (!key?.startsWith('--')) {
      throw new CliUsageError('INVALID_ARGUMENT', `Invalid argument near: ${key ?? '<end>'}`);
    }

    const next = args[index + 1];
    if (next === undefined || next.startsWith('--')) {
      parsed[key.slice(2)] = 'true';
      continue;
    }

    parsed[key.slice(2)] = next;
    index += 1;
  }

  return parsed;
}

export function requireStringArg(parsedArgs: Record<string, string>, name: string): string {
  const value = parsedArgs[name];
  if (!value || value === 'true') {
    throw new CliUsageError('MISSING_ARGUMENT', `Missing required argument --${name}`);
  }

  return value;
}

export function requireNumberArg(parsedArgs: Record<string, string>, name: string): number {
  const value = requireStringArg(parsedArgs, name);
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new CliUsageError('INVALID_ARGUMENT', `Invalid numeric value for --${name}`);
  }

  return parsed;
}

export function requirePositiveIntegerArg(parsedArgs: Record<string, string>, name: string): number {
  const parsed = requireNumberArg(parsedArgs, name);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new CliUsageError('INVALID_ARGUMENT', `--${name} must be a positive integer`);
  }

  return parsed;
}

export function requirePositiveIntegerStringArg(parsedArgs: Record<string, string>, name: string): string {
  const value = requireStringArg(parsedArgs, name);
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new CliUsageError('INVALID_ARGUMENT', `--${name} must be a positive integer string`);
  }

  return value;
}

export function optionalCompressedPubKeyHexArg(parsedArgs: Record<string, string>, name: string): string | undefined {
  const value = parsedArgs[name];
  if (value === undefined || value === 'true') {
    return undefined;
  }

  if (!/^(02|03)[0-9a-fA-F]{64}$/.test(value)) {
    throw new CliUsageError('INVALID_ARGUMENT', `--${name} must be a compressed public key hex string`);
  }

  return value.toLowerCase();
}

export function optionalSymbolAddressArg(parsedArgs: Record<string, string>, name: string): string | undefined {
  const value = parsedArgs[name];
  if (value === undefined || value === 'true') {
    return undefined;
  }

  const normalized = value.toUpperCase();
  if (!/^[A-Z2-7]{39}$/.test(normalized)) {
    throw new CliUsageError('INVALID_ARGUMENT', `--${name} must be a Symbol address string`);
  }

  return normalized;
}

export function optionalNumberArg(parsedArgs: Record<string, string>, name: string): number | undefined {
  const value = parsedArgs[name];
  if (value === undefined || value === 'true') {
    return undefined;
  }

  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new CliUsageError('INVALID_ARGUMENT', `Invalid numeric value for --${name}`);
  }

  return parsed;
}

export function hasBooleanFlag(parsedArgs: Record<string, string>, name: string): boolean {
  return parsedArgs[name] === 'true';
}

export function wantsSummaryOutput(parsedArgs: Record<string, string>): boolean {
  return hasBooleanFlag(parsedArgs, 'summary');
}
