import test from 'node:test';
import assert from 'node:assert/strict';
import { HtlcVerificationError, ValidationError } from '../../domain/errors.js';
import {
  describeVerificationSource,
  getHtlcVerificationSource,
  runCreateHtlcBytecodeCheck,
  shouldVerifyHtlcBytecode,
} from '../../cli/commands/create.js';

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
