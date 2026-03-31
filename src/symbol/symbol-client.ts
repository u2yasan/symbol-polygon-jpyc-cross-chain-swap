import axios, { type AxiosInstance } from 'axios';
import { Hash256, PrivateKey } from 'symbol-sdk';
import { Network, SymbolFacade, models } from 'symbol-sdk/symbol';

export interface SymbolChainConfig {
  nodeUrl: string;
  networkType: number;
  generationHash: string;
  epochAdjustment: number;
}

export interface SymbolAccountConfig extends SymbolChainConfig {
  privateKey: string;
}

export interface SignedSymbolTransaction {
  payload: string;
  hash: string;
}

export interface SymbolTransactionBuildParams extends SymbolAccountConfig {
  feeMultiplier?: number;
  deadlineSeconds?: number;
}

export function createSymbolNetwork(config: SymbolChainConfig): Network {
  const name = config.networkType === 152 ? 'testnet' : config.networkType === 104 ? 'mainnet' : `custom-${config.networkType}`;
  return new Network(
    name,
    config.networkType,
    new Date(config.epochAdjustment * 1000),
    new Hash256(config.generationHash),
  );
}

export function createSymbolFacade(config: SymbolChainConfig): SymbolFacade {
  return new SymbolFacade(createSymbolNetwork(config));
}

export function createSymbolAccount(config: SymbolAccountConfig) {
  const facade = createSymbolFacade(config);
  return facade.createAccount(new PrivateKey(config.privateKey));
}

export function signSymbolTransaction(
  facade: SymbolFacade,
  privateKeyHex: string,
  transaction: models.Transaction,
): SignedSymbolTransaction {
  const account = facade.createAccount(new PrivateKey(privateKeyHex));
  const signature = account.signTransaction(transaction);
  transaction.signature = new models.Signature(signature.bytes);

  return {
    payload: JSON.parse(facade.transactionFactory.static.attachSignature(transaction, signature)).payload,
    hash: facade.hashTransaction(transaction).toString(),
  };
}

export function buildAndSignSymbolTransaction(
  params: SymbolTransactionBuildParams,
  descriptorBuilder: (facade: SymbolFacade, account: ReturnType<SymbolFacade['createAccount']>) => object,
): SignedSymbolTransaction {
  const facade = createSymbolFacade(params);
  const account = facade.createAccount(new PrivateKey(params.privateKey));
  const descriptor = descriptorBuilder(facade, account);
  const transaction = facade.createTransactionFromTypedDescriptor(
    descriptor,
    account.publicKey,
    params.feeMultiplier ?? 100,
    params.deadlineSeconds ?? 2 * 60 * 60,
  );

  return signSymbolTransaction(facade, params.privateKey, transaction);
}

export async function announceBuiltSymbolTransaction(
  params: SymbolTransactionBuildParams,
  descriptorBuilder: (facade: SymbolFacade, account: ReturnType<SymbolFacade['createAccount']>) => object,
): Promise<SignedSymbolTransaction> {
  const signed = buildAndSignSymbolTransaction(params, descriptorBuilder);
  await announceSymbolTransaction(params.nodeUrl, signed.payload);
  return signed;
}

export async function announceSymbolTransaction(
  nodeUrl: string,
  payload: string,
  httpClient: AxiosInstance = axios.create(),
): Promise<void> {
  await httpClient.put(
    joinNodeUrl(nodeUrl, '/transactions'),
    { payload },
    {
      headers: {
        'Content-Type': 'application/json',
      },
    },
  );
}

function joinNodeUrl(baseUrl: string, path: string): string {
  const normalized = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  return `${normalized}${path}`;
}
