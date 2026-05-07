# Polygon Runbook

This document is for a real Polygon-compatible RPC endpoint.
It is not the same as the local `hardhatMainnet` bootstrap flow.

## Preconditions

You need all of these before starting:

- a reachable Polygon-compatible JSON-RPC endpoint
- a deployed HTLC contract address
- a deployed ERC20 token address
- funded POL account for gas
- funded ERC20 balance on Bob's EVM account
- valid Symbol node connection and generation hash
- correct Symbol and EVM private keys in `.env`

If any of those are missing, stop. Do not improvise mid-flow.

## Minimum Environment

Required EVM values:

```dotenv
EVM_RPC_URL=
EVM_CHAIN_ID=
EVM_HTLC_CONTRACT_ADDRESS=
EVM_ERC20_TOKEN_ADDRESS=
BOB_EVM_PRIVATE_KEY=
ALICE_EVM_PRIVATE_KEY=
BOB_EVM_ADDRESS=
ALICE_EVM_ADDRESS=
```

Required Symbol values:

```dotenv
SYMBOL_NODE_URL=
SYMBOL_GENERATION_HASH=
SYMBOL_EPOCH_ADJUSTMENT=
SYMBOL_NETWORK_TYPE=
ALICE_SYMBOL_PRIVATE_KEY=
BOB_SYMBOL_PRIVATE_KEY=
BOB_SYMBOL_ADDRESS=
```

Validate TypeScript and contracts first:

```bash
npm run check
npm run check:contracts
```

## Deployment

If the HTLC is not deployed yet:

```bash
npm run deploy:htlc:polygon
```

Preferred one-pass setup:

```bash
npm run preflight:polygon -- --amount <erc20-base-units>
npm run preflight:polygon -- --amount <erc20-base-units> --min-native-balance-wei <reserve-wei>
npm run preflight:polygon -- --amount <erc20-base-units> --owner-balance-share-warn-threshold-bps <bps>
npm run preflight:polygon -- --amount <erc20-base-units> --write-env-file .env.preflight
```

This performs all of the following in one run:

- deploys `PolygonJpycHtlc`
- verifies deployed runtime bytecode against the committed expected hash
- approves Bob's ERC20 allowance for the new HTLC

If you use `preflight:polygon`, you do not need to run `deploy:htlc:polygon`, `verify:htlc:bytecode:polygon`, and `approve:erc20:polygon` separately.

### Preflight Flags

If `--write-env-file .env.preflight` is used, the emitted `.env` lines are also written to that file for direct reuse.
If `--min-native-balance-wei` is used, preflight fails unless Bob's current POL balance covers both the estimated preflight gas cost and the requested reserve.
If `--owner-balance-share-warn-threshold-bps` is used, preflight marks `ownerBalanceShareWarning=true` when Bob holds at least that share of total token supply.
If `--strict-token-metadata` is used, preflight fails when `name()`, `symbol()`, or `decimals()` cannot be read from the ERC20 contract. Without strict mode, preflight continues with `null` metadata fields and emits `TOKEN_METADATA_UNAVAILABLE`.
If strict metadata mode fails, the wrapper also prints `Error code: PREFLIGHT_STRICT_TOKEN_METADATA_FAILED` and `Remediation: verify the ERC20 address out of band, or rerun without --strict-token-metadata only if missing token metadata is acceptable for this operation.`

### Preflight Output

Preflight output also includes ERC20 token metadata such as `tokenName`, `tokenSymbol`, `tokenDecimals`, `tokenTotalSupply`, and `ownerBalanceShareBps` so the operator can confirm they are approving the intended asset.
`ownerBalanceShareBps` is Bob's share of total token supply in basis points, where `10000` means Bob currently holds 100% of supply.
The preflight wrapper also prints a `PREFLIGHT_WARNINGS count=N highest_severity=...` summary to stderr. When there are no warnings, it prints `PREFLIGHT_WARNINGS count=0 highest_severity=none`. This is intentional so logs can prove that warning evaluation ran and found nothing, instead of leaving an ambiguous silent success. Treat that summary as a stop-and-review signal, not as informational noise.
Each warning line under that summary uses the format `- [severity] CODE: message`.
`highest_severity` follows the configured severity priority, not lexical sort. The current order is `warning`, and `none` is only used when no warnings are present.

### Preflight Warnings

If `ownerBalanceShareWarning=true`, stop and confirm that this concentration is expected. For a production token, an operator wallet holding nearly all supply is usually a red flag for wrong token selection, a test deployment, or a worthless isolated asset.
The same warning is also emitted in the `warnings` array as `OWNER_BALANCE_SHARE_HIGH`, so monitoring can flag it without parsing free-form text. Each warning entry carries `code`, `severity`, and `message`.

