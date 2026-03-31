import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PREFLIGHT_WARNING_CODES,
  PREFLIGHT_WARNING_CODE_TO_SEVERITY,
} from '../../preflight/warning-codes.js';

const runbookPath = resolve(process.cwd(), 'docs/etc-runbook.md');
const readmePath = resolve(process.cwd(), 'README.md');

const SECTION_PATTERNS = {
  errorCodesSubsections: /## Error Codes[\s\S]*### Failure Output[\s\S]*### Operator Action/,
  preflightSubsections: /### Preflight Flags[\s\S]*### Preflight Output[\s\S]*### Preflight Warnings/,
} as const;

const WARNING_OUTPUT_PATTERNS = {
  summaryHeader: /PREFLIGHT_WARNINGS count=N highest_severity=\.\.\./,
  lineFormat: /Each warning line under that summary uses the format `- \[severity\] CODE: message`\./,
  priority: /`highest_severity` follows the configured severity priority, not lexical sort\./,
  priorityOrder: /The current order is `warning`, and `none` is only used when no warnings are present\./,
  noWarningReason: /This is intentional so logs can prove that warning evaluation ran and found nothing, instead of leaving an ambiguous silent success\./,
} as const;

const FAILURE_OUTPUT_PATTERNS = {
  strictMetadataRemediation: /Remediation: verify the ERC20 address out of band, or rerun without --strict-token-metadata only if missing token metadata is acceptable for this operation\./,
} as const;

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

test('runbook documents every preflight warning code', () => {
  const runbook = readRunbook();

  for (const code of Object.values(PREFLIGHT_WARNING_CODES)) {
    assertMatches(
      runbook,
      new RegExp(`- \`${code}\``),
      missingDocMessage('runbook', `entry for warning code ${code}`),
    );
  }
});

test('runbook documents severity for every preflight warning code', () => {
  const runbook = readRunbook();

  for (const [code, severity] of Object.entries(PREFLIGHT_WARNING_CODE_TO_SEVERITY)) {
    assertMatches(
      runbook,
      new RegExp(`- \`${code}\`[\\s\\S]*?Severity: \`${severity}\`\\.`, 'm'),
      missingDocMessage('runbook', `severity entry for warning code ${code}`),
    );
  }
});

test('runbook documents preflight strict metadata failure error code', () => {
  const runbook = readRunbook();

  assertMatches(
    runbook,
    /## Error Codes[\s\S]*- `PREFLIGHT_STRICT_TOKEN_METADATA_FAILED`/,
    missingDocMessage('runbook', 'entry for preflight strict metadata failure error code'),
  );
  assertMatches(
    runbook,
    SECTION_PATTERNS.errorCodesSubsections,
    missingDocMessage('runbook', 'Error Codes subsection structure'),
  );
});

test('docs describe the strict metadata remediation format', () => {
  const runbook = readRunbook();
  const readme = readReadme();

  assertMatches(
    runbook,
    /Error code: PREFLIGHT_STRICT_TOKEN_METADATA_FAILED/,
    missingDocMessage('runbook', 'strict metadata error code format'),
  );
  assertMatches(
    runbook,
    FAILURE_OUTPUT_PATTERNS.strictMetadataRemediation,
    missingDocMessage('runbook', 'strict metadata remediation format'),
  );
  assertMatches(
    readme,
    /- failure codes, `Failure Output`, and `Operator Action`: \[`docs\/etc-runbook\.md#error-codes`\]\(\/Users\/utsu\/local-repository\/symbol-eth-erc20-atmic-swap\/docs\/etc-runbook\.md\)/,
    missingDocMessage('README', 'preflight runbook bullet for failure handling'),
  );
  assertMatches(
    runbook,
    /Error code: PREFLIGHT_STRICT_TOKEN_METADATA_FAILED[\s\S]*Remediation: verify the ERC20 address out of band, or rerun without --strict-token-metadata only if missing token metadata is acceptable for this operation\./,
    missingDocMessage('runbook', 'strict metadata failure output ordering'),
  );
  assert.match(
    readme,
    /`npm run test:docs:preflight-format` is the concrete preflight warning\/error format check behind that aggregate command\./,
    missingDocMessage('README', 'statement that test:docs:preflight-format remains the named preflight docs contract check'),
  );
});

