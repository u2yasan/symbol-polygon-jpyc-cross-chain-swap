# Docs Test Scope

This directory is for documentation contract tests.

Current scope:

- preflight warning and error output format
- watch and status operator-facing field contracts
- list-stalled persisted scan contracts
- manual command success output contracts
- maintainer-facing CI rerun guidance
- README and Polygon runbook wording that operators and monitoring depend on

Current `npm run test:docs` coverage is limited to preflight documentation contracts, watch/status operator field contracts, list-stalled persisted scan contracts, manual command success output contracts, and maintainer-facing CI rerun guidance.
That scope is intentionally narrow because these outputs are the current operator and monitoring contracts most likely to break from wording drift.
These tests currently protect the contract between wrapper stderr/stdout output, CLI operator-facing fields, README guidance, and Polygon runbook wording.
If wrapper output changes, update the docs and these tests in the same change. Do not leave the documentation contract drifting behind the implementation.
At minimum, rerun `npm run test:docs` whenever wrapper output, operator-facing watch/status fields, or preflight wording changes.
Do the same when you edit the Polygon runbook sections covered by these tests.
Do the same when you change maintainer-facing README guidance for CI rerun commands.
Do the same when you change manual command success JSON wording around `retrySummary`, `warnings`, or `WATCH_RETRY_STALLED`.
Key runbook terms used by these tests include `Preflight Flags`, `Preflight Output`, `Preflight Warnings`, `Failure Output`, `Operator Action`, `watchRecommended`, `manualActionRequired`, and `outcome=completed|refunded|expired|failed`.
Covered Polygon runbook sections currently include `Deployment` preflight subsections, `Warning Codes`, `Error Codes`, and the watch/status guidance inside `Recommended Sequence`.
If those section names or subsection names change, update these tests in the same change.
Treat those section and subsection names as part of the documentation contract, not as incidental formatting.
Changing those names is a contract change, not a cosmetic wording change.
For preflight operations, treat the Polygon runbook as the canonical source and keep the README at the level of summary plus navigation.
If you are choosing between adding detail to the README or the runbook, put operational detail in the runbook and leave only summary-level guidance in the README.
When docs coverage expands, add new `test:docs:*` commands for isolated contracts instead of folding unrelated checks into the preflight suite.

Recommended docs-suite reruns by change type:

- preflight warning or error wording, preflight stderr summary format, or runbook preflight sections: `npm run test:docs:preflight-format`
- `watch` / `status` operator field wording, retry warning wording, or runbook watch/status guidance: `npm run test:docs:watch-status`
- `list-stalled` wording or runbook stuck-scan guidance: `npm run test:docs:list-stalled`
- manual command success output wording or runbook manual success retry guidance: `npm run test:docs:manual-command-output`
- maintainer-facing README CI rerun guidance or docs-test scope wording: `npm run test:docs:ci-maintainer`
- broad docs confidence check after multiple contract edits: `npm run test:docs`

Rerun `npm run test:docs` when you change:

- wrapper preflight stderr/stdout wording or format
- operator-facing watch or status field names or meanings
- README wording for preflight warning or error handling
- README wording for watch or status operator fields
- README wording for list-stalled persisted scan behavior
- README wording for manual command success retry fields
- README wording for maintainer CI rerun commands
- Polygon runbook wording in the covered sections
- warning or error code names
- preflight summary header or warning line format

Run with:

- `npm run test:docs`
  currently aggregates the preflight and watch/status documentation contract checks

Naming:

- use the `test:docs:*` namespace for narrower documentation contract checks
- current example: `npm run test:docs:preflight-format`
- current example: `npm run test:docs:watch-status`
- current example: `npm run test:docs:list-stalled`
- current example: `npm run test:docs:manual-command-output`
- current example: `npm run test:docs:ci-maintainer`

Do not put application unit tests here.
Do not move these tests back under `src/test/unit`.
These checks protect operator-facing documentation contracts, not runtime behavior, so mixing them into unit suites hides their purpose and encourages accidental coupling to application internals.

Use `npm run test:unit:cli-contract` for the parallel concern on the runtime side: stable CLI JSON envelopes and presenter output order.
If a change touches both wording and runtime CLI output shape, run both `npm run test:docs` and `npm run test:unit:cli-contract`.
