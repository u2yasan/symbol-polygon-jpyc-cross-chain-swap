import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ValidationError } from '../../domain/errors.js';
import { FileLocalProofStore } from '../../infra/fs-local-proof-store.js';

test('FileLocalProofStore saves and loads proof material with user-only permissions', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'local-secret-store-'));
  const store = new FileLocalProofStore(dataDir);

  await store.saveProof('swap-1', '11'.repeat(32));

  assert.equal(await store.loadProof('swap-1'), '11'.repeat(32));
  assert.equal(statSync(store.getPath('swap-1')).mode & 0o077, 0);
});

test('FileLocalProofStore rejects missing proof material', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'local-secret-store-missing-'));
  const store = new FileLocalProofStore(dataDir);

  await assert.rejects(
    () => store.loadProof('swap-404'),
    (error: unknown) => error instanceof ValidationError && error.message.includes('Local claim proof material is missing'),
  );
});
