import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransition } from '../../domain/state-machine.js';

test('state machine accepts EVM happy path transitions', () => {
  assert.equal(canTransition('SYMBOL_LOCK_CONFIRMED', 'EVM_HTLC_PREPARED'), true);
  assert.equal(canTransition('EVM_HTLC_CONFIRMED', 'EVM_CLAIM_BROADCAST'), true);
  assert.equal(canTransition('EVM_CLAIM_CONFIRMED', 'SYMBOL_PROOF_ANNOUNCED'), true);
});

test('state machine rejects backward transitions', () => {
  assert.equal(canTransition('EVM_HTLC_LOCKED', 'SYMBOL_LOCK_CONFIRMED'), false);
});
