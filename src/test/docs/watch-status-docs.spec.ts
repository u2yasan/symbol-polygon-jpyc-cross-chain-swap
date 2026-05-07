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

function assertMatches(text: string, pattern: RegExp, message: string): void {
  assert.match(text, pattern, message);
}

function missingDocMessage(target: 'README' | 'runbook', subject: string): string {
  return `Missing ${target} ${subject}`;
}

test('README documents watch derived operator fields', () => {
  const readme = readReadme();

  assertMatches(
    readme,
    /`watch` output now includes:[\s\S]*`advanced`[\s\S]*`previousStatus`[\s\S]*`nextStatus`[\s\S]*`retrySummary`[\s\S]*`warnings`[\s\S]*`phase`, `nextAction`, `outcome`[\s\S]*`watchRecommended`, `manualActionRequired`, `terminal`[\s\S]*`retryable`/,
    missingDocMessage('README', 'watch derived operator field list'),
  );
  assertMatches(
    readme,
    /`status` returns the same derived operator fields without executing watcher reads, so it can be used as a dry operator summary for the persisted swap record\./,
    missingDocMessage('README', 'status summary for derived operator fields'),
  );
});

test('runbook documents watch and status operator field contract', () => {
  const runbook = readRunbook();

  assertMatches(
    runbook,
    /`watch` now returns:[\s\S]*`advanced`[\s\S]*`previousStatus`[\s\S]*`nextStatus`[\s\S]*`retrySummary`[\s\S]*`warnings`[\s\S]*`phase`[\s\S]*`nextAction`[\s\S]*`outcome`[\s\S]*`watchRecommended`[\s\S]*`manualActionRequired`[\s\S]*`terminal`[\s\S]*optional `retryable`/,
    missingDocMessage('runbook', 'watch operator field list'),
  );
  assertMatches(
    runbook,
    /`status --swap-id <swapId>` returns the same derived operator fields without hitting live watcher reads\./,
    missingDocMessage('runbook', 'status derived field contract'),
  );
});

