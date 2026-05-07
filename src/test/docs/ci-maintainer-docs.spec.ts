import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const readmePath = resolve(process.cwd(), 'README.md');
const docsReadmePath = resolve(process.cwd(), 'src/test/docs/README.md');
const packageJsonPath = resolve(process.cwd(), 'package.json');
const workflowPath = resolve(process.cwd(), '.github/workflows/ci.yml');

function readReadme(): string {
  return readFileSync(readmePath, 'utf8');
}

function readDocsReadme(): string {
  return readFileSync(docsReadmePath, 'utf8');
}

function readPackageJson(): { scripts?: Record<string, string> } {
  return JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { scripts?: Record<string, string> };
}

function readWorkflow(): string {
  return readFileSync(workflowPath, 'utf8');
}

test('README documents maintainer rerun commands for classifier and fast-path CI checks', () => {
  const readme = readReadme();

  assert.match(
    readme,
    /`npm run test:docs` currently validates the preflight warning\/error contract, the operator-facing `watch` \/ `status` field contract, the `list-stalled` persisted scan contract, the manual command success output contract, and the maintainer-facing CI rerun guidance between implementation-facing docs and the Polygon runbook\./,
  );
  assert.match(
    readme,
    /`npm run test:docs:list-stalled` verifies the `list-stalled` persisted scan contract between README and the Polygon runbook\./,
  );
  assert.match(
    readme,
    /`npm run test:docs:manual-command-output` verifies the manual command success output contract between README and the Polygon runbook\./,
  );
  assert.match(
    readme,
    /`npm run test:docs:ci-maintainer` verifies the maintainer-facing CI rerun guidance and docs-test scope descriptions\./,
  );
  assert.match(
    readme,
    /- CI path classification or skip-rule changes: `npm run test:ci:classify`/,
  );
  assert.match(
    readme,
    /- broad fast-path CI rerun before merge: `npm run test:ci:fast`/,
  );
});

test('docs test README documents CI maintainer docs scope and command', () => {
  const docsReadme = readDocsReadme();

  assert.match(
    docsReadme,
    /- maintainer-facing CI rerun guidance/,
  );
  assert.match(
    docsReadme,
    /Current `npm run test:docs` coverage is limited to preflight documentation contracts, watch\/status operator field contracts, list-stalled persisted scan contracts, manual command success output contracts, and maintainer-facing CI rerun guidance\./,
  );
  assert.match(
    docsReadme,
    /- current example: `npm run test:docs:list-stalled`/,
  );
  assert.match(
    docsReadme,
    /- current example: `npm run test:docs:manual-command-output`/,
  );
  assert.match(
    docsReadme,
    /- current example: `npm run test:docs:ci-maintainer`/,
  );
  assert.match(
    docsReadme,
    /- README wording for maintainer CI rerun commands/,
  );
  assert.match(
    docsReadme,
    /- preflight warning or error wording, preflight stderr summary format, or runbook preflight sections: `npm run test:docs:preflight-format`/,
  );
  assert.match(
    docsReadme,
    /- `watch` \/ `status` operator field wording, retry warning wording, or runbook watch\/status guidance: `npm run test:docs:watch-status`/,
  );
  assert.match(
    docsReadme,
    /- `list-stalled` wording or runbook stuck-scan guidance: `npm run test:docs:list-stalled`/,
  );
  assert.match(
    docsReadme,
    /- manual command success output wording or runbook manual success retry guidance: `npm run test:docs:manual-command-output`/,
  );
  assert.match(
    docsReadme,
    /- maintainer-facing README CI rerun guidance or docs-test scope wording: `npm run test:docs:ci-maintainer`/,
  );
  assert.match(
    docsReadme,
    /- broad docs confidence check after multiple contract edits: `npm run test:docs`/,
  );
  assert.match(
    docsReadme,
    /If a change touches both wording and runtime CLI output shape, run both `npm run test:docs` and `npm run test:unit:cli-contract`\./,
  );
});

test('package docs scripts keep the documented aggregate order', () => {
  const packageJson = readPackageJson();
  const testDocsScript = packageJson.scripts?.['test:docs'];

  assert.equal(
    testDocsScript,
    'npm run test:docs:preflight-format && npm run test:docs:watch-status && npm run test:docs:list-stalled && npm run test:docs:manual-command-output && npm run test:docs:ci-maintainer',
  );
});

test('package CI scripts keep the documented fast, e2e-local, and docs contracts', () => {
  const packageJson = readPackageJson();

  assert.equal(
    packageJson.scripts?.['test:ci:fast'],
    'npm run check && npm run test:ci:classify && npm test',
  );
  assert.equal(
    packageJson.scripts?.['test:ci:e2e-local'],
    'npm run test:e2e:local:all',
  );
  assert.equal(
    packageJson.scripts?.['test:ci:docs'],
    'npm run test:docs',
  );
  assert.equal(
    packageJson.scripts?.['test:ci'],
    'npm run test:ci:fast && npm run test:ci:e2e-local && npm run test:ci:docs',
  );
});

test('workflow jobs map to the documented CI package scripts', () => {
  const workflow = readWorkflow();

  assert.match(
    workflow,
    /fast:[\s\S]*run: npm run check[\s\S]*run: npm run test:ci:classify[\s\S]*run: npm test/,
  );
  assert.match(
    workflow,
    /e2e-local:[\s\S]*run: npm run test:ci:e2e-local/,
  );
  assert.match(
    workflow,
    /docs:[\s\S]*run: npm run test:ci:docs/,
  );
});

test('workflow keeps CI change-classifier outputs wired into downstream jobs', () => {
  const workflow = readWorkflow();

  assert.match(
    workflow,
    /changes:[\s\S]*outputs:[\s\S]*run-fast: \$\{\{ steps\.classify\.outputs\.run_fast \}\}[\s\S]*run-e2e-local: \$\{\{ steps\.classify\.outputs\.run_e2e_local \}\}[\s\S]*run-docs: \$\{\{ steps\.classify\.outputs\.run_docs \}\}/,
  );
  assert.match(
    workflow,
    /fast:[\s\S]*needs: changes[\s\S]*if: needs\.changes\.outputs\.run-fast == 'true'/,
  );
  assert.match(
    workflow,
    /e2e-local:[\s\S]*needs: changes[\s\S]*if: needs\.changes\.outputs\.run-e2e-local == 'true'/,
  );
  assert.match(
    workflow,
    /docs:[\s\S]*needs: changes[\s\S]*if: needs\.changes\.outputs\.run-docs == 'true'/,
  );
});
