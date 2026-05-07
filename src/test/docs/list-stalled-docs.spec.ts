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

test('README documents list-stalled persisted scan contract', () => {
  const readme = readReadme();

  assert.match(
    readme,
    /`list-stalled` scans persisted swaps and returns only records whose retry history has already reached `WATCH_RETRY_STALLED`, ordered by retry count and recency\./,
    missingDocMessage('README', 'list-stalled scan contract'),
  );
  assert.match(
    readme,
    /Use `--limit <count>` to cap the returned stalled swaps after sorting, and `--warning-code WATCH_RETRY_STALLED` to make the filter explicit for automation consumers\./,
    missingDocMessage('README', 'list-stalled filter flags'),
  );
  assert.match(
    readme,
    /Use `--updated-since <iso8601>` to ignore stalled swaps whose persisted `updatedAt` is older than the cutoff\./,
    missingDocMessage('README', 'list-stalled updated-since filter'),
  );
  assert.match(
    readme,
    /Use `--count-only` when monitoring only needs the stalled swap count and corruption errors without the full `swaps\[\]` payload\./,
    missingDocMessage('README', 'list-stalled count-only filter'),
  );
  assert.match(
    readme,
    /The result also includes top-level `appliedFilters` so downstream automation can see which `list-stalled` filters were actually enforced when the snapshot was produced\./,
    missingDocMessage('README', 'list-stalled appliedFilters contract'),
  );
  assert.match(
    readme,
    /The result also includes top-level `generatedAt` so monitoring can treat `list-stalled` output as a timestamped snapshot instead of inferring wall-clock time from log transport\./,
    missingDocMessage('README', 'list-stalled generatedAt contract'),
  );
  assert.match(
    readme,
    /Top-level `storeStats` includes at least `scannedRecords`, `corruptFiles`, and `matchedBeforeLimit`, so operators can see the scan denominator and how many stalled swaps matched before any `--limit` truncation\./,
    missingDocMessage('README', 'list-stalled storeStats contract'),
  );
  assert.match(
    readme,
    /When stalled swaps are present, `storeStats.oldestRetryFirstSeenAt` and `storeStats.newestRetryLastSeenAt` summarize the retry window for the matched stalled set\./,
    missingDocMessage('README', 'list-stalled retry window contract'),
  );
  assert.match(
    readme,
    /`storeStats.oldestRetryStatus` and `storeStats.newestRetryStatus` identify which persisted swap status owned the oldest and newest edges of that retry window, so operators do not need to infer phase from timestamps alone\./,
    missingDocMessage('README', 'list-stalled retry status contract'),
  );
  assert.match(
    readme,
    /`storeStats.oldestRetryPhase` and `storeStats.newestRetryPhase` expose the retry phases at those same boundaries, which is the better field for alert grouping when multiple statuses map to the same operational phase\./,
    missingDocMessage('README', 'list-stalled retry phase contract'),
  );
  assert.match(
    readme,
    /`storeStats.distinctRetryPhases` lists every retry phase present in the matched stalled set, sorted deterministically, so operators can see whether the stuck set spans more than one phase without inspecting every swap entry\./,
    missingDocMessage('README', 'list-stalled distinct retry phases contract'),
  );
  assert.match(
    readme,
    /`storeStats.distinctRetryStatuses` lists every persisted swap status represented in that retry set, also in deterministic sorted order, so phase-level grouping does not hide status-level spread\./,
    missingDocMessage('README', 'list-stalled distinct retry statuses contract'),
  );
  assert.match(
    readme,
    /`storeStats.hasMultiPhaseBacklog` and `storeStats.hasMultiStatusBacklog` collapse those sorted sets into direct booleans, so monitoring does not need to re-check array length just to decide whether the stalled set spans more than one phase or status\./,
    missingDocMessage('README', 'list-stalled multi backlog booleans contract'),
  );
  assert.match(
    readme,
    /`storeStats.minRetryCount` and `storeStats.maxRetryCount` summarize the retry-count severity spread across the matched stalled set, so operators can gauge how uneven the backlog is without scanning every entry\./,
    missingDocMessage('README', 'list-stalled retry count spread contract'),
  );
  assert.match(
    readme,
    /`storeStats.oldestRetryAgeSeconds` and `storeStats.newestRetryAgeSeconds` convert that retry window into snapshot-relative ages, so alerting does not need to recompute retry age from `generatedAt`\./,
    missingDocMessage('README', 'list-stalled retry age contract'),
  );
  assert.match(
    readme,
    /`storeStats.oldestUpdatedAt` and `storeStats.newestUpdatedAt` separately summarize the persisted record update span for the matched stalled set, so retry history age and file mutation recency are not conflated\./,
    missingDocMessage('README', 'list-stalled updatedAt span contract'),
  );
  assert.match(
    readme,
    /`storeStats.oldestUpdatedAgeSeconds` and `storeStats.newestUpdatedAgeSeconds` convert that persisted update span into snapshot-relative ages, so monitoring does not need to recompute age from `generatedAt`\./,
    missingDocMessage('README', 'list-stalled updatedAt age contract'),
  );
  assert.match(
    readme,
    /If one persisted swap file is corrupt, `list-stalled` keeps scanning and reports that file in top-level `errors\[\]` with `code=STORE_CORRUPTION`\./,
    missingDocMessage('README', 'list-stalled corruption continuation contract'),
  );
  assert.match(
    readme,
    /Each `errors\[\]` entry also includes the derived `swapId` from the bad file name, so operators do not need to parse the path by hand\./,
    missingDocMessage('README', 'list-stalled error swapId contract'),
  );
  assert.match(
    readme,
    /If multiple persisted swap files are corrupt, `errors\[\]` is sorted by file path so triage output stays deterministic\./,
    missingDocMessage('README', 'list-stalled error ordering contract'),
  );
  assert.match(
    readme,
    /`npm run test:e2e:cli:list-stalled` runs the CLI `list-stalled` command after a real retryable watcher path has been repeated until it becomes stalled, and fixes the persisted scan contract for cross-swap stuck-path triage\./,
    missingDocMessage('README', 'list-stalled E2E description'),
  );
});

