# Symbol Polygon JPYC Cross-Chain Swap MVP

Minimal cross-chain swap proof of concept for:

- Symbol `SecretLockTransaction`
- Symbol `SecretProofTransaction`
- Polygon PoS compatible EVM chain
- ERC20 HTLC contract

This is an MVP. It is not production-safe.

## Scope

Implemented:

- file-based swap persistence
- CLI-driven workflow
- Symbol lock/proof transactions
- EVM-side lock/claim/refund calls against a predeployed HTLC contract
- polling watchers for Symbol and EVM confirmations

Not implemented:

- HTLC contract deployment
- allowance management integrated into the swap CLI flow
- automatic chain-specific finality discovery beyond operator-configured confirmation floors
- multi-party coordination
- production key management

## Flow

1. Alice creates a 32-byte proof preimage and computes `HASH256(proof)`.
2. Alice announces Symbol `SecretLock` to Bob using that hash commitment.
3. Bob locks JPYC on Polygon/EVM using the same secret hash.
4. Alice claims ERC20 on EVM, revealing the proof preimage on-chain.
5. Bob observes the revealed proof preimage and announces Symbol `SecretProof`.
6. Bob receives the locked Symbol asset.

Implementation note:

- the shared swap record stores only `secretHashHex` at create time
- Alice's raw claim proof preimage is stored separately under `SWAP_DATA_DIR/local-proofs/<swapId>.json`
- `create` aborts without writing the shared swap record if that local sidecar write fails
- the shared swap record stores `evmRefundSeconds` at create time, but `evmRefundTimestamp` is derived only when `evm-lock` is actually broadcast
- `create` rejects unsafe timeout pairs unless the EVM refund window can survive Symbol pre-lock finality plus EVM lock finality, and the Symbol lock window can survive the EVM refund window plus EVM claim finality plus a 20-block Symbol proof window
- `watch` only accepts operator-configured EVM confirmation floors of at least 7 blocks, and Symbol confirmation floors of at least `max(1, SYMBOL_MAX_ROLLBACK_BLOCKS)`
- `evm-claim` reads that local sidecar by default, or accepts `--proof-hex <hex>` for manual recovery
- `symbol-proof` depends on the proof preimage revealed by the confirmed EVM claim; it does not read Alice's local sidecar

## Workflow Diagram

```mermaid
flowchart TD
  A["Alice: generate 32-byte proof preimage"] --> B["Alice: compute HASH256(proof)"]
  B --> C["Alice: create local swap record"]
  C --> D["Alice: announce Symbol SecretLock"]
  D --> E{"Symbol lock confirmed?"}

  E -->|Yes| F["Bob: lock ERC20 in EVM HTLC"]
  E -->|No, timeout reached| X["SYMBOL_EXPIRED"]

  F --> G{"EVM lock confirmed?"}
  G -->|Yes| H["Alice: claim ERC20 with proof preimage"]
  G -->|No| W["Watcher keeps polling"]
  W --> G

  H --> I{"EVM claim confirmed?"}
  I -->|Yes| J["Proof preimage becomes visible in claim calldata"]
  I -->|No| Y["Watcher keeps polling"]
  Y --> I

  J --> K["Bob: extract proof preimage from EVM claim tx"]
  K --> L["Bob: announce Symbol SecretProof"]
  L --> M{"Symbol proof confirmed?"}
  M -->|Yes| N["COMPLETED"]
  M -->|No| Z["Watcher keeps polling"]
  Z --> M

  G -->|Alice never claims before refund time| R["Bob: refund ERC20 from HTLC"]
  R --> S{"EVM refund confirmed?"}
  S -->|Yes| T["EVM_REFUND_CONFIRMED"]
```

Refund path:

1. If Bob never locks ERC20, Symbol lock eventually expires.
2. If Alice does not claim ERC20 before timeout, Bob refunds ERC20.

## Expected HTLC Contract Interface

This repository assumes the EVM contract exposes exactly these functions:

```solidity
function lock(
    bytes32 swapId,
    address token,
    address receiver,
    bytes32 secretHash,
    uint256 amount,
    uint256 refundTimestamp
) external;

function claim(bytes32 swapId, bytes32 secret) external;

function refund(bytes32 swapId) external;
```

