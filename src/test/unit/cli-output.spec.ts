import test from 'node:test';
import assert from 'node:assert/strict';
import { writeCommandResult } from '../../cli/output.js';

test('writeCommandResult keeps stable envelope key order', () => {
  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    writeCommandResult('status', { swapId: 'swap-1', status: 'INIT' });
  } finally {
    process.stdout.write = originalWrite;
  }

  const parsed = JSON.parse(output);
  assert.deepEqual(Object.keys(parsed), ['ok', 'command', 'data']);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, 'status');
  assert.deepEqual(parsed.data, { swapId: 'swap-1', status: 'INIT' });
});

test('writeCommandResult preserves nested retry warning key order in success payloads', () => {
  let output = '';
  const originalWrite = process.stdout.write;
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;

  try {
    writeCommandResult('watch', {
      swapId: 'swap-1',
      status: 'EVM_CLAIM_BROADCAST',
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
    });
  } finally {
    process.stdout.write = originalWrite;
  }

  const parsed = JSON.parse(output);
  assert.deepEqual(Object.keys(parsed), ['ok', 'command', 'data']);
  assert.deepEqual(Object.keys(parsed.data), [
    'swapId',
    'status',
    'retrySummary',
    'warnings',
  ]);
  assert.deepEqual(Object.keys(parsed.data.retrySummary), [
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
  ]);
});