test('runbook documents list-stalled persisted scan contract', () => {
  const runbook = readRunbook();

  assert.match(
    runbook,
    /`list-stalled` scans persisted swaps and returns only the swaps whose retry history has already crossed `WATCH_RETRY_STALLED`\. Use it to find stuck paths across the whole store instead of checking one `swapId` at a time\./,
    missingDocMessage('runbook', 'list-stalled scan contract'),
  );
  assert.match(
    runbook,
    /Use `--limit <count>` to return only the highest-priority stalled swaps after sorting by retry count and recency\. Use `--warning-code WATCH_RETRY_STALLED` when you want the command line itself to declare the warning filter being enforced\./,
    missingDocMessage('runbook', 'list-stalled filter flags'),
  );
  assert.match(
    runbook,
    /Use `--updated-since <iso8601>` when triage should only consider recently touched stalled swaps based on persisted `updatedAt`\./,
    missingDocMessage('runbook', 'list-stalled updated-since filter'),
  );
  assert.match(
    runbook,
    /Use `--count-only` for monitoring paths that only need `count` and `errors\[\]`, not the full stalled swap entries\./,
    missingDocMessage('runbook', 'list-stalled count-only filter'),
  );
  assert.match(
    runbook,
    /Top-level `appliedFilters` mirrors the effective `list-stalled` filters so alert pipelines can record exactly which scope produced the stalled snapshot\./,
    missingDocMessage('runbook', 'list-stalled appliedFilters contract'),
  );
  assert.match(
    runbook,
    /Top-level `generatedAt` records when the stalled snapshot was produced, so repeated scans can be compared without depending on external log timestamps\./,
    missingDocMessage('runbook', 'list-stalled generatedAt contract'),
  );
  assert.match(
    runbook,
    /Top-level `storeStats` includes `scannedRecords`, `corruptFiles`, and `matchedBeforeLimit` so triage can distinguish the limited returned count from the total readable store population, corruption count, and pre-limit stalled match count\./,
    missingDocMessage('runbook', 'list-stalled storeStats contract'),
  );
  assert.match(
    runbook,
    /When stalled swaps exist, `storeStats.oldestRetryFirstSeenAt` and `storeStats.newestRetryLastSeenAt` show how far back the matched retry window extends and how recently it was still active\./,
    missingDocMessage('runbook', 'list-stalled retry window contract'),
  );
  assert.match(
    runbook,
    /`storeStats.oldestRetryStatus` and `storeStats.newestRetryStatus` show which persisted swap statuses own the oldest and newest retry-window boundaries, which matters when the stuck set spans multiple phases\./,
    missingDocMessage('runbook', 'list-stalled retry status contract'),
  );
  assert.match(
    runbook,
    /`storeStats.oldestRetryPhase` and `storeStats.newestRetryPhase` show the retry phases at those same boundaries, which is usually the safer field to aggregate on when alerting across heterogeneous stalled statuses\./,
    missingDocMessage('runbook', 'list-stalled retry phase contract'),
  );
  assert.match(
    runbook,
    /`storeStats.distinctRetryPhases` lists every retry phase present in the matched stalled set in deterministic sorted order, which is the field to check before assuming the stalled population belongs to a single operational phase\./,
    missingDocMessage('runbook', 'list-stalled distinct retry phases contract'),
  );
  assert.match(
    runbook,
    /`storeStats.distinctRetryStatuses` lists every persisted swap status represented in that retry set in deterministic sorted order, which is the field to check before assuming one phase maps to one concrete stalled status\./,
    missingDocMessage('runbook', 'list-stalled distinct retry statuses contract'),
  );
  assert.match(
    runbook,
    /`storeStats.hasMultiPhaseBacklog` and `storeStats.hasMultiStatusBacklog` are the direct flags to alert on when backlog heterogeneity matters more than the full enumerated phase or status lists\./,
    missingDocMessage('runbook', 'list-stalled multi backlog booleans contract'),
  );
  assert.match(
    runbook,
    /`storeStats.minRetryCount` and `storeStats.maxRetryCount` summarize the retry-count severity spread across the matched stalled set, which is the field to inspect before assuming every stalled swap is equally severe\./,
    missingDocMessage('runbook', 'list-stalled retry count spread contract'),
  );
  assert.match(
    runbook,
    /`storeStats.oldestRetryAgeSeconds` and `storeStats.newestRetryAgeSeconds` express that retry window as snapshot-relative ages from `generatedAt`, which is the safer field to use when thresholds are based on how long the stuck path has persisted\./,
    missingDocMessage('runbook', 'list-stalled retry age contract'),
  );
  assert.match(
    runbook,
    /`storeStats.oldestUpdatedAt` and `storeStats.newestUpdatedAt` show the persisted `updatedAt` spread for the matched stalled set, which is distinct from the retry window timestamps and should be used when triage cares about record mutation recency\./,
    missingDocMessage('runbook', 'list-stalled updatedAt span contract'),
  );
  assert.match(
    runbook,
    /`storeStats.oldestUpdatedAgeSeconds` and `storeStats.newestUpdatedAgeSeconds` express that same persisted update spread as snapshot-relative ages from `generatedAt`, which is the safer field to feed directly into alert thresholds\./,
    missingDocMessage('runbook', 'list-stalled updatedAt age contract'),
  );
  assert.match(
    runbook,
    /If one persisted swap file is corrupt, the command keeps scanning the rest of the store and reports the bad file in top-level `errors\[\]` with `code=STORE_CORRUPTION`\./,
    missingDocMessage('runbook', 'list-stalled corruption continuation contract'),
  );
  assert.match(
    runbook,
    /Each `errors\[\]` entry includes the derived `swapId` from the broken file name so triage can reference the persisted swap id without re-parsing the path\./,
    missingDocMessage('runbook', 'list-stalled error swapId contract'),
  );
  assert.match(
    runbook,
    /If multiple files are corrupt, the returned `errors\[\]` list is sorted by file path so repeated scans keep the same triage order\./,
    missingDocMessage('runbook', 'list-stalled error ordering contract'),
  );
});
