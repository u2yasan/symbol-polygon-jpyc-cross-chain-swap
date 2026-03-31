import { Hash256 } from 'symbol-sdk';
import { Address, SymbolFacade, descriptors, models } from 'symbol-sdk/symbol';

import {
  announceBuiltSymbolTransaction,
  buildAndSignSymbolTransaction,
  type SignedSymbolTransaction,
  createSymbolFacade,
  type SymbolTransactionBuildParams,
} from './symbol-client.js';
import { validateSecretHashHex } from './symbol-encoder.js';

export interface BuildSecretLockParams extends SymbolTransactionBuildParams {
  recipientAddress: string;
  mosaicIdHex: string;
  amountRelative: string;
  durationBlocks: number;
  secretHashHex: string;
}

export interface BuiltSecretLockTransaction extends SignedSymbolTransaction {
  facade: SymbolFacade;
}

export function buildSecretLockTransaction(params: BuildSecretLockParams): BuiltSecretLockTransaction {
  const facade = createSymbolFacade(params);
  const signed = buildAndSignSymbolTransaction(params, () =>
    new descriptors.SecretLockTransactionV1Descriptor(
      new Address(params.recipientAddress),
      new Hash256(validateSecretHashHex(params.secretHashHex)),
      new descriptors.UnresolvedMosaicDescriptor(
        new models.UnresolvedMosaicId(BigInt(`0x${params.mosaicIdHex}`)),
        new models.Amount(BigInt(params.amountRelative)),
      ),
      new models.BlockDuration(BigInt(params.durationBlocks)),
      models.LockHashAlgorithm.HASH_256,
    ),
  );
  return {
    ...signed,
    facade,
  };
}

export async function announceSecretLockTransaction(params: BuildSecretLockParams): Promise<SignedSymbolTransaction> {
  return announceBuiltSymbolTransaction(params, () =>
    new descriptors.SecretLockTransactionV1Descriptor(
      new Address(params.recipientAddress),
      new Hash256(validateSecretHashHex(params.secretHashHex)),
      new descriptors.UnresolvedMosaicDescriptor(
        new models.UnresolvedMosaicId(BigInt(`0x${params.mosaicIdHex}`)),
        new models.Amount(BigInt(params.amountRelative)),
      ),
      new models.BlockDuration(BigInt(params.durationBlocks)),
      models.LockHashAlgorithm.HASH_256,
    ),
  );
}
