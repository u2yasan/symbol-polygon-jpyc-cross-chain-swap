import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { RetryableSwapError } from '../../domain/errors.js';
import { SymbolHttpWatcherClient } from '../../symbol/symbol-watcher.js';

test('getConfirmedTransaction returns unconfirmed on 404', async () => {
  const client = new SymbolHttpWatcherClient(
    'http://localhost:3000',
    {
      async get() {
        throw axios.AxiosError.from(new Error('Not Found'), undefined, undefined, undefined, {
          status: 404,
          statusText: 'Not Found',
          headers: {},
          config: { headers: {} } as never,
          data: {},
        });
      },
    } as never,
  );

  const result = await client.getConfirmedTransaction('a'.repeat(64));
  assert.deepEqual(result, { confirmed: false });
});

test('getConfirmedTransaction wraps non-404 errors as retryable', async () => {
  const client = new SymbolHttpWatcherClient(
    'http://localhost:3000',
    {
      async get() {
        throw axios.AxiosError.from(new Error('upstream timeout'));
      },
    } as never,
  );

  await assert.rejects(
    client.getConfirmedTransaction('a'.repeat(64)),
    (error: unknown) => {
      assert.ok(error instanceof RetryableSwapError);
      assert.equal(error.code, 'SYMBOL_CONFIRMED_TX_UNAVAILABLE');
      assert.match(error.message, /Unable to fetch Symbol confirmed transaction: upstream timeout/);
      return true;
    },
  );
});

test('getChainHeight wraps malformed responses as retryable', async () => {
  const client = new SymbolHttpWatcherClient(
    'http://localhost:3000',
    {
      async get() {
        return { data: {} };
      },
    } as never,
  );

  await assert.rejects(
    client.getChainHeight(),
    (error: unknown) => {
      assert.ok(error instanceof RetryableSwapError);
      assert.equal(error.code, 'SYMBOL_CHAIN_INFO_UNAVAILABLE');
      assert.match(error.message, /Unable to fetch Symbol chain info: Symbol chain info response is missing height/);
      return true;
    },
  );
});

test('getConfirmedTransaction wraps invalid confirmed height as retryable', async () => {
  const client = new SymbolHttpWatcherClient(
    'http://localhost:3000',
    {
      async get() {
        return {
          data: {
            meta: {
              height: 'abc',
            },
          },
        };
      },
    } as never,
  );

  await assert.rejects(
    client.getConfirmedTransaction('a'.repeat(64)),
    (error: unknown) => {
      assert.ok(error instanceof RetryableSwapError);
      assert.equal(error.code, 'SYMBOL_CONFIRMED_TX_UNAVAILABLE');
      assert.match(error.message, /Unable to fetch Symbol confirmed transaction/);
      return true;
    },
  );
});