Severity handling:

- `warning`
  Stop before broadcasting if the warning changes token identity, supply distribution, or operational trust assumptions. Continue only after the operator records why the warning is acceptable for this run.

Copy the emitted `env` line for:

- `EVM_HTLC_CONTRACT_ADDRESS`
- `EVM_CHAIN_ID`

If the ERC20 contract is not already known, stop and identify the real token contract first.
This repository does not deploy a real Polygon JPYC token for you.

Verify the deployed HTLC bytecode before trusting it:

```bash
npm run verify:htlc:bytecode:polygon
```

If you need to verify a different address than the one in `.env`:

```bash
npm run verify:htlc:bytecode:polygon -- --address <htlcAddress>
```

If `EVM_HTLC_BYTECODE_MATCH` is not `true`, stop.
Do not point the swap client at an unverified contract address.
Even if the operator skips this step, `evm-lock`, `evm-claim`, and `evm-refund` now verify the configured HTLC bytecode again before broadcasting.

For a standalone pre-run validation against the current `.env`:

```bash
npm run cli -- check-env --for htlc-bytecode
```

## Approval

Before `evm-lock`, Bob must approve the HTLC contract:

```bash
npm run approve:erc20:polygon -- --amount <erc20-base-units>
```

Or explicitly:

```bash
npm run approve:erc20:polygon -- \
  --token <erc20Address> \
  --spender <htlcAddress> \
  --amount <erc20-base-units>
```

The script now checks:

- token address exists in config
- spender address exists in config
- Bob signer exists
- Bob token balance is at least the requested approval amount

Approval success does not prove the subsequent lock will succeed.
It only removes the ERC20 approval-side failure.

## Recommended Sequence

1. Create the swap record.

```bash
npm run cli -- create --symbol-amount <symbol-relative> --erc20-amount <erc20-base-units>
npm run cli -- create --symbol-amount <symbol-relative> --erc20-amount <erc20-base-units> --verify-htlc-bytecode
npm run cli -- create --symbol-amount <symbol-relative> --erc20-amount <erc20-base-units> --require-htlc-verification
npm run cli -- create --symbol-amount <symbol-relative> --erc20-amount <erc20-base-units> --symbol-duration-blocks <blocks> --evm-refund-seconds <seconds>
```

Use `--verify-htlc-bytecode` if you want `create` itself to fail fast when the configured HTLC address does not match the expected runtime bytecode hash.
Use `--require-htlc-verification` or set `CREATE_REQUIRE_HTLC_VERIFICATION=true` if you want that verification to be mandatory for all `create` runs in the environment.
At create time, the persisted swap record stores only the hash commitment. Alice's raw claim preimage is written separately to `SWAP_DATA_DIR/local-proofs/<swapId>.json`. Do not treat that sidecar as shared protocol state.
If that local sidecar write fails, `create` aborts before writing the shared swap record. There is no partial persisted swap to recover.
`create` also rejects unsafe timeout pairs. The Symbol lock duration must exceed the EVM refund timeout by at least 20 Symbol blocks, using 30 seconds per Symbol block as the safety conversion.

2. Announce the Symbol lock.

```bash
npm run cli -- symbol-lock --swap-id <swapId>
```

3. Poll until the Symbol lock confirms.

```bash
npm run cli -- watch --swap-id <swapId>
```

`watch` now returns:

- `advanced`
- `previousStatus`
- `nextStatus`
- `retrySummary`
- `warnings`
- `phase`
- `nextAction`
- `outcome`
- `watchRecommended`
- `manualActionRequired`
- `terminal`
- optional `retryable`

