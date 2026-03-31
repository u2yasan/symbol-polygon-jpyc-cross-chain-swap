import { RETRY_STALLED_WARNING_CODE } from '../../app/retry-summary.js';
import { loadStoreEnv } from '../../config/env.js';
import { CliUsageError } from '../error.js';
import { hasBooleanFlag, parseFlagArgs } from '../args.js';
import { writeCommandResult } from '../output.js';
import { presentListStalledResult } from '../presenters.js';
import { createCliStore } from '../store.js';

interface ListStalledOptions {
  countOnly?: boolean;
  limit?: number;
  warningCode?: string;
  updatedSince?: string;
}

interface ListStalledCommandDeps {
  now?: () => Date;
}

export async function runListStalledCommand(
  args: string[] = [],
  deps: ListStalledCommandDeps = {},
): Promise<void> {
  const options = parseListStalledArgs(args);
  const env = loadStoreEnv();
  const store = createCliStore(env.SWAP_DATA_DIR);
  const { records, errors } = await store.listWithErrors();
  writeCommandResult(
    'list-stalled',
    presentListStalledResult(records, errors, options, (deps.now ?? (() => new Date()))().toISOString()),
  );
}

function parseListStalledArgs(args: string[]): ListStalledOptions {
  const parsedArgs = parseFlagArgs(args);
  const countOnly = hasBooleanFlag(parsedArgs, 'count-only');
  const limit = parseOptionalPositiveInteger(parsedArgs.limit, 'limit');
  const warningCode = parseOptionalWarningCode(parsedArgs['warning-code']);
  const updatedSince = parseOptionalIsoTimestamp(parsedArgs['updated-since']);

  return {
    ...(countOnly ? { countOnly: true } : {}),
    ...(limit === undefined ? {} : { limit }),
    ...(warningCode === undefined ? {} : { warningCode }),
    ...(updatedSince === undefined ? {} : { updatedSince }),
  };
}

function parseOptionalPositiveInteger(value: string | undefined, name: string): number | undefined {
  if (value === undefined || value === 'true') {
    return undefined;
  }

  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new CliUsageError('INVALID_ARGUMENT', `--${name} must be a positive integer`);
  }

  return Number(value);
}

function parseOptionalWarningCode(value: string | undefined): string | undefined {
  if (value === undefined || value === 'true') {
    return undefined;
  }

  if (value !== RETRY_STALLED_WARNING_CODE) {
    throw new CliUsageError(
      'INVALID_ARGUMENT',
      `--warning-code must be ${RETRY_STALLED_WARNING_CODE}`,
    );
  }

  return value;
}

function parseOptionalIsoTimestamp(value: string | undefined): string | undefined {
  if (value === undefined || value === 'true') {
    return undefined;
  }

  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    throw new CliUsageError('INVALID_ARGUMENT', '--updated-since must be an ISO-8601 timestamp');
  }

  return new Date(parsed).toISOString();
}