If your contract ABI differs, this code is wrong until you adapt [`src/evm/htlc-abi.ts`](src/evm/htlc-abi.ts).

Reference Solidity implementation:

- [`contracts/PolygonJpycHtlc.sol`](contracts/PolygonJpycHtlc.sol)

The contract uses ERC20 `transferFrom` during `lock`. Before sending `evm-lock`, the CLI now checks:

- ERC20 balance
- ERC20 allowance
- native POL balance against the estimated lock gas cost

If any of those checks fail, `evm-lock` stops before broadcasting a transaction.

Before sending `evm-claim` or `evm-refund`, the CLI also checks native POL balance against the estimated gas cost for that transaction.
`evm-claim` now loads Alice's raw claim proof preimage from `SWAP_DATA_DIR/local-proofs/<swapId>.json` by default. If that sidecar is unavailable, use `--proof-hex <hex>` with an out-of-band backup of the same preimage.
If `create` is called with `--verify-htlc-bytecode`, the CLI verifies the configured HTLC contract before writing the swap record and includes the verification result in the command output.
The create output now also includes `evmChainId`, `evmHtlcContractAddress`, `verificationRequired`, `verificationPerformed`, and `verificationSource` so logs stay self-contained and show whether HTLC trust validation was mandatory, whether it actually ran, and whether it came from env policy, CLI flags, or both.
When HTLC verification blocks `create`, the error message now also states whether the check was required by env policy, requested by CLI, or both.
That failure now uses the dedicated error code `CREATE_HTLC_VERIFICATION_FAILED`. The same code is now used by `check-env --for htlc-bytecode` for HTLC trust failures, so verification monitoring can key off one code path.
If `CREATE_REQUIRE_HTLC_VERIFICATION=true` or `--require-htlc-verification` is used, `create` always performs that verification before persisting a swap record.

## Commands

```bash
npm run cli -- create --symbol-amount 1000000 --erc20-amount 500000000000000000
npm run cli -- create --symbol-amount 1000000 --erc20-amount 500000000000000000 --verify-htlc-bytecode
npm run cli -- create --symbol-amount 1000000 --erc20-amount 500000000000000000 --require-htlc-verification
npm run cli -- create --symbol-amount 1000000 --erc20-amount 500000000000000000 --symbol-duration-blocks 720 --evm-refund-seconds 7200
npm run cli -- list-stalled
npm run cli -- symbol-lock --swap-id <swapId>
npm run cli -- watch --swap-id <swapId>
npm run cli -- evm-lock --swap-id <swapId>
npm run cli -- watch --swap-id <swapId>
npm run cli -- evm-claim --swap-id <swapId>
npm run cli -- evm-claim --swap-id <swapId> --proof-hex <64-byte-hex>
npm run cli -- watch --swap-id <swapId>
npm run cli -- symbol-proof --swap-id <swapId>
npm run cli -- watch --swap-id <swapId>
```

`watch` output now includes:

- `advanced`: whether this watcher run moved the swap to a new status
- `previousStatus`: status before this watcher run
- `nextStatus`: status after this watcher run
- `retrySummary`: operator-oriented retry state summary with `active`, `stalled`, `warningCode`, `count`, and retry identity fields
- `warnings`: top-level machine-readable warning code array for monitoring and log rules
- `phase`, `nextAction`, `outcome`
- `watchRecommended`, `manualActionRequired`, `terminal`
- `retryable`: retryable watcher context when a transient read failure blocked progress

Interpretation:

- `advanced=true`: the watcher progressed the swap
- `advanced=false` and no `retryable`: nothing changed yet
- `advanced=false` and `retryable` present: progress was blocked by a transient watcher read failure
- `retrySummary.active=true`: the persisted swap record already carries retry history for the current stuck path
- `retrySummary.stalled=true`: the same retry path has repeated enough times that the operator should stop treating it as noise
- `retrySummary.warningCode=WATCH_RETRY_STALLED`: machine-readable signal for alerting on a stuck retry path
- `warnings=["WATCH_RETRY_STALLED"]`: top-level mirror of that warning for consumers that do not want to parse nested objects

