import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const home = resolve(root, '.home');
const xdgCache = resolve(root, '.cache');
const hardhatCache = resolve(root, 'cache/hardhat-preflight-test');

mkdirSync(home, { recursive: true });
mkdirSync(xdgCache, { recursive: true });
mkdirSync(hardhatCache, { recursive: true });

function parseJsonPayload(stdout) {
  const trimmed = stdout.trim();
  const objectStart = trimmed.lastIndexOf('\n{');
  const jsonText = objectStart >= 0 ? trimmed.slice(objectStart + 1) : trimmed;
  return JSON.parse(jsonText);
}

const result = spawnSync(
  'node',
  ['scripts/run-preflight-polygon.mjs', '--network', 'hardhatMainnet', '--deploy-mock-token', '--amount', '500000000000000000'],
  {
    cwd: root,
    env: {
      ...process.env,
      HOME: home,
      XDG_CACHE_HOME: xdgCache,
      HARDHAT_CACHE_PATH: hardhatCache,
    },
    encoding: 'utf8',
  },
);

if (result.error) {
  throw result.error;
}

if (result.status !== 0) {
  process.stderr.write(result.stderr ?? '');
  process.stdout.write(result.stdout ?? '');
  process.exit(result.status ?? 1);
}

const payload = parseJsonPayload(result.stdout);
assert.equal(payload.ok, true);
assert.equal(payload.network, 'hardhatMainnet');
assert.equal(payload.bytecodeMatches, true);
assert.equal(payload.ownerBalanceShareWarning, true);
assert.equal(payload.tokenName, 'Mock ERC20');
assert.equal(payload.tokenSymbol, 'MCK');
assert.equal(payload.tokenDecimals, 18);
assert.equal(payload.tokenTotalSupply, '500000000000000000');
assert.equal(payload.ownerBalanceShareBps, '10000');
assert.ok(Array.isArray(payload.env));
assert.match(result.stderr, /PREFLIGHT_WARNINGS count=1 highest_severity=warning/);
assert.match(result.stderr, /\[warning\] OWNER_BALANCE_SHARE_HIGH:/);

const noWarningResult = spawnSync(
  'node',
  [
    'scripts/run-preflight-polygon.mjs',
    '--network',
    'hardhatMainnet',
    '--deploy-mock-token',
    '--amount',
    '500000000000000000',
    '--owner-balance-share-warn-threshold-bps',
    '10001',
  ],
  {
    cwd: root,
    env: {
      ...process.env,
      HOME: home,
      XDG_CACHE_HOME: xdgCache,
      HARDHAT_CACHE_PATH: hardhatCache,
    },
    encoding: 'utf8',
  },
);

if (noWarningResult.error) {
  throw noWarningResult.error;
}

if (noWarningResult.status !== 0) {
  process.stderr.write(noWarningResult.stderr ?? '');
  process.stdout.write(noWarningResult.stdout ?? '');
  process.exit(noWarningResult.status ?? 1);
}

const noWarningPayload = parseJsonPayload(noWarningResult.stdout);
assert.equal(noWarningPayload.ok, true);
assert.deepEqual(noWarningPayload.warnings, []);
assert.match(noWarningResult.stderr, /PREFLIGHT_WARNINGS count=0 highest_severity=none/);

const missingMetadataResult = spawnSync(
  'node',
  ['scripts/run-preflight-polygon.mjs', '--network', 'hardhatMainnet', '--deploy-no-metadata-mock-token', '--amount', '500000000000000000'],
  {
    cwd: root,
    env: {
      ...process.env,
      HOME: home,
      XDG_CACHE_HOME: xdgCache,
      HARDHAT_CACHE_PATH: hardhatCache,
    },
    encoding: 'utf8',
  },
);

if (missingMetadataResult.error) {
  throw missingMetadataResult.error;
}

if (missingMetadataResult.status !== 0) {
  process.stderr.write(missingMetadataResult.stderr ?? '');
  process.stdout.write(missingMetadataResult.stdout ?? '');
  process.exit(missingMetadataResult.status ?? 1);
}

const missingMetadataPayload = parseJsonPayload(missingMetadataResult.stdout);
assert.equal(missingMetadataPayload.ok, true);
assert.equal(missingMetadataPayload.tokenName, null);
assert.equal(missingMetadataPayload.tokenSymbol, null);
assert.equal(missingMetadataPayload.tokenDecimals, null);
assert.deepEqual(
  missingMetadataPayload.warnings.map((warning) => warning.severity),
  ['warning', 'warning'],
);
assert.deepEqual(
  missingMetadataPayload.warnings.map((warning) => warning.code),
  ['TOKEN_METADATA_UNAVAILABLE', 'OWNER_BALANCE_SHARE_HIGH'],
);
assert.match(missingMetadataResult.stderr, /PREFLIGHT_WARNINGS count=2 highest_severity=warning/);
assert.ok(
  missingMetadataResult.stderr.indexOf('[warning] OWNER_BALANCE_SHARE_HIGH:')
  < missingMetadataResult.stderr.indexOf('[warning] TOKEN_METADATA_UNAVAILABLE:'),
);

const strictMissingMetadataResult = spawnSync(
  'node',
  [
    'scripts/run-preflight-polygon.mjs',
    '--network',
    'hardhatMainnet',
    '--deploy-no-metadata-mock-token',
    '--amount',
    '500000000000000000',
    '--strict-token-metadata',
  ],
  {
    cwd: root,
    env: {
      ...process.env,
      HOME: home,
      XDG_CACHE_HOME: xdgCache,
      HARDHAT_CACHE_PATH: hardhatCache,
    },
    encoding: 'utf8',
  },
);

assert.notEqual(strictMissingMetadataResult.status, 0);
assert.match(strictMissingMetadataResult.stderr, /Token metadata unavailable/);
assert.match(
  strictMissingMetadataResult.stderr,
  /Error code: PREFLIGHT_STRICT_TOKEN_METADATA_FAILED/,
);
assert.match(
  strictMissingMetadataResult.stderr,
  /Remediation: verify the ERC20 address out of band, or rerun without --strict-token-metadata only if missing token metadata is acceptable for this operation\./,
);

process.stdout.write(`${JSON.stringify({ ok: true, test: 'preflight:local', network: payload.network }, null, 2)}\n`);
