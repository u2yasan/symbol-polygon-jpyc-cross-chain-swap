import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRetrySummary, getRetryWarnings } from '../../app/retry-summary.js';

test('buildRetrySummary returns inactive summary without retry state', () => {
  const summary = buildRetrySummary();
  assert.deepEqual(summary, {
    active: false,
    stalled: false,
    warningCode: undefined,
  });
  assert.deepEqual(getRetryWarnings(summary), []);
});

test('buildRetrySummary emits stalled warning when retry count reaches threshold', () => {
  const summary = buildRetrySummary({
    retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:none',
    phase: 'evm_claim_confirmation',
    status: 'EVM_CLAIM_BROADCAST',
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    error: 'temporary claim read failure',
    count: 3,
    firstSeenAt: '2026-03-30T00:00:00.000Z',
    lastSeenAt: '2026-03-30T00:10:00.000Z',
  });

  assert.deepEqual(summary, {
    active: true,
    stalled: true,
    warningCode: 'WATCH_RETRY_STALLED',
    retryKey: 'swap-1:evm_claim_confirmation:EVM_CLAIM_READ_UNAVAILABLE:none',
    phase: 'evm_claim_confirmation',
    code: 'EVM_CLAIM_READ_UNAVAILABLE',
    target: undefined,
    count: 3,
    firstSeenAt: '2026-03-30T00:00:00.000Z',
    lastSeenAt: '2026-03-30T00:10:00.000Z',
  });
  assert.deepEqual(getRetryWarnings(summary), ['WATCH_RETRY_STALLED']);
});