The same `WATCH_RETRY_STALLED` warning can appear in both `watch` and `status`, because it is derived from persisted retry state rather than live command-only output.

`status` returns the same derived operator fields without executing watcher reads, so it can be used as a dry operator summary for the persisted swap record.
`list-stalled` scans persisted swaps and returns only records whose retry history has already reached `WATCH_RETRY_STALLED`, ordered by retry count and recency.
Use `--limit <count>` to cap the returned stalled swaps after sorting, and `--warning-code WATCH_RETRY_STALLED` to make the filter explicit for automation consumers.
Use `--updated-since <iso8601>` to ignore stalled swaps whose persisted `updatedAt` is older than the cutoff.
Use `--count-only` when monitoring only needs the stalled swap count and corruption errors without the full `swaps[]` payload.
The result also includes top-level `appliedFilters` so downstream automation can see which `list-stalled` filters were actually enforced when the snapshot was produced.
The result also includes top-level `generatedAt` so monitoring can treat `list-stalled` output as a timestamped snapshot instead of inferring wall-clock time from log transport.
Top-level `storeStats` includes at least `scannedRecords`, `corruptFiles`, and `matchedBeforeLimit`, so operators can see the scan denominator and how many stalled swaps matched before any `--limit` truncation.
When stalled swaps are present, `storeStats.oldestRetryFirstSeenAt` and `storeStats.newestRetryLastSeenAt` summarize the retry window for the matched stalled set.
`storeStats.oldestRetryStatus` and `storeStats.newestRetryStatus` identify which persisted swap status owned the oldest and newest edges of that retry window, so operators do not need to infer phase from timestamps alone.
`storeStats.oldestRetryPhase` and `storeStats.newestRetryPhase` expose the retry phases at those same boundaries, which is the better field for alert grouping when multiple statuses map to the same operational phase.
`storeStats.distinctRetryPhases` lists every retry phase present in the matched stalled set, sorted deterministically, so operators can see whether the stuck set spans more than one phase without inspecting every swap entry.
`storeStats.distinctRetryStatuses` lists every persisted swap status represented in that retry set, also in deterministic sorted order, so phase-level grouping does not hide status-level spread.
`storeStats.hasMultiPhaseBacklog` and `storeStats.hasMultiStatusBacklog` collapse those sorted sets into direct booleans, so monitoring does not need to re-check array length just to decide whether the stalled set spans more than one phase or status.
`storeStats.minRetryCount` and `storeStats.maxRetryCount` summarize the retry-count severity spread across the matched stalled set, so operators can gauge how uneven the backlog is without scanning every entry.
`storeStats.oldestRetryAgeSeconds` and `storeStats.newestRetryAgeSeconds` convert that retry window into snapshot-relative ages, so alerting does not need to recompute retry age from `generatedAt`.
`storeStats.oldestUpdatedAt` and `storeStats.newestUpdatedAt` separately summarize the persisted record update span for the matched stalled set, so retry history age and file mutation recency are not conflated.
`storeStats.oldestUpdatedAgeSeconds` and `storeStats.newestUpdatedAgeSeconds` convert that persisted update span into snapshot-relative ages, so monitoring does not need to recompute age from `generatedAt`.
If one persisted swap file is corrupt, `list-stalled` keeps scanning and reports that file in top-level `errors[]` with `code=STORE_CORRUPTION`.
Each `errors[]` entry also includes the derived `swapId` from the bad file name, so operators do not need to parse the path by hand.
If multiple persisted swap files are corrupt, `errors[]` is sorted by file path so triage output stays deterministic.

Watcher logs also surface the same stuck-path signal:

- `watchers_retryable_error`: emitted on every retryable watcher read failure and includes `phase`, `target`, `retryKey`, `retrySummary`, and `warnings`
- `watchers_retry_stalled`: emitted once when the persisted retry count first reaches the stalled threshold for that retry path

CLI stderr JSON for command failures is also structured. Swap-related failures include:

- `context.phase`: the command phase that failed
- `context.status`: the persisted swap status at failure time
- chain or node context such as `context.evmChainId`, `context.evmHtlcContractAddress`, or `context.symbolNodeUrl`
- `context.retrySummary`, `context.warnings`, and `context.warningCode` when the persisted swap record already carried retry history for a stuck watcher path

