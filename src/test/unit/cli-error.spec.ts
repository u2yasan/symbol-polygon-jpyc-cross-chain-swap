import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCliError } from '../../cli/error.js';
import { ConfigError, RetryableSwapError, ValidationError } from '../../domain/errors.js';

test('formatCliError preserves validation error code for operator input failures', () => {
  const formatted = formatCliError(new ValidationError('missing secret'));
  assert.deepEqual(formatted, {
    error: true,
    retryable: false,
    code: 'VALIDATION_ERROR',
    name: 'ValidationError',
    message: 'missing secret',
  });
});

test('formatCliError marks retryable swap errors as retryable', () => {
  const formatted = formatCliError(new RetryableSwapError('EVM_BLOCK_UNAVAILABLE', 'Latest EVM block is unavailable'));
  assert.deepEqual(formatted, {
    error: true,
    retryable: true,
    code: 'EVM_BLOCK_UNAVAILABLE',
    name: 'RetryableSwapError',
    message: 'Latest EVM block is unavailable',
  });
});

test('formatCliError includes structured context when present', () => {
  const formatted = formatCliError(new ValidationError('missing secret', {
    phase: 'validate_secret',
    status: 'EVM_HTLC_LOCKED',
    evmChainId: 61,
  }));

  assert.deepEqual(formatted, {
    error: true,
    retryable: false,
    code: 'VALIDATION_ERROR',
    name: 'ValidationError',
    message: 'missing secret',
    context: {
      phase: 'validate_secret',
      status: 'EVM_HTLC_LOCKED',
      evmChainId: 61,
    },
  });
});

test('formatCliError keeps stable key order without context', () => {
  const formatted = formatCliError(new ValidationError('missing secret'));

  assert.deepEqual(Object.keys(formatted), [
    'error',
    'retryable',
    'code',
    'name',
    'message',
  ]);
});

test('formatCliError keeps stable key order with context', () => {
  const formatted = formatCliError(new RetryableSwapError(
    'EVM_BLOCK_UNAVAILABLE',
    'Latest EVM block is unavailable',
    {
      phase: 'check_refund_eligibility',
      status: 'EVM_HTLC_LOCKED',
    },
  ));

  assert.deepEqual(Object.keys(formatted), [
    'error',
    'retryable',
    'code',
    'name',
    'message',
    'context',
  ]);
});

test('formatCliError preserves config error code and context', () => {
  const formatted = formatCliError(new ConfigError('Invalid symbol-lock environment configuration', {
    schema: 'symbol-lock',
    issues: [
      {
        path: 'ALICE_SYMBOL_PRIVATE_KEY',
        message: 'Invalid input',
      },
    ],
  }));

  assert.deepEqual(formatted, {
    error: true,
    retryable: false,
    code: 'CONFIG_ERROR',
    name: 'ConfigError',
    message: 'Invalid symbol-lock environment configuration',
    context: {
      schema: 'symbol-lock',
      issues: [
        {
          path: 'ALICE_SYMBOL_PRIVATE_KEY',
          message: 'Invalid input',
        },
      ],
    },
  });
});

test('formatCliError preserves stalled retry warning context for retryable swap errors', () => {
  const formatted = formatCliError(new RetryableSwapError(
    'EVM_CLAIM_READ_UNAVAILABLE',
    'temporary claim read failure',
    {
      phase: 'broadcast_claim',
      status: 'EVM_CLAIM_BROADCAST',
      evmChainId: 61,
      retrySummary: {
        active: true,
        stalled: true,
        warningCode: 'WATCH_RETRY_STALLED',
        retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
        phase: 'evm_claim_confirmation',
        code: 'EVM_CLAIM_READ_UNAVAILABLE',
        target: '0xabc',
        count: 3,
        firstSeenAt: '2026-03-30T00:00:00.000Z',
        lastSeenAt: '2026-03-30T00:05:00.000Z',
      },
      warnings: ['WATCH_RETRY_STALLED'],
      warningCode: 'WATCH_RETRY_STALLED',
    },
  ));

  assert.deepEqual(formatted, {
    error: true,
    retryable: true,
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    name: 'RetryableSwapError',
    message: 'temporary claim read failure',
    context: {
      phase: 'broadcast_claim',
      status: 'EVM_CLAIM_BROADCAST',
      evmChainId: 61,
      retrySummary: {
        active: true,
        stalled: true,
        warningCode: 'WATCH_RETRY_STALLED',
        retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
        phase: 'evm_claim_confirmation',
        code: 'EVM_CLAIM_READ_UNAVAILABLE',
        target: '0xabc',
        count: 3,
        firstSeenAt: '2026-03-30T00:00:00.000Z',
        lastSeenAt: '2026-03-30T00:05:00.000Z',
      },
      warnings: ['WATCH_RETRY_STALLED'],
      warningCode: 'WATCH_RETRY_STALLED',
    },
  });
});

test('formatCliError keeps stable nested context key order for stalled retry warnings', () => {
  const formatted = formatCliError(new RetryableSwapError(
    'EVM_CLAIM_READ_UNAVAILABLE',
    'temporary claim read failure',
    {
      phase: 'broadcast_claim',
      status: 'EVM_CLAIM_BROADCAST',
      evmChainId: 61,
      retrySummary: {
        active: true,
        stalled: true,
        warningCode: 'WATCH_RETRY_STALLED',
        retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
        phase: 'evm_claim_confirmation',
        code: 'EVM_CLAIM_READ_UNAVAILABLE',
        target: '0xabc',
        count: 3,
        firstSeenAt: '2026-03-30T00:00:00.000Z',
        lastSeenAt: '2026-03-30T00:05:00.000Z',
      },
      warnings: ['WATCH_RETRY_STALLED'],
      warningCode: 'WATCH_RETRY_STALLED',
    },
  ));

  assert.deepEqual(Object.keys(formatted.context as Record<string, unknown>), [
    'phase',
    'status',
    'evmChainId',
    'retrySummary',
    'warnings',
    'warningCode',
  ]);
  assert.deepEqual(
    Object.keys((formatted.context as { retrySummary: Record<string, unknown> }).retrySummary),
    [
      'active',
      'stalled',
      'warningCode',
      'retryKey',
      'phase',
      'code',
      'target',
      'count',
      'firstSeenAt',
      'lastSeenAt',
    ],
  );
});