test('docs describe the preflight warning summary header format', () => {
  const runbook = readRunbook();
  const readme = readReadme();

  assertMatches(
    runbook,
    WARNING_OUTPUT_PATTERNS.summaryHeader,
    missingDocMessage('runbook', 'description for preflight warning summary header'),
  );
  assertMatches(
    readme,
    WARNING_OUTPUT_PATTERNS.summaryHeader,
    missingDocMessage('README', 'description for preflight warning summary header'),
  );
  assertMatches(
    readme,
    /machine-readable warning output plus stderr summary in the format `PREFLIGHT_WARNINGS count=N highest_severity=\.\.\.`/,
    missingDocMessage('README', 'preflight feature summary for warning output'),
  );
  assertMatches(
    runbook,
    WARNING_OUTPUT_PATTERNS.lineFormat,
    missingDocMessage('runbook', 'description for preflight warning line format'),
  );
  assertMatches(
    runbook,
    SECTION_PATTERNS.preflightSubsections,
    missingDocMessage('runbook', 'preflight subsection structure'),
  );
  assertMatches(
    readme,
    /- `Preflight Flags`: `\.env\.preflight` write-out, native balance reserve enforcement, token concentration threshold, strict ERC20 metadata enforcement/,
    missingDocMessage('README', 'Preflight Flags feature bullet'),
  );
  assertMatches(
    readme,
    /- `Preflight Output`: machine-readable warning output plus stderr summary in the format `PREFLIGHT_WARNINGS count=N highest_severity=\.\.\.`/,
    missingDocMessage('README', 'Preflight Output feature bullet'),
  );
  assertMatches(
    readme,
    /- `Preflight Warnings`: warning codes, severity handling, and operator review flow/,
    missingDocMessage('README', 'Preflight Warnings feature bullet'),
  );
  assertMatches(
    readme,
    /Key preflight features:[\s\S]*- `Preflight Flags`:[\s\S]*- `Preflight Output`:[\s\S]*- `Preflight Warnings`:/,
    missingDocMessage('README', 'preflight feature order'),
  );
});

test('runbook documents preflight warning severity priority', () => {
  const runbook = readRunbook();

  assertMatches(
    runbook,
    WARNING_OUTPUT_PATTERNS.priority,
    missingDocMessage('runbook', 'description for warning severity priority'),
  );
  assertMatches(
    runbook,
    WARNING_OUTPUT_PATTERNS.priorityOrder,
    missingDocMessage('runbook', 'description for current warning severity order'),
  );
});

test('runbook documents why no-warning preflight still emits a summary line', () => {
  const runbook = readRunbook();

  assertMatches(
    runbook,
    WARNING_OUTPUT_PATTERNS.noWarningReason,
    missingDocMessage('runbook', 'explanation for no-warning preflight summary output'),
  );
});

test('README and runbook keep stable preflight section ordering', () => {
  const runbook = readRunbook();
  const readme = readReadme();

  assertMatches(
    runbook,
    /## Deployment[\s\S]*### Preflight Flags[\s\S]*### Preflight Output[\s\S]*### Preflight Warnings[\s\S]*## Warning Codes[\s\S]*## Error Codes/,
    missingDocMessage('runbook', 'stable preflight section order'),
  );
  assertMatches(
    readme,
    /Key preflight features:[\s\S]*Preflight runbook references:[\s\S]*Deployment scripts now also print an `env` array/,
    missingDocMessage('README', 'stable preflight overview order'),
  );
});
