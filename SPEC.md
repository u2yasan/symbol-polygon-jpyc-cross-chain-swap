# Symbol SDK + Polygon JPYC HTLC
# Minimal Cross-Chain Swap Specification

## Purpose

This project implements a minimal Symbol ↔ Polygon/JPYC cross-chain swap coordinator in TypeScript.

It is an operator tool, not a production exchange backend.

## Core Rules

- Shared hash algorithm is `HASH256` only.
- `evmRefundTimestamp` is derived at `evm-lock` broadcast time from persisted `evmRefundSeconds`.
- `evmRefundSeconds` must exceed the Symbol pre-lock finality wait plus the EVM lock finality wait.
- Symbol timeout must exceed the EVM refund timeout by at least the EVM claim finality wait plus 20 Symbol blocks (10 minutes at 30s blocks).
- Refund path is mandatory.
- Coordinator stores state, but should not be treated as a safe key vault.

## Included

- Symbol `SecretLockTransaction`
- Symbol `SecretProofTransaction`
- EVM HTLC `lock`
- EVM HTLC `claim`
- EVM HTLC `refund`
- confirmation polling for both chains
- local JSON persistence
- CLI execution

## Excluded

- HTLC smart contract source
- token approval flow
- automated Polygon devnet setup
- production monitoring
- HSM or MPC
- API server

## State Machine

```text
INIT
 -> SYMBOL_LOCK_BUILT
 -> SYMBOL_LOCK_ANNOUNCED
 -> SYMBOL_LOCK_CONFIRMED
 -> EVM_HTLC_PREPARED
 -> EVM_HTLC_LOCKED
 -> EVM_HTLC_CONFIRMED
 -> EVM_CLAIM_BROADCAST
 -> EVM_CLAIM_CONFIRMED
 -> SYMBOL_PROOF_ANNOUNCED
 -> SYMBOL_PROOF_CONFIRMED
 -> COMPLETED
```

## Workflow Diagram

```mermaid
flowchart TD
  A["INIT"] --> B["create"]
  B --> C["SYMBOL_LOCK_BUILT"]
  C --> D["SYMBOL_LOCK_ANNOUNCED"]
  D --> E{"watch Symbol lock"}

  E -->|confirmed| F["SYMBOL_LOCK_CONFIRMED"]
  E -->|expired| X["SYMBOL_EXPIRED"]

  F --> G["evm-lock"]
  G --> H["EVM_HTLC_PREPARED"]
  H --> I["EVM_HTLC_LOCKED"]
  I --> J{"watch EVM lock"}

  J -->|confirmed| K["EVM_HTLC_CONFIRMED"]
  J -->|pending| J

  K --> L{"Alice claims?"}
  L -->|yes| M["evm-claim"]
  M --> N["EVM_CLAIM_BROADCAST"]
  N --> O{"watch EVM claim"}
  O -->|confirmed| P["EVM_CLAIM_CONFIRMED"]
  O -->|pending| O

  P --> Q["symbol-proof"]
  Q --> R["SYMBOL_PROOF_ANNOUNCED"]
  R --> S{"watch Symbol proof"}
  S -->|confirmed| T["SYMBOL_PROOF_CONFIRMED"]
  T --> U["COMPLETED"]
  S -->|pending| S

  L -->|no, refund time passed| V["evm-refund"]
  V --> W["EVM_REFUND_BROADCAST"]
  W --> Y{"watch EVM refund"}
  Y -->|confirmed| Z["EVM_REFUND_CONFIRMED"]
  Y -->|pending| Y
```

Failure terminals:

- `EVM_REFUND_CONFIRMED`
- `SYMBOL_EXPIRED`
- `FAILED`

## Contract Assumption

The EVM side assumes a predeployed HTLC contract exposing:

- `lock(bytes32,address,address,bytes32,uint256,uint256)`
- `claim(bytes32,bytes32)`
- `refund(bytes32)`

If that assumption is false, adapt the ABI and client first. Do not pretend the system is interoperable.

Reference contract:

- [`contracts/PolygonJpycHtlc.sol`](/Users/utsu/local-repository/symbol-polygon-jpyc-cross-chain-swap/contracts/PolygonJpycHtlc.sol)

## Files That Matter

- [`src/app/create-swap.ts`](/Users/utsu/local-repository/symbol-polygon-jpyc-cross-chain-swap/src/app/create-swap.ts)
- [`src/app/run-watchers.ts`](/Users/utsu/local-repository/symbol-polygon-jpyc-cross-chain-swap/src/app/run-watchers.ts)
- [`src/evm/client.ts`](/Users/utsu/local-repository/symbol-polygon-jpyc-cross-chain-swap/src/evm/client.ts)
- [`src/symbol/symbol-secret-lock.ts`](/Users/utsu/local-repository/symbol-polygon-jpyc-cross-chain-swap/src/symbol/symbol-secret-lock.ts)
- [`src/symbol/symbol-secret-proof.ts`](/Users/utsu/local-repository/symbol-polygon-jpyc-cross-chain-swap/src/symbol/symbol-secret-proof.ts)
- [`contracts/PolygonJpycHtlc.sol`](/Users/utsu/local-repository/symbol-polygon-jpyc-cross-chain-swap/contracts/PolygonJpycHtlc.sol)

## Security Notes

- Private keys are command-scope environment inputs. They are not persisted in swap records.
- `proofHex` is scrubbed on terminal states.
- EVM finality is operator-configured through `EVM_MIN_CONFIRMATIONS` and must not go below 7 blocks for this Polygon-targeted coordinator.
- Symbol rollback safety is operator-configured through `SYMBOL_MAX_ROLLBACK_BLOCKS`, and `SYMBOL_MIN_CONFIRMATIONS` must be at least `max(1, SYMBOL_MAX_ROLLBACK_BLOCKS)`.
- ERC20 allowance is validated before broadcast.
- HTLC bytecode is verified against a committed expected runtime hash before EVM mutation commands broadcast.

Those are real gaps, not paperwork.
