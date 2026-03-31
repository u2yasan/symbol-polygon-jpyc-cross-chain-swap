import test from 'node:test';
import assert from 'node:assert/strict';
import { RetryableSwapError } from '../../domain/errors.js';
import { isSymbolTransactionConfirmed } from '../../symbol/symbol-watcher.js';

test('isSymbolTransactionConfirmed rejects inconsistent confirmed height as retryable', async () => {
  await assert.rejects(
    isSymbolTransactionConfirmed(
      {
        async getConfirmedTransaction() {
          return { confirmed: true, height: 200 };
        },
        async getChainHeight() {
          return 199;
        },
      },
      'a'.repeat(64),
      2,
    ),
    (error: unknown) => {
      assert.ok(error instanceof RetryableSwapError);
      assert.equal(error.code, 'SYMBOL_CONFIRMATION_HEIGHT_INCONSISTENT');
      assert.match(error.message, /current height 199 below confirmed height 200/);
      return true;
    },
  );
});
