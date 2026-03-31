# Symbol SDK + ETC ERC20 HTLC
# Minimal Atomic Swap Specification

## Purpose

This project implements a minimal Symbol ↔ ETC/ERC20 atomic swap coordinator in TypeScript.

It is an operator tool, not a production exchange backend.

## Core Rules

- Shared hash algorithm is `HASH256` only.
- Symbol timeout must be longer than EVM refund timeout.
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
- automated ETC devnet setup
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

- [`contracts/EtcErc20Htlc.sol`](/Users/utsu/local-repository/symbol-eth-erc20-atmic-swap/contracts/EtcErc20Htlc.sol)

## Files That Matter

- [`src/app/create-swap.ts`](/Users/utsu/local-repository/symbol-eth-erc20-atmic-swap/src/app/create-swap.ts)
- [`src/app/run-watchers.ts`](/Users/utsu/local-repository/symbol-eth-erc20-atmic-swap/src/app/run-watchers.ts)
- [`src/evm/client.ts`](/Users/utsu/local-repository/symbol-eth-erc20-atmic-swap/src/evm/client.ts)
- [`src/symbol/symbol-secret-lock.ts`](/Users/utsu/local-repository/symbol-eth-erc20-atmic-swap/src/symbol/symbol-secret-lock.ts)
- [`src/symbol/symbol-secret-proof.ts`](/Users/utsu/local-repository/symbol-eth-erc20-atmic-swap/src/symbol/symbol-secret-proof.ts)
- [`contracts/EtcErc20Htlc.sol`](/Users/utsu/local-repository/symbol-eth-erc20-atmic-swap/contracts/EtcErc20Htlc.sol)

## Security Notes

- Private keys are command-scope environment inputs. They are not persisted in swap records.
- `secretHex` is scrubbed on terminal states.
- No attempt is made to survive chain reorgs beyond simple confirmation counting.
- No attempt is made to validate ERC20 allowance before broadcast.
- No attempt is made to verify contract bytecode against an expected hash.

Those are real gaps, not paperwork.