`status --swap-id <swapId>` returns the same derived operator fields without hitting live watcher reads.
`list-stalled` scans persisted swaps and returns only the swaps whose retry history has already crossed `WATCH_RETRY_STALLED`. Use it to find stuck paths across the whole store instead of checking one `swapId` at a time.
Use `--limit <count>` to return only the highest-priority stalled swaps after sorting by retry count and recency. Use `--warning-code WATCH_RETRY_STALLED` when you want the command line itself to declare the warning filter being enforced.
Use `--updated-since <iso8601>` when triage should only consider recently touched stalled swaps based on persisted `updatedAt`.
Use `--count-only` for monitoring paths that only need `count` and `errors[]`, not the full stalled swap entries.
Top-level `appliedFilters` mirrors the effective `list-stalled` filters so alert pipelines can record exactly which scope produced the stalled snapshot.
Top-level `generatedAt` records when the stalled snapshot was produced, so repeated scans can be compared without depending on external log timestamps.
Top-level `storeStats` includes `scannedRecords`, `corruptFiles`, and `matchedBeforeLimit` so triage can distinguish the limited returned count from the total readable store population, corruption count, and pre-limit stalled match count.
When stalled swaps exist, `storeStats.oldestRetryFirstSeenAt` and `storeStats.newestRetryLastSeenAt` show how far back the matched retry window extends and how recently it was still active.
`storeStats.oldestRetryStatus` and `storeStats.newestRetryStatus` show which persisted swap statuses own the oldest and newest retry-window boundaries, which matters when the stuck set spans multiple phases.
`storeStats.oldestRetryPhase` and `storeStats.newestRetryPhase` show the retry phases at those same boundaries, which is usually the safer field to aggregate on when alerting across heterogeneous stalled statuses.
`storeStats.distinctRetryPhases` lists every retry phase present in the matched stalled set in deterministic sorted order, which is the field to check before assuming the stalled population belongs to a single operational phase.
`storeStats.distinctRetryStatuses` lists every persisted swap status represented in that retry set in deterministic sorted order, which is the field to check before assuming one phase maps to one concrete stalled status.
`storeStats.hasMultiPhaseBacklog` and `storeStats.hasMultiStatusBacklog` are the direct flags to alert on when backlog heterogeneity matters more than the full enumerated phase or status lists.
`storeStats.minRetryCount` and `storeStats.maxRetryCount` summarize the retry-count severity spread across the matched stalled set, which is the field to inspect before assuming every stalled swap is equally severe.
`storeStats.oldestRetryAgeSeconds` and `storeStats.newestRetryAgeSeconds` express that retry window as snapshot-relative ages from `generatedAt`, which is the safer field to use when thresholds are based on how long the stuck path has persisted.
`storeStats.oldestUpdatedAt` and `storeStats.newestUpdatedAt` show the persisted `updatedAt` spread for the matched stalled set, which is distinct from the retry window timestamps and should be used when triage cares about record mutation recency.
`storeStats.oldestUpdatedAgeSeconds` and `storeStats.newestUpdatedAgeSeconds` express that same persisted update spread as snapshot-relative ages from `generatedAt`, which is the safer field to feed directly into alert thresholds.
If one persisted swap file is corrupt, the command keeps scanning the rest of the store and reports the bad file in top-level `errors[]` with `code=STORE_CORRUPTION`.
Each `errors[]` entry includes the derived `swapId` from the broken file name so triage can reference the persisted swap id without re-parsing the path.
If multiple files are corrupt, the returned `errors[]` list is sorted by file path so repeated scans keep the same triage order.

4. Approve ERC20 if not already approved.

```bash
npm run approve:erc20:polygon -- --amount <erc20-base-units>
```

5. Lock ERC20 into the HTLC.

```bash
npm run cli -- evm-lock --swap-id <swapId>
```

`evm-lock` now fails early if any of these checks fail:

- Bob ERC20 balance is below the swap amount
- Bob ERC20 allowance is below the swap amount
- Bob POL balance is below the estimated gas cost for the lock transaction

6. Poll until the EVM lock confirms.

```bash
npm run cli -- watch --swap-id <swapId>
```

Interpret the fields like this:

- `advanced=true`
  This watcher run advanced the swap. Trust `nextStatus`.
- `advanced=false` and no `retryable`
  No transition happened. Keep polling.
- `advanced=false` and `retryable` present
  A transient watcher read failed. The swap was not marked failed. Use `retryable.phase`, `retryable.target`, `retryable.code`, and `retryable.retryKey` to identify the stuck read path.
- `retrySummary.active=true`
  The persisted swap record already contains retry history for the current stuck path. Use it when `status` is inspected without re-running `watch`.
- `retrySummary.stalled=true`
  The same retry path has repeated enough times that the operator should stop treating it as normal polling noise and investigate the dependency behind that path.
- `retrySummary.warningCode=WATCH_RETRY_STALLED`
  This is the machine-readable alert signal for a stalled retry path. Use it for log or monitor rules instead of parsing free-form text.
- `warnings=["WATCH_RETRY_STALLED"]`
  This is the top-level mirror of the same warning code. Use it if the consumer expects a flat warning list instead of nested retry summary parsing.
- `status` and `watch` can both emit `WATCH_RETRY_STALLED`
  The warning comes from persisted retry history, so a later `status` read should show the same stalled condition even if `watch` is not being executed at that moment.
- `watchers_retryable_error`
  This log event is emitted on every retryable watcher read failure. It carries the same `phase`, `target`, `retryKey`, `retrySummary`, `warnings`, and `warningCode` context so log-based monitoring can see the same stuck-path state as the CLI output.
- `watchers_retry_stalled`
  This log event is emitted once when a retry path first reaches the stalled threshold. Alert on this event instead of trying to reconstruct threshold crossings from repeated `watchers_retryable_error` lines.