Manual command success JSON now mirrors the same persisted retry contract:

- `symbol-lock`, `symbol-proof`, `evm-lock`, `evm-claim`, and `evm-refund` all include `retrySummary` and `warnings`
- if the swap already carries a stuck retry path, those success payloads can also surface `WATCH_RETRY_STALLED`

The Polygon runbook documents the operator meaning of that retryable context in more detail: [`docs/polygon-runbook.md#recommended-sequence`](docs/polygon-runbook.md#recommended-sequence)

Contract deployment:

```bash
npm run deploy:mock-token:local
npm run deploy:htlc:local
npm run deploy:htlc:polygon
npm run preflight:local -- --amount 500000000000000000
npm run preflight:local -- --amount 500000000000000000 --min-native-balance-wei 100000000000000000
npm run preflight:polygon -- --amount 500000000000000000
npm run preflight:polygon -- --amount 500000000000000000 --min-native-balance-wei 100000000000000000
npm run preflight:polygon -- --amount 500000000000000000 --owner-balance-share-warn-threshold-bps 9000
npm run preflight:polygon -- --amount 500000000000000000 --write-env-file .env.preflight
```

`deploy:htlc:polygon` uses `EVM_RPC_URL` and `BOB_EVM_PRIVATE_KEY` from `.env`.

`deploy:mock-token:local` deploys `MockErc20` and mints to the local Bob signer by default.

`preflight:polygon` runs HTLC deploy, bytecode verification, and ERC20 approval in one pass.
`preflight:local` does the same on ephemeral Hardhat and auto-deploys a mock token so the flow can be validated end-to-end.
Key preflight features:

- `Preflight Flags`: `.env.preflight` write-out, native balance reserve enforcement, token concentration threshold, strict ERC20 metadata enforcement
- `Preflight Output`: machine-readable warning output plus stderr summary in the format `PREFLIGHT_WARNINGS count=N highest_severity=...`
- `Preflight Warnings`: warning codes, severity handling, and operator review flow

Preflight runbook references:

- warning codes and severity handling: [`docs/polygon-runbook.md#warning-codes`](docs/polygon-runbook.md#warning-codes)
- failure codes, `Failure Output`, and `Operator Action`: [`docs/polygon-runbook.md#error-codes`](docs/polygon-runbook.md#error-codes)
- full preflight operational details and remediation: [`docs/polygon-runbook.md`](docs/polygon-runbook.md)

Deployment scripts now also print an `env` array with `.env`-ready lines.

HTLC bytecode verification:

```bash
npm run verify:htlc:bytecode:polygon
npm run verify:htlc:bytecode:local
```

Optional override:

```bash
npm run verify:htlc:bytecode:polygon -- --address 0xHtlcAddress
```

This compares on-chain runtime bytecode hash with the committed expected `PolygonJpycHtlc` runtime hash.
If it does not match, treat the configured address as untrusted until proven otherwise.
`verify:htlc:bytecode:local` does not reuse a prior local address. It deploys a fresh local HTLC inside the same ephemeral Hardhat process and verifies that runtime bytecode immediately.

`evm-lock`, `evm-claim`, and `evm-refund` also perform the same HTLC bytecode trust check before broadcasting.

You can also run a standalone environment and HTLC trust check:

```bash
npm run cli -- check-env --for htlc-bytecode
```

This validates the required EVM config keys and verifies that the configured HTLC address matches the committed expected runtime bytecode hash.
The success output also includes top-level `expectedBytecodeHash`, `actualBytecodeHash`, and `warnings` so it aligns with preflight audit logs.

ERC20 approval:

```bash
npm run approve:erc20:polygon -- --amount 500000000000000000
```

Optional overrides:

```bash
npm run approve:erc20:polygon -- \
  --token 0xTokenAddress \
  --spender 0xHtlcAddress \
  --amount 500000000000000000
```

If `--token` and `--spender` are omitted, the script uses `EVM_ERC20_TOKEN_ADDRESS` and `EVM_HTLC_CONTRACT_ADDRESS`.

The script also checks `balanceOf(owner)` before sending `approve`.
If the requested amount is greater than the current token balance, it fails early instead of letting the next step fail later.

The approval script also prints an `env` array with:

- `EVM_ERC20_TOKEN_ADDRESS`
- `EVM_HTLC_CONTRACT_ADDRESS`
- `LAST_ERC20_APPROVE_AMOUNT`
- `LAST_ERC20_APPROVE_OWNER`

Local end-to-end bootstrap:

```bash
npm run bootstrap:local
```

This is the only correct one-shot local bootstrap.
Running `deploy:mock-token:local`, `deploy:htlc:local`, and `approve:erc20:local` as separate commands uses separate ephemeral Hardhat runs, so the addresses do not persist across commands.

`bootstrap:local` also prints `.env`-ready lines for:

- `EVM_ERC20_TOKEN_ADDRESS`
- `EVM_HTLC_CONTRACT_ADDRESS`
- `BOB_EVM_ADDRESS`
- `ALICE_EVM_ADDRESS`

## Runbooks

- Real Polygon RPC operation: [`docs/polygon-runbook.md`](docs/polygon-runbook.md)

## Environment

Copy `.env.example` to `.env` and set real values.

Required groups:

- Symbol chain: `SYMBOL_NODE_URL`, `SYMBOL_GENERATION_HASH`, `SYMBOL_EPOCH_ADJUSTMENT`, `SYMBOL_NETWORK_TYPE`
- Symbol actors: `ALICE_SYMBOL_PRIVATE_KEY`, `BOB_SYMBOL_PRIVATE_KEY`, `BOB_SYMBOL_ADDRESS`
- EVM chain: `EVM_RPC_URL`, `EVM_CHAIN_ID`, `EVM_HTLC_CONTRACT_ADDRESS`, `EVM_ERC20_TOKEN_ADDRESS`
- EVM actors: `ALICE_EVM_PRIVATE_KEY`, `BOB_EVM_PRIVATE_KEY`, `ALICE_EVM_ADDRESS`, `BOB_EVM_ADDRESS`
- Runtime: `EVM_MIN_CONFIRMATIONS`, `SYMBOL_MIN_CONFIRMATIONS`, `SYMBOL_MAX_ROLLBACK_BLOCKS`, `CREATE_REQUIRE_HTLC_VERIFICATION`, `SWAP_DATA_DIR`, `LOG_LEVEL`

Recommended secure runtime defaults for this Polygon-targeted MVP:

- `EVM_MIN_CONFIRMATIONS=7`
- `SYMBOL_MAX_ROLLBACK_BLOCKS=40`
- `SYMBOL_MIN_CONFIRMATIONS=40`

Do not commit real private keys.

## Verification

```bash
npm run check
npm test
npm run test:e2e
npm run test:e2e:local:all
npm run test:e2e:local
npm run test:e2e:cli
npm run test:e2e:cli:status
npm run test:e2e:local:refund
npm run test:e2e:local:refund-not-ready
npm run test:e2e:cli:watch
npm run test:e2e:cli:watch-stalled
npm run test:e2e:cli:watch-stalled:symbol
npm run test:e2e:local:watch-retryable:refund
npm run test:e2e:local:watch-retryable
npm run test:e2e:local:watch-retryable:symbol
npm run test:e2e:local:symbol-expired
npm run test:docs
npm run test:unit:cli-contract
```

`npm test` now includes unit tests, contract tests, local preflight coverage, and the lightweight CLI E2E set.
`npm run test:e2e` runs the full current E2E set: local app-layer E2E plus CLI E2E.
`npm run test:e2e:local` runs a one-process local happy-path E2E against real `MockErc20` and `PolygonJpycHtlc` contracts on ephemeral Hardhat, while keeping Symbol-side announcement/confirmation mocked in-process.
`npm run test:e2e:local:all` runs the current local app-layer E2E set in one pass: happy path, refund path, refund-not-ready, refund watcher retryable, claim watcher retryable, Symbol watcher retryable, and Symbol expiration.
`npm run test:e2e:cli` runs the current CLI E2E set: `status`, `watch`, stalled `watch` on both EVM and Symbol paths, and the current negative-path command cases.
`npm run test:e2e:cli:status` runs the CLI `status` command through its stdout envelope against a real persisted `SYMBOL_EXPIRED` record produced by the local E2E flow.
`npm run test:e2e:local:refund` runs the same style of local E2E for the refund path, including timeout advancement, refund broadcast, watcher confirmation, and final ERC20 balance restoration to Bob.
`npm run test:e2e:local:refund-not-ready` fixes the negative contract: refund before deadline must raise `EVM_REFUND_NOT_YET_ELIGIBLE` and must not mutate the persisted swap into `FAILED` or `EVM_REFUND_BROADCAST`.
`npm run test:e2e:cli:watch` runs the CLI `watch` command through its stdout envelope against a real local EVM claim transaction plus a simulated retryable claim-read failure.
`npm run test:e2e:cli:watch-stalled` runs the CLI `watch` command through the same local flow, but repeats the same retryable read path until `warnings=["WATCH_RETRY_STALLED"]` and `retrySummary.warningCode=WATCH_RETRY_STALLED` are emitted.
`npm run test:e2e:cli:watch-stalled:symbol` fixes the same stalled-warning contract on the Symbol side by repeating `SYMBOL_CONFIRMED_TX_UNAVAILABLE` until the CLI `watch` envelope emits the same top-level warning.
`npm run test:e2e:cli:list-stalled` runs the CLI `list-stalled` command after a real retryable watcher path has been repeated until it becomes stalled, and fixes the persisted scan contract for cross-swap stuck-path triage.
`npm run test:e2e:cli:refund-not-ready` runs the CLI `evm-refund` command through its stderr envelope and fixes the negative contract for retryable not-yet-eligible refunds.
`npm run test:e2e:cli:lock-allowance` runs the CLI `evm-lock` command through its stderr envelope and fixes the negative contract for insufficient ERC20 allowance.
`npm run test:e2e:cli:create-htlc-verification` runs the CLI `create --require-htlc-verification` path against a no-code HTLC address and fixes the negative contract for `CREATE_HTLC_VERIFICATION_FAILED` plus zero persisted records.
`npm run test:e2e:cli:claim-missing-secret` runs the CLI `evm-claim` command through its stderr envelope and fixes the negative contract for missing Alice-local claim proof material.
`npm run test:e2e:cli:symbol-proof-missing-secret` runs the CLI `symbol-proof` command through its stderr envelope and fixes the negative contract for missing revealed EVM claim proof material before Symbol proof announcement.
`npm run test:e2e:cli:symbol-lock-missing-key` runs the CLI `symbol-lock` command through its stderr envelope and fixes the negative contract for missing Symbol signing key material.
`npm run test:e2e:cli:symbol-lock-missing-key-env` runs the CLI `symbol-lock` command through the real env loader path and fixes the negative contract for missing env configuration as `CONFIG_ERROR` instead of `CLI_ERROR`.
`npm run test:e2e:cli:claim-missing-key-env` runs the CLI `evm-claim` command through the real env loader path and fixes the negative contract for missing EVM signing config as `CONFIG_ERROR`.
`npm run test:e2e:cli:symbol-proof-missing-key-env` runs the CLI `symbol-proof` command through the real env loader path and fixes the negative contract for missing Symbol signing config as `CONFIG_ERROR`.
`npm run test:e2e:cli:create-missing-rpc-env` runs the CLI `create` command through the real env loader path and fixes the negative contract for missing RPC config as `CONFIG_ERROR` with zero persisted records.
`npm run test:e2e:cli:lock-missing-rpc-env` runs the CLI `evm-lock` command through the real env loader path and fixes the negative contract for missing RPC config as `CONFIG_ERROR` without mutating the persisted swap.
`npm run test:e2e:cli:status-missing-data-dir-env` runs the CLI `status` command through the real env loader path and fixes the negative contract for missing store configuration as `CONFIG_ERROR`.
`npm run test:e2e:cli:watch-invalid-confirmations-env` runs the CLI `watch` command through the real env loader path and fixes the negative contract for invalid confirmation configuration as `CONFIG_ERROR`.
`npm run test:e2e:cli:check-env-missing-rpc` runs the CLI `check-env --for evm-lock` path and fixes the negative contract for missing RPC config as `CONFIG_ERROR`.
`npm run test:e2e:local:watch-retryable:refund` fixes the refund watcher-side retryable contract: after a real refund transaction exists, a simulated confirmation read failure must return retryable watcher context and must keep the persisted swap in `EVM_REFUND_BROADCAST`.
`npm run test:e2e:local:watch-retryable` fixes the watcher-side retryable contract: after a real EVM claim transaction exists, a simulated claim-read failure must return retryable watcher context and must keep the persisted swap in `EVM_CLAIM_BROADCAST`.
`npm run test:e2e:local:watch-retryable:symbol` fixes the same contract on the Symbol side: a temporary confirmed-transaction read failure during Symbol lock confirmation must return retryable watcher context and must keep the persisted swap in `SYMBOL_LOCK_ANNOUNCED`.
`npm run test:e2e:local:symbol-expired` fixes the Symbol timeout contract: when EVM side never progresses and Symbol chain height passes `symbolLockConfirmedHeight + symbolDurationBlocks`, the persisted swap must move to `SYMBOL_EXPIRED`.
`npm run test:docs` currently validates the preflight warning/error contract, the operator-facing `watch` / `status` field contract, the `list-stalled` persisted scan contract, the manual command success output contract, and the maintainer-facing CI rerun guidance between implementation-facing docs and the Polygon runbook.
Use the `test:docs:*` namespace for narrower documentation contract checks as they are added.
`npm run test:docs:preflight-format` is the concrete preflight warning/error format check behind that aggregate command.
`npm run test:docs:watch-status` verifies the operator-facing `watch` and `status` field contract between README and the Polygon runbook.
`npm run test:docs:list-stalled` verifies the `list-stalled` persisted scan contract between README and the Polygon runbook.
`npm run test:docs:manual-command-output` verifies the manual command success output contract between README and the Polygon runbook.
`npm run test:docs:ci-maintainer` verifies the maintainer-facing CI rerun guidance and docs-test scope descriptions.
`npm run test:unit:cli-contract` runs the focused CLI JSON contract tests for stdout envelopes, stderr error envelopes, presenter output ordering, `status` / `watch` / `list-stalled` command integration, and manual command success envelopes.
GitHub Actions CI is split via [`ci.yml`](.github/workflows/ci.yml) into three jobs:

- `fast`: `npm run check`, `npm run test:ci:classify`, and `npm test`
- `e2e-local`: `npm run test:ci:e2e-local`
- `docs`: `npm run test:ci:docs`

For local reruns, `npm run test:ci:fast` remains the aggregate for the same fast-path coverage, and `npm run test:ci` remains the full local aggregate.
The workflow also uses branch-scoped concurrency and cancels older in-progress CI runs for the same PR or ref.
`e2e-local` only runs when implementation-facing files change, and `docs` only runs when README, runbook, or docs-contract files change.
CI workflow and composite-action changes stay on the `fast` path unless they also touch implementation or documentation files.

Recommended reruns by change type:

- CLI JSON envelope, presenter field order, or command failure context changes: `npm run test:unit:cli-contract`
- `watch` / `status` field wording or runbook guidance changes: `npm run test:docs:watch-status`
- `list-stalled` wording or runbook stuck-scan guidance changes: `npm run test:docs:list-stalled`
- manual command success output wording or runbook guidance changes: `npm run test:docs:manual-command-output`
- preflight warning/error wording or stderr summary changes: `npm run test:docs:preflight-format`
- CI path classification or skip-rule changes: `npm run test:ci:classify`
- broad fast-path CI rerun before merge: `npm run test:ci:fast`
- broad confidence check before merge: `npm run test:docs` and `npm test`

## Important Limits

- Secret hash algorithm is fixed to `HASH256` on both chains.
- Symbol timeout must exceed the EVM refund timeout by at least 20 Symbol blocks (10 minutes at 30s blocks). `create` enforces this invariant.
- ERC20 approval must exist before `evm-lock`. Use `approve:erc20:polygon` or approve manually.
- This repository assumes Polygon-compatible JSON-RPC and a compatible HTLC ABI.
