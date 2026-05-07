import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

const PREFLIGHT_ERROR_CODES = {
  STRICT_TOKEN_METADATA_FAILED: 'PREFLIGHT_STRICT_TOKEN_METADATA_FAILED',
};

const PREFLIGHT_WARNING_SEVERITY_PRIORITY = {
  warning: 1,
};

const options = parseArgs(process.argv.slice(2));
const network = options.network ?? 'polygon';
const cachePath = process.env.HARDHAT_CACHE_PATH ?? `${process.cwd()}/cache/hardhat`;
const homePath = process.env.PREFLIGHT_HOME ?? `${process.cwd()}/.home`;
const xdgCachePath = process.env.PREFLIGHT_XDG_CACHE_HOME ?? `${process.cwd()}/.cache`;
const env = {
  ...process.env,
  HOME: homePath,
  XDG_CACHE_HOME: xdgCachePath,
  HARDHAT_CACHE_PATH: cachePath,
};

mkdirSync(homePath, { recursive: true });
mkdirSync(xdgCachePath, { recursive: true });
mkdirSync(dirname(resolve(cachePath)), { recursive: true });
mkdirSync(resolve(cachePath), { recursive: true });

if (options.amount) {
  env.PREFLIGHT_APPROVE_AMOUNT = options.amount;
}
if (options.token) {
  env.PREFLIGHT_TOKEN_ADDRESS = options.token;
}
if (options.minNativeBalanceWei) {
  env.PREFLIGHT_MIN_NATIVE_BALANCE_WEI = options.minNativeBalanceWei;
}
if (options.ownerBalanceShareWarnThresholdBps) {
  env.PREFLIGHT_OWNER_BALANCE_SHARE_WARN_THRESHOLD_BPS = options.ownerBalanceShareWarnThresholdBps;
}
if (options.strictTokenMetadata) {
  env.PREFLIGHT_STRICT_TOKEN_METADATA = '1';
}
if (options.deployMockToken) {
  env.PREFLIGHT_DEPLOY_MOCK_TOKEN = '1';
}
if (options.deployNoMetadataMockToken) {
  env.PREFLIGHT_DEPLOY_NO_METADATA_MOCK_TOKEN = '1';
}

const hardhat = `${process.cwd()}/node_modules/.bin/hardhat`;
const result = spawnSync(
  hardhat,
  ['run', 'scripts/preflight-polygon.ts', '--network', network],
  {
    stdio: 'pipe',
    env,
    encoding: 'utf8',
  },
);

if (result.error) {
  throw result.error;
}

if (result.stdout) {
  process.stdout.write(result.stdout);
}
if (result.stderr) {
  process.stderr.write(result.stderr);
}

if ((result.status ?? 1) === 0) {
  const payload = parsePreflightPayload(result.stdout ?? '');
  printWarningSummary(payload);

  if (options.writeEnvFile) {
    writeEnvFile(options.writeEnvFile, payload);
  }
}

if ((result.status ?? 1) !== 0) {
  printFailureRemediation(result.stderr ?? '', options);
}

process.exitCode = result.status ?? 1;

function parseArgs(argv) {
  const parsed = {};

  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key?.startsWith('--')) {
      continue;
    }

    if (key === '--deploy-mock-token') {
      parsed.deployMockToken = true;
      continue;
    }

    if (key === '--deploy-no-metadata-mock-token') {
      parsed.deployNoMetadataMockToken = true;
      continue;
    }

    if (key === '--strict-token-metadata') {
      parsed.strictTokenMetadata = true;
      continue;
    }

    if (key === '--write-env-file') {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`Missing value for ${key}`);
      }
      parsed.writeEnvFile = value;
      index += 1;
      continue;
    }

    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${key}`);
    }

    switch (key) {
      case '--network':
        parsed.network = value;
        break;
      case '--amount':
        parsed.amount = value;
        break;
      case '--token':
        parsed.token = value;
        break;
      case '--min-native-balance-wei':
        parsed.minNativeBalanceWei = value;
        break;
      case '--owner-balance-share-warn-threshold-bps':
        parsed.ownerBalanceShareWarnThresholdBps = value;
        break;
      default:
        break;
    }

    index += 1;
  }

  return parsed;
}

function parsePreflightPayload(stdout) {
  const trimmed = stdout.trim();
  const objectStart = trimmed.lastIndexOf('\n{');
  const jsonText = objectStart >= 0 ? trimmed.slice(objectStart + 1) : trimmed;
  return JSON.parse(jsonText);
}

function writeEnvFile(path, payload) {
  if (!Array.isArray(payload.env)) {
    throw new Error('Preflight output did not contain env lines');
  }
  writeFileSync(path, `${payload.env.join('\n')}\n`, 'utf8');
}

function printWarningSummary(payload) {
  if (!Array.isArray(payload.warnings) || payload.warnings.length === 0) {
    process.stderr.write('PREFLIGHT_WARNINGS count=0 highest_severity=none\n');
    return;
  }

  const sortedWarnings = sortWarningsForSummary(payload.warnings);
  process.stderr.write(
    `PREFLIGHT_WARNINGS count=${sortedWarnings.length} highest_severity=${sortedWarnings[0].severity}\n`,
  );
  for (const warning of sortedWarnings) {
    process.stderr.write(`- [${warning.severity}] ${warning.code}: ${warning.message}\n`);
  }
}

function printFailureRemediation(stderr, options) {
  if (!options.strictTokenMetadata || !stderr.includes('Token metadata unavailable')) {
    return;
  }

  process.stderr.write(`Error code: ${PREFLIGHT_ERROR_CODES.STRICT_TOKEN_METADATA_FAILED}\n`);
  process.stderr.write(
    'Remediation: verify the ERC20 address out of band, or rerun without --strict-token-metadata only if missing token metadata is acceptable for this operation.\n',
  );
}

function sortWarningsForSummary(warnings) {
  return [...warnings].sort((left, right) => {
    const severityCompare = (
      (PREFLIGHT_WARNING_SEVERITY_PRIORITY[left.severity] ?? Number.MAX_SAFE_INTEGER)
      - (PREFLIGHT_WARNING_SEVERITY_PRIORITY[right.severity] ?? Number.MAX_SAFE_INTEGER)
    );
    if (severityCompare !== 0) {
      return severityCompare;
    }

    return String(left.code).localeCompare(String(right.code));
  });
}