- command failure stderr `context.phase`
  This tells you which manual command phase failed. Use it before reading free-form `message`.
- command failure stderr `context.status`
  This tells you which persisted swap status the command failed from. Use it to separate bad operator timing from bad infrastructure.
- command failure stderr chain or node context
  EVM commands include `context.evmChainId` and `context.evmHtlcContractAddress`. Symbol commands include `context.symbolNodeUrl`.
- command failure stderr `context.retrySummary`, `context.warnings`, and `context.warningCode`
  If the swap already carried persisted retry history for a stuck watcher path, the same stalled warning contract is mirrored into stderr context. Treat `context.warningCode=WATCH_RETRY_STALLED` the same way you would treat the top-level `watch` or `status` warning.
- manual command success `retrySummary` and `warnings`
  `symbol-lock`, `symbol-proof`, `evm-lock`, `evm-claim`, and `evm-refund` also mirror the same persisted retry warning contract in their success JSON. Do not assume a successful manual command means the old stuck watcher condition disappeared.
- `watchRecommended=true`
  Polling is still the primary next step.
- `manualActionRequired=true`
  The operator should stop polling and perform the indicated manual command in `nextAction`.
- `outcome=completed|refunded|expired|failed`
  Treat the swap as terminal. Only `failed` should lead to retry planning or investigation.

7. Claim ERC20 from Alice's side.

```bash
npm run cli -- evm-claim --swap-id <swapId>
npm run cli -- evm-claim --swap-id <swapId> --proof-hex <hex>
```

`evm-claim` now fails early if Alice's POL balance is below the estimated gas cost for the claim transaction.
By default, `evm-claim` loads Alice's raw claim proof preimage from `SWAP_DATA_DIR/local-proofs/<swapId>.json`. Use `--proof-hex <hex>` when recovering from a lost sidecar with an out-of-band backup of the same preimage.

8. Poll until the EVM claim confirms and the proof preimage is extracted.

```bash
npm run cli -- watch --swap-id <swapId>
```

9. Announce Symbol proof from Bob's side.

```bash
npm run cli -- symbol-proof --swap-id <swapId>
```

`symbol-proof` depends on the proof preimage revealed by the confirmed EVM claim and persisted into the shared swap record by the watcher. It does not read Alice's local sidecar.

10. Poll until completion.

```bash
npm run cli -- watch --swap-id <swapId>
```

## Refund Sequence

If Alice never claims on EVM before refund time:

```bash
npm run cli -- evm-refund --swap-id <swapId>
npm run cli -- watch --swap-id <swapId>
```

`evm-refund` now fails early if Bob's POL balance is below the estimated gas cost for the refund transaction.

If Bob never locks on EVM, do nothing on EVM.
The Symbol lock is expected to expire.

## Operational Risks

- No automatic chain-finality discovery. Operators must set `EVM_MIN_CONFIRMATIONS`, `SYMBOL_MIN_CONFIRMATIONS`, and `SYMBOL_MAX_ROLLBACK_BLOCKS` consciously.
- No automatic HTLC verification enforcement at startup. The operator must run the verification step and reject mismatches.
- No automatic allowance refresh.
- No automatic gas strategy tuning beyond preflight balance estimation.
- No automatic recovery for partially completed manual operations.

This is still an operator-run MVP. Treat it accordingly.

## Warning Codes

- `OWNER_BALANCE_SHARE_HIGH`
  Severity: `warning`.
  Preflight emitted this because Bob's token balance share met or exceeded `ownerBalanceShareWarnThresholdBps`. Stop and treat it as a token-selection warning until you confirm the supply distribution is expected.
- `TOKEN_METADATA_UNAVAILABLE`
  Severity: `warning`.
  Preflight could not read `name()`, `symbol()`, or `decimals()` from the token contract. In non-strict mode this is a warning and the metadata fields are `null`. Stop unless the missing metadata is expected and you have validated the token address out of band. In strict mode preflight fails.

## Error Codes

### Failure Output

- `PREFLIGHT_STRICT_TOKEN_METADATA_FAILED`
  Failure output:
  `Error code: PREFLIGHT_STRICT_TOKEN_METADATA_FAILED`
  `Remediation: verify the ERC20 address out of band, or rerun without --strict-token-metadata only if missing token metadata is acceptable for this operation.`

### Operator Action

- `PREFLIGHT_STRICT_TOKEN_METADATA_FAILED`
  The preflight wrapper emitted this because `--strict-token-metadata` was enabled and token metadata could not be read. Do not rerun non-strict unless you have separately validated the token address and decided that missing metadata is operationally acceptable.
