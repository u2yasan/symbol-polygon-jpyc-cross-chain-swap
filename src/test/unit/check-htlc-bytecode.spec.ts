import test from 'node:test';
import assert from 'node:assert/strict';
import { HtlcVerificationError, ValidationError } from '../../domain/errors.js';
import { checkHtlcBytecode } from '../../app/check-htlc-bytecode.js';
import type { HtlcBytecodeCheckEnv } from '../../config/env.js';
import { EXPECTED_ETC_ERC20_HTLC_RUNTIME_BYTECODE_HASH } from '../../evm/htlc-bytecode.js';

const env: HtlcBytecodeCheckEnv = {
  EVM_RPC_URL: 'http://localhost:8545',
  EVM_CHAIN_ID: 61,
  EVM_HTLC_CONTRACT_ADDRESS: '0x1111111111111111111111111111111111111111',
};

test('checkHtlcBytecode returns verification result', async () => {
  const result = await checkHtlcBytecode(env, {
    async assertExpectedContractBytecode() {
      return {
        contractAddress: env.EVM_HTLC_CONTRACT_ADDRESS,
        actualBytecodeHash: '0xabc',
        expectedBytecodeHash: '0xabc',
        matches: true,
      };
    },
  } as never);

  assert.equal(result.chainId, 61);
  assert.equal(result.contractAddress, env.EVM_HTLC_CONTRACT_ADDRESS);
  assert.equal(result.expectedBytecodeHash, EXPECTED_ETC_ERC20_HTLC_RUNTIME_BYTECODE_HASH);
  assert.equal(result.actualBytecodeHash, '0xabc');
  assert.deepEqual(result.warnings, []);
  assert.ok(Array.isArray(result.warnings));
  assert.equal(result.status.matches, true);
});

test('checkHtlcBytecode propagates verification failures', async () => {
  await assert.rejects(
    () =>
      checkHtlcBytecode(env, {
        async assertExpectedContractBytecode() {
          throw new ValidationError('Configured HTLC bytecode mismatch');
        },
      } as never),
    (error: unknown) =>
      error instanceof HtlcVerificationError
      && error.code === 'CREATE_HTLC_VERIFICATION_FAILED'
      && error.message.includes('HTLC verification failed: Configured HTLC bytecode mismatch'),
  );
});
