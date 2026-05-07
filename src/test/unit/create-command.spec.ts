import test from 'node:test';
import assert from 'node:assert/strict';
import type { CreateSwapEnv } from '../../config/env.js';
import { HtlcVerificationError, ValidationError } from '../../domain/errors.js';
import {
  describeVerificationSource,
  getHtlcVerificationSource,
  runCreateCommand,
  runCreateHtlcBytecodeCheck,
  shouldVerifyHtlcBytecode,
} from '../../cli/commands/create.js';

const env: CreateSwapEnv = {
  SYMBOL_NODE_URL: 'http://localhost:3000',
  SYMBOL_GENERATION_HASH: 'A'.repeat(64),
  SYMBOL_EPOCH_ADJUSTMENT: 1,
  SYMBOL_NETWORK_TYPE: 152,
  BOB_SYMBOL_ADDRESS: 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY',
  EVM_RPC_URL: 'http://localhost:8545',
  EVM_CHAIN_ID: 61,
  EVM_HTLC_CONTRACT_ADDRESS: '0x1111111111111111111111111111111111111111',
  EVM_ERC20_TOKEN_ADDRESS: '0x2222222222222222222222222222222222222222',
  ALICE_EVM_ADDRESS: '0x3333333333333333333333333333333333333333',
  BOB_EVM_ADDRESS: '0x4444444444444444444444444444444444444444',
  EVM_MIN_CONFIRMATIONS: 7,
  SYMBOL_MIN_CONFIRMATIONS: 40,
  SYMBOL_MAX_ROLLBACK_BLOCKS: 40,
  CREATE_REQUIRE_HTLC_VERIFICATION: false,
  SWAP_DATA_DIR: './tmp-test-data',
};

test('shouldVerifyHtlcBytecode respects explicit flags', () => {
  assert.equal(shouldVerifyHtlcBytecode({ 'verify-htlc-bytecode': 'true' }, false), true);
  assert.equal(shouldVerifyHtlcBytecode({ 'require-htlc-verification': 'true' }, false), true);
  assert.equal(shouldVerifyHtlcBytecode({}, false), false);
});

test('shouldVerifyHtlcBytecode respects default requirement from env', () => {
  assert.equal(shouldVerifyHtlcBytecode({}, true), true);
});

test('getHtlcVerificationSource distinguishes env and cli triggers', () => {
  assert.equal(getHtlcVerificationSource({}, false), 'none');
  assert.equal(getHtlcVerificationSource({ 'verify-htlc-bytecode': 'true' }, false), 'cli');
  assert.equal(getHtlcVerificationSource({}, true), 'env');
  assert.equal(getHtlcVerificationSource({ 'require-htlc-verification': 'true' }, true), 'env+cli');
});

test('describeVerificationSource returns operator-facing descriptions', () => {
  assert.equal(describeVerificationSource('env'), 'required by environment policy');
  assert.equal(describeVerificationSource('cli'), 'requested by CLI flag');
  assert.equal(describeVerificationSource('env+cli'), 'required by environment policy and requested by CLI flag');
});

test('runCreateHtlcBytecodeCheck annotates validation failures with verification source', async () => {
  await assert.rejects(
    () =>
      runCreateHtlcBytecodeCheck(
        {
          EVM_RPC_URL: 'http://localhost:8545',
          EVM_CHAIN_ID: 61,
          EVM_HTLC_CONTRACT_ADDRESS: '0x1111111111111111111111111111111111111111',
        },
        'env',
        {
          async assertExpectedContractBytecode() {
            throw new ValidationError('Configured HTLC bytecode mismatch');
          },
        } as never,
      ),
    (error: unknown) =>
      error instanceof HtlcVerificationError
      && error.code === 'CREATE_HTLC_VERIFICATION_FAILED'
      && error.message.includes('Create blocked by HTLC verification (required by environment policy)'),
  );
});

test('runCreateCommand saves local secret material before the shared swap record', async () => {
  const calls: string[] = [];
  let output = '';
  const originalWrite = process.stdout.write;

  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await runCreateCommand(
      ['--symbol-amount', '1000000', '--erc20-amount', '500000000000000000'],
      {
        loadEnv: () => env,
        createStore: () => ({
          async save(record: { proofHex?: string }) {
            calls.push('store.save');
            assert.equal(record.proofHex, undefined);
          },
          getPath() {
            return '/tmp/swaps/swap-1.json';
          },
        }) as never,
        createProofStore: () => ({
          async saveProof() {
            calls.push('secret.save');
          },
        }) as never,
        createClock: () => ({ now: () => new Date('2026-03-29T00:00:00.000Z') }),
        createEvmClient: () => {
          throw new Error('createEvmClient should not be called without HTLC verification');
        },
      },
    );
  } finally {
    process.stdout.write = originalWrite;
  }

  assert.deepEqual(calls, ['secret.save', 'store.save']);
  assert.match(output, /"ok": true/);
  assert.match(output, /"command": "create"/);
});

test('runCreateCommand does not persist the shared swap record when local secret persistence fails', async () => {
  let output = '';
  let storeSaveCalls = 0;
  const originalWrite = process.stdout.write;

  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await assert.rejects(
      () =>
        runCreateCommand(
          ['--symbol-amount', '1000000', '--erc20-amount', '500000000000000000'],
          {
            loadEnv: () => env,
            createStore: () => ({
              async save() {
                storeSaveCalls += 1;
              },
              getPath() {
                return '/tmp/swaps/swap-1.json';
              },
            }) as never,
            createProofStore: () => ({
              async saveProof() {
                throw new Error('secret sidecar write failed');
              },
            }) as never,
            createClock: () => ({ now: () => new Date('2026-03-29T00:00:00.000Z') }),
            createEvmClient: () => {
              throw new Error('createEvmClient should not be called without HTLC verification');
            },
          },
        ),
      /secret sidecar write failed/,
    );
  } finally {
    process.stdout.write = originalWrite;
  }

  assert.equal(storeSaveCalls, 0);
  assert.equal(output, '');
});

test('runCreateCommand rejects unsafe timeout pairs before writing any secret or swap record', async () => {
  let output = '';
  let storeSaveCalls = 0;
  let secretSaveCalls = 0;
  const originalWrite = process.stdout.write;

  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    await assert.rejects(
      () =>
        runCreateCommand(
          [
            '--symbol-amount', '1000000',
            '--erc20-amount', '500000000000000000',
            '--symbol-duration-blocks', '100',
            '--evm-refund-seconds', '3000',
          ],
          {
            loadEnv: () => env,
            createStore: () => ({
              async save() {
                storeSaveCalls += 1;
              },
              getPath() {
                return '/tmp/swaps/swap-1.json';
              },
            }) as never,
            createProofStore: () => ({
              async saveProof() {
                secretSaveCalls += 1;
              },
            }) as never,
            createClock: () => ({ now: () => new Date('2026-03-29T00:00:00.000Z') }),
            createEvmClient: () => {
              throw new Error('createEvmClient should not be called without HTLC verification');
            },
          },
        ),
      (error: unknown) =>
        error instanceof ValidationError
        && error.message.includes('Unsafe swap timeout configuration'),
    );
  } finally {
    process.stdout.write = originalWrite;
  }

  assert.equal(secretSaveCalls, 0);
  assert.equal(storeSaveCalls, 0);
  assert.equal(output, '');
});
