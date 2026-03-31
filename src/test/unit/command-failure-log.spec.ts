import test from 'node:test';
import assert from 'node:assert/strict';
import { attachCommandFailureContext, buildCommandFailureLogContext } from '../../app/command-failure-log.js';
import { RetryableSwapError, ValidationError } from '../../domain/errors.js';

test('buildCommandFailureLogContext includes machine-readable swap error fields', () => {
  const context = buildCommandFailureLogContext(
    'evm_claim_failed',
    'check_prerequisites',
    'EVM_HTLC_CONFIRMED',
    new ValidationError('missing secret'),
    { evmChainId: 61 },
  );

  assert.deepEqual(context, {
    event: 'evm_claim_failed',
    phase: 'check_prerequisites',
    status: 'EVM_HTLC_CONFIRMED',
    retryable: false,
    code: 'VALIDATION_ERROR',
    error: 'missing secret',
    evmChainId: 61,
    retrySummary: {
      active: false,
      stalled: false,
      warningCode: undefined,
    },
    warnings: [],
    warningCode: undefined,
  });
});

test('buildCommandFailureLogContext marks retryable swap errors as retryable', () => {
  const context = buildCommandFailureLogContext(
    'evm_refund_failed',
    'check_refund_eligibility',
    'EVM_HTLC_LOCKED',
    new RetryableSwapError('EVM_REFUND_NOT_YET_ELIGIBLE', 'refund not yet eligible'),
  );

  assert.deepEqual(context, {
    event: 'evm_refund_failed',
    phase: 'check_refund_eligibility',
    status: 'EVM_HTLC_LOCKED',
    retryable: true,
    code: 'EVM_REFUND_NOT_YET_ELIGIBLE',
    error: 'refund not yet eligible',
    retrySummary: {
      active: false,
      stalled: false,
      warningCode: undefined,
    },
    warnings: [],
    warningCode: undefined,
  });
});

test('buildCommandFailureLogContext mirrors stalled retry warnings from persisted retry state', () => {
  const context = buildCommandFailureLogContext(
    'evm_claim_failed',
    'broadcast_claim',
    'EVM_HTLC_CONFIRMED',
    new RetryableSwapError('EVM_CLAIM_READ_UNAVAILABLE', 'temporary claim read failure'),
    {
      evmChainId: 61,
      retryState: {
        retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
        phase: 'evm_claim_confirmation',
        status: 'EVM_CLAIM_BROADCAST',
        target: '0xabc',
        code: 'EVM_CLAIM_READ_UNAVAILABLE',
        error: 'temporary claim read failure',
        count: 3,
        firstSeenAt: '2026-03-30T00:00:00.000Z',
        lastSeenAt: '2026-03-30T00:05:00.000Z',
      },
    },
  );

  assert.deepEqual(context, {
    event: 'evm_claim_failed',
    phase: 'broadcast_claim',
    status: 'EVM_HTLC_CONFIRMED',
    retryable: true,
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    error: 'temporary claim read failure',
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
  });
});

test('attachCommandFailureContext annotates validation errors for CLI stderr output', () => {
  const error = attachCommandFailureContext(
    new ValidationError('missing secret'),
    'validate_secret',
    'EVM_HTLC_LOCKED',
    { evmChainId: 61 },
  );

  assert.ok(error instanceof ValidationError);
  assert.deepEqual(error.context, {
    phase: 'validate_secret',
    status: 'EVM_HTLC_LOCKED',
    evmChainId: 61,
    retrySummary: {
      active: false,
      stalled: false,
      warningCode: undefined,
    },
    warnings: [],
    warningCode: undefined,
  });
});

test('attachCommandFailureContext carries stalled retry warnings into CLI stderr context', () => {
  const error = attachCommandFailureContext(
    new RetryableSwapError('EVM_CLAIM_READ_UNAVAILABLE', 'temporary claim read failure'),
    'broadcast_claim',
    'EVM_CLAIM_BROADCAST',
    {
      evmChainId: 61,
      retryState: {
        retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:0xabc',
        phase: 'evm_claim_confirmation',
        status: 'EVM_CLAIM_BROADCAST',
        target: '0xabc',
        code: 'EVM_CLAIM_READ_UNAVAILABLE',
        error: 'temporary claim read failure',
        count: 3,
        firstSeenAt: '2026-03-30T00:00:00.000Z',
        lastSeenAt: '2026-03-30T00:05:00.000Z',
      },
    },
  );

  assert.ok(error instanceof RetryableSwapError);
  assert.deepEqual(error.context, {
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
  });
});
