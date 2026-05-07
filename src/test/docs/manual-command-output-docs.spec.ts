import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const runbookPath = resolve(process.cwd(), 'docs/polygon-runbook.md');
const readmePath = resolve(process.cwd(), 'README.md');

function readRunbook(): string {
  return readFileSync(runbookPath, 'utf8');
}

function readReadme(): string {
  return readFileSync(readmePath, 'utf8');
}

function missingDocMessage(target: 'README' | 'runbook', subject: string): string {
  return `Missing ${target} ${subject}`;
}

test('README documents manual command success retry contract', () => {
  const readme = readReadme();

  assert.match(
    readme,
    /Manual command success JSON now mirrors the same persisted retry contract:/,
    missingDocMessage('README', 'manual success retry contract heading'),
  );
  assert.match(
    readme,
    /- `symbol-lock`, `symbol-proof`, `evm-lock`, `evm-claim`, and `evm-refund` all include `retrySummary` and `warnings`/,
    missingDocMessage('README', 'manual success retrySummary and warnings contract'),
  );
  assert.match(
    readme,
    /- if the swap already carries a stuck retry path, those success payloads can also surface `WATCH_RETRY_STALLED`/,
    missingDocMessage('README', 'manual success stalled warning contract'),
  );
  assert.match(
    readme,
    /- manual command success output wording or runbook guidance changes: `npm run test:docs:manual-command-output`/,
    missingDocMessage('README', 'manual command rerun guidance'),
  );
});

test('runbook documents manual command success retry contract', () => {
  const runbook = readRunbook();

  assert.match(
    runbook,
    /- manual command success `retrySummary` and `warnings`\s+`symbol-lock`, `symbol-proof`, `evm-lock`, `evm-claim`, and `evm-refund` also mirror the same persisted retry warning contract in their success JSON\. Do not assume a successful manual command means the old stuck watcher condition disappeared\./,
    missingDocMessage('runbook', 'manual success retry warning interpretation'),
  );
});