test('runbook documents operator interpretation for derived watch and status fields', () => {
  const runbook = readRunbook();
  const readme = readReadme();

  assertMatches(
    runbook,
    /- `watchRecommended=true`\s+Polling is still the primary next step\./,
    missingDocMessage('runbook', 'watchRecommended interpretation'),
  );
  assertMatches(
    runbook,
    /- `retrySummary\.active=true`\s+The persisted swap record already contains retry history for the current stuck path\./,
    missingDocMessage('runbook', 'retrySummary active interpretation'),
  );
  assertMatches(
    runbook,
    /- `retrySummary\.stalled=true`\s+The same retry path has repeated enough times that the operator should stop treating it as normal polling noise and investigate the dependency behind that path\./,
    missingDocMessage('runbook', 'retrySummary stalled interpretation'),
  );
  assertMatches(
    readme,
    /- `retrySummary\.warningCode=WATCH_RETRY_STALLED`: machine-readable signal for alerting on a stuck retry path/,
    missingDocMessage('README', 'retrySummary warningCode interpretation'),
  );
  assertMatches(
    readme,
    /- `warnings=\["WATCH_RETRY_STALLED"\]`: top-level mirror of that warning for consumers that do not want to parse nested objects/,
    missingDocMessage('README', 'warnings array interpretation'),
  );
  assertMatches(
    readme,
    /The same `WATCH_RETRY_STALLED` warning can appear in both `watch` and `status`, because it is derived from persisted retry state rather than live command-only output\./,
    missingDocMessage('README', 'watch/status shared stalled warning explanation'),
  );
  assertMatches(
    readme,
    /- `watchers_retryable_error`: emitted on every retryable watcher read failure and includes `phase`, `target`, `retryKey`, `retrySummary`, and `warnings`/,
    missingDocMessage('README', 'watchers_retryable_error log contract'),
  );
  assertMatches(
    readme,
    /- `watchers_retry_stalled`: emitted once when the persisted retry count first reaches the stalled threshold for that retry path/,
    missingDocMessage('README', 'watchers_retry_stalled log contract'),
  );
  assertMatches(
    readme,
    /CLI stderr JSON for command failures is also structured\. Swap-related failures include:/,
    missingDocMessage('README', 'CLI stderr failure envelope heading'),
  );
  assertMatches(
    readme,
    /- `context\.phase`: the command phase that failed/,
    missingDocMessage('README', 'CLI stderr context.phase interpretation'),
  );
  assertMatches(
    readme,
    /- `context\.status`: the persisted swap status at failure time/,
    missingDocMessage('README', 'CLI stderr context.status interpretation'),
  );
  assertMatches(
    readme,
    /- chain or node context such as `context\.evmChainId`, `context\.evmHtlcContractAddress`, or `context\.symbolNodeUrl`/,
    missingDocMessage('README', 'CLI stderr chain/node context interpretation'),
  );
  assertMatches(
    readme,
    /- `context\.retrySummary`, `context\.warnings`, and `context\.warningCode` when the persisted swap record already carried retry history for a stuck watcher path/,
    missingDocMessage('README', 'CLI stderr retry warning context interpretation'),
  );
  assertMatches(
    runbook,
    /- `retrySummary\.warningCode=WATCH_RETRY_STALLED`\s+This is the machine-readable alert signal for a stalled retry path\./,
    missingDocMessage('runbook', 'retrySummary warningCode interpretation'),
  );
  assertMatches(
    runbook,
    /- `warnings=\["WATCH_RETRY_STALLED"\]`\s+This is the top-level mirror of the same warning code\./,
    missingDocMessage('runbook', 'warnings array interpretation'),
  );
  assertMatches(
    runbook,
    /- `status` and `watch` can both emit `WATCH_RETRY_STALLED`\s+The warning comes from persisted retry history, so a later `status` read should show the same stalled condition even if `watch` is not being executed at that moment\./,
    missingDocMessage('runbook', 'watch/status shared stalled warning explanation'),
  );
  assertMatches(
    runbook,
    /- `watchers_retryable_error`\s+This log event is emitted on every retryable watcher read failure\. It carries the same `phase`, `target`, `retryKey`, `retrySummary`, `warnings`, and `warningCode` context so log-based monitoring can see the same stuck-path state as the CLI output\./,
    missingDocMessage('runbook', 'watchers_retryable_error log interpretation'),
  );
  assertMatches(
    runbook,
    /- `watchers_retry_stalled`\s+This log event is emitted once when a retry path first reaches the stalled threshold\. Alert on this event instead of trying to reconstruct threshold crossings from repeated `watchers_retryable_error` lines\./,
    missingDocMessage('runbook', 'watchers_retry_stalled log interpretation'),
  );
  assertMatches(
    runbook,
    /- command failure stderr `context\.phase`\s+This tells you which manual command phase failed\. Use it before reading free-form `message`\./,
    missingDocMessage('runbook', 'CLI stderr context.phase interpretation'),
  );
  assertMatches(
    runbook,
    /- command failure stderr `context\.status`\s+This tells you which persisted swap status the command failed from\. Use it to separate bad operator timing from bad infrastructure\./,
    missingDocMessage('runbook', 'CLI stderr context.status interpretation'),
  );
  assertMatches(
    runbook,
    /- command failure stderr chain or node context\s+EVM commands include `context\.evmChainId` and `context\.evmHtlcContractAddress`\. Symbol commands include `context\.symbolNodeUrl`\./,
    missingDocMessage('runbook', 'CLI stderr chain/node context interpretation'),
  );
  assertMatches(
    runbook,
    /- command failure stderr `context\.retrySummary`, `context\.warnings`, and `context\.warningCode`\s+If the swap already carried persisted retry history for a stuck watcher path, the same stalled warning contract is mirrored into stderr context\. Treat `context\.warningCode=WATCH_RETRY_STALLED` the same way you would treat the top-level `watch` or `status` warning\./,
    missingDocMessage('runbook', 'CLI stderr retry warning context interpretation'),
  );
  assertMatches(
    runbook,
    /- `manualActionRequired=true`\s+The operator should stop polling and perform the indicated manual command in `nextAction`\./,
    missingDocMessage('runbook', 'manualActionRequired interpretation'),
  );
  assertMatches(
    runbook,
    /- `outcome=completed\|refunded\|expired\|failed`\s+Treat the swap as terminal\. Only `failed` should lead to retry planning or investigation\./,
    missingDocMessage('runbook', 'outcome interpretation'),
  );
});
