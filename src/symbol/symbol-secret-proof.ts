import { Hash256 } from 'symbol-sdk';
import { Address, descriptors, models } from 'symbol-sdk/symbol';

import {
  announceBuiltSymbolTransaction,
  buildAndSignSymbolTransaction,
  type SignedSymbolTransaction,
  type SymbolTransactionBuildParams,
} from './symbol-client.js';
import { validateProofHex, validateSecretHashHex } from './symbol-encoder.js';

export interface BuildSecretProofParams extends SymbolTransactionBuildParams {
  recipientAddress: string;
  secretHashHex: string;
  proofHex: string;
}

export function buildSecretProofTransaction(params: BuildSecretProofParams): SignedSymbolTransaction {
  return buildAndSignSymbolTransaction(params, () =>
    new descriptors.SecretProofTransactionV1Descriptor(
      new Address(params.recipientAddress),
      new Hash256(validateSecretHashHex(params.secretHashHex)),
      models.LockHashAlgorithm.HASH_256,
      validateProofHex(params.proofHex),
    ),
  );
}

export async function announceSecretProofTransaction(
  params: BuildSecretProofParams,
): Promise<SignedSymbolTransaction> {
  return announceBuiltSymbolTransaction(params, () =>
    new descriptors.SecretProofTransactionV1Descriptor(
      new Address(params.recipientAddress),
      new Hash256(validateSecretHashHex(params.secretHashHex)),
      models.LockHashAlgorithm.HASH_256,
      validateProofHex(params.proofHex),
    ),
  );
}
