import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Contract, Interface } from 'ethers';

import type { CreateSwapEnv } from '../src/config/env.js';
import { RetryableSwapError, ValidationError } from '../src/domain/errors.js';
import type {
  EvmClaimParams,
  EvmLockPrerequisiteStatus,
  EvmLockPrerequisites,
  EvmLockParams,
  EvmRefundParams,
  EvmTransactionGasPrerequisites,
  EvmTransactionGasStatus,
} from '../src/evm/client.js';
import { htlcAbi } from '../src/evm/htlc-abi.js';
import { EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH, getBytecodeHash } from '../src/evm/htlc-bytecode.js';
import { SystemClock } from '../src/infra/clock.js';
import { FileLocalProofStore } from '../src/infra/fs-local-proof-store.js';
import { FileSwapStore } from '../src/infra/fs-store.js';
import type { SignedSymbolTransaction } from '../src/symbol/symbol-client.js';
import type { SymbolWatcherClient } from '../src/symbol/symbol-watcher.js';

export const SYMBOL_LOCK_TX_HASH = '1'.repeat(64);
export const SYMBOL_PROOF_TX_HASH = '2'.repeat(64);
export const ALICE_SYMBOL_PRIVATE_KEY = 'a'.repeat(64);
export const BOB_SYMBOL_PRIVATE_KEY = 'b'.repeat(64);
export const BOB_SYMBOL_ADDRESS = 'TBLYH55IHPS7PK3MXX56PIVCB2FLQ6Y4U6JQCJY';
export const SYMBOL_GENERATION_HASH = 'A'.repeat(64);
export const SYMBOL_NODE_URL = 'http://localhost:3000';
export const SYMBOL_NETWORK_TYPE = 152;
export const SYMBOL_EPOCH_ADJUSTMENT = 1;
export const ERC20_AMOUNT = '500000000000000000';
export const SYMBOL_AMOUNT = '1000000';
export const ALICE_EVM_PRIVATE_KEY = `0x${'11'.repeat(32)}`;
export const BOB_EVM_PRIVATE_KEY = `0x${'22'.repeat(32)}`;

const erc20ReadAbi = [
  'function allowance(address owner,address spender) view returns (uint256)',
  'function balanceOf(address owner) view returns (uint256)',
  'function approve(address spender,uint256 amount) returns (bool)',
] as const;

const htlcInterface = new Interface(htlcAbi);

interface ProviderLike {
  getCode(address: string): Promise<string>;
  getBalance(address: string): Promise<bigint>;
  getFeeData(): Promise<{ gasPrice?: bigint | null; maxFeePerGas?: bigint | null }>;
  getBlock(tag: string): Promise<{ timestamp: number | string } | null>;
  getBlockNumber(): Promise<number>;
  getTransaction(txHash: string): Promise<{ data?: string; value: bigint } | null>;
  getTransactionReceipt(txHash: string): Promise<{ blockNumber?: number } | null>;
  getNetwork(): Promise<{ chainId: bigint | number }>;
  send(method: string, params: unknown[]): Promise<unknown>;
}

interface SignerLike {
  address: string;
}

export class FakeSymbolWatcher implements SymbolWatcherClient {
  private readonly confirmations = new Map<string, number>();
  private chainHeight = 1;

  public confirm(hash: string, height: number): void {
    this.confirmations.set(hash, height);
    if (this.chainHeight < height) {
      this.chainHeight = height;
    }
  }

  public setChainHeight(height: number): void {
    this.chainHeight = height;
  }

  public async getConfirmedTransaction(hash: string): Promise<{ confirmed: boolean; height?: number }> {
    const height = this.confirmations.get(hash);
    return height === undefined ? { confirmed: false } : { confirmed: true, height };
  }

  public async getChainHeight(): Promise<number> {
    return this.chainHeight;
  }
}

export function createLocalProofStore(dataDir: string): FileLocalProofStore {
  return new FileLocalProofStore(dataDir);
}

export class LocalE2eEvmClient {
  private readonly erc20Interface = new Interface(erc20ReadAbi);

  public constructor(
    private readonly provider: ProviderLike,
    private readonly contractAddress: string,
    private readonly signerByPrivateKey: Map<string, SignerLike>,
  ) {}

  public async assertExpectedContractBytecode() {
    const deployedBytecode = await this.provider.getCode(this.contractAddress);
    if (deployedBytecode === '0x') {
      throw new ValidationError(`No contract bytecode found at configured HTLC address ${this.contractAddress}`);
    }

    const actualBytecodeHash = getBytecodeHash(deployedBytecode);
    if (actualBytecodeHash !== EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH) {
      throw new ValidationError(
        `Configured HTLC bytecode mismatch: address=${this.contractAddress} actual=${actualBytecodeHash} expected=${EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH}`,
      );
    }

    return {
      contractAddress: this.contractAddress,
      actualBytecodeHash,
      expectedBytecodeHash: EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH,
      matches: true,
    };
  }

  public async getSignerAddress(privateKey: string): Promise<string> {
    return this.requireSigner(privateKey).address.toLowerCase();
  }

  public async getLockPrerequisiteStatus(
    params: EvmLockPrerequisites & Pick<EvmLockParams, 'signerPrivateKey' | 'swapIdHex' | 'receiverAddress' | 'secretHashHex' | 'refundTimestamp'>,
  ): Promise<EvmLockPrerequisiteStatus> {
    const signer = this.requireSigner(params.signerPrivateKey);
    const token = new Contract(params.tokenAddress, this.erc20Interface, signer);
    const contract = new Contract(this.contractAddress, htlcInterface, signer);
    const [allowance, balance, nativeBalance, gasPrice] = await Promise.all([
      token.allowance(params.ownerAddress, params.spenderAddress),
      token.balanceOf(params.ownerAddress),
      this.provider.getBalance(params.ownerAddress),
      this.getGasPriceWei(),
    ]);
    const requiredAmount = BigInt(params.amount);

    if (allowance < requiredAmount || balance < requiredAmount) {
      return {
        ownerAddress: params.ownerAddress,
        tokenAddress: params.tokenAddress,
        spenderAddress: params.spenderAddress,
        amount: params.amount,
        allowance: allowance.toString(),
        balance: balance.toString(),
        nativeBalanceWei: nativeBalance.toString(),
        estimatedGasLimit: '0',
        estimatedGasPriceWei: gasPrice.toString(),
        estimatedGasCostWei: '0',
        hasEnoughAllowance: allowance >= requiredAmount,
        hasEnoughBalance: balance >= requiredAmount,
        hasEnoughNativeGas: true,
      };
    }

    const estimatedGasLimit = await contract.lock.estimateGas(
      params.swapIdHex,
      params.tokenAddress,
      params.receiverAddress,
      `0x${params.secretHashHex}`,
      BigInt(params.amount),
      BigInt(params.refundTimestamp),
    );
    const estimatedGasCostWei = estimatedGasLimit * gasPrice;

    return {
      ownerAddress: params.ownerAddress,
      tokenAddress: params.tokenAddress,
      spenderAddress: params.spenderAddress,
      amount: params.amount,
      allowance: allowance.toString(),
      balance: balance.toString(),
      nativeBalanceWei: nativeBalance.toString(),
      estimatedGasLimit: estimatedGasLimit.toString(),
      estimatedGasPriceWei: gasPrice.toString(),
      estimatedGasCostWei: estimatedGasCostWei.toString(),
      hasEnoughAllowance: allowance >= requiredAmount,
      hasEnoughBalance: balance >= requiredAmount,
      hasEnoughNativeGas: nativeBalance >= estimatedGasCostWei,
    };
  }

  public async getClaimPrerequisiteStatus(
    params: EvmTransactionGasPrerequisites & Pick<EvmClaimParams, 'swapIdHex' | 'proofHex'>,
  ): Promise<EvmTransactionGasStatus> {
    const signer = this.requireSigner(params.signerPrivateKey);
    const contract = new Contract(this.contractAddress, htlcInterface, signer);
    return this.getGasStatus(
      params.ownerAddress,
      contract.claim.estimateGas(params.swapIdHex, `0x${params.proofHex}`),
    );
  }

  public async getRefundPrerequisiteStatus(
    params: EvmTransactionGasPrerequisites & Pick<EvmRefundParams, 'swapIdHex'>,
  ): Promise<EvmTransactionGasStatus> {
    const signer = this.requireSigner(params.signerPrivateKey);
    const contract = new Contract(this.contractAddress, htlcInterface, signer);
    return this.getGasStatus(params.ownerAddress, contract.refund.estimateGas(params.swapIdHex));
  }

  public async lock(params: EvmLockParams): Promise<string> {
    const signer = this.requireSigner(params.signerPrivateKey);
    const contract = new Contract(this.contractAddress, htlcInterface, signer);
    const transaction = await contract.lock(
      params.swapIdHex,
      params.tokenAddress,
      params.receiverAddress,
      `0x${params.secretHashHex}`,
      BigInt(params.amount),
      BigInt(params.refundTimestamp),
    );
    return transaction.hash;
  }

  public async claim(params: EvmClaimParams): Promise<string> {
    const signer = this.requireSigner(params.signerPrivateKey);
    const contract = new Contract(this.contractAddress, htlcInterface, signer);
    const transaction = await contract.claim(params.swapIdHex, `0x${params.proofHex}`);
    return transaction.hash;
  }

  public async refund(params: EvmRefundParams): Promise<string> {
    const signer = this.requireSigner(params.signerPrivateKey);
    const contract = new Contract(this.contractAddress, htlcInterface, signer);
    const transaction = await contract.refund(params.swapIdHex);
    return transaction.hash;
  }

  public async isTransactionConfirmed(txHash: string, minConfirmations: number): Promise<{ confirmed: boolean; blockNumber?: number }> {
    const receipt = await this.provider.getTransactionReceipt(txHash);
    if (!receipt?.blockNumber) {
      return { confirmed: false };
    }

    const currentBlock = await this.provider.getBlockNumber();
    if (currentBlock < receipt.blockNumber) {
      throw new RetryableSwapError(
        'EVM_CONFIRMATION_HEIGHT_INCONSISTENT',
        `EVM confirmation check saw current block ${currentBlock} below receipt block ${receipt.blockNumber} for ${txHash}`,
      );
    }

    const confirmations = currentBlock - receipt.blockNumber + 1;
    return confirmations >= minConfirmations
      ? { confirmed: true, blockNumber: receipt.blockNumber }
      : { confirmed: false, blockNumber: receipt.blockNumber };
  }

  public async getCurrentTimestamp(): Promise<number> {
    const block = await this.provider.getBlock('latest');
    if (!block) {
      throw new RetryableSwapError('EVM_BLOCK_UNAVAILABLE', 'Latest EVM block is unavailable');
    }

    return Number(block.timestamp);
  }

  public async extractProofFromClaimTransaction(txHash: string): Promise<string> {
    const transaction = await this.provider.getTransaction(txHash);
    if (!transaction?.data) {
      throw new RetryableSwapError('EVM_CLAIM_NOT_FOUND', `Claim transaction not found: ${txHash}`);
    }

    const parsed = htlcInterface.parseTransaction({
      data: transaction.data,
      value: transaction.value,
    });
    if (!parsed || parsed.name !== 'claim') {
      throw new ValidationError(`Transaction ${txHash} is not an HTLC claim call`);
    }

    const secret = parsed.args[1];
    return String(secret).replace(/^0x/, '').toLowerCase();
  }

  private requireSigner(privateKey: string): SignerLike {
    const signer = this.signerByPrivateKey.get(privateKey);
    if (!signer) {
      throw new ValidationError(`Unknown local signer private key mapping for E2E flow: ${privateKey}`);
    }

    return signer;
  }

  private async getGasPriceWei(): Promise<bigint> {
    const feeData = await this.provider.getFeeData();
    const gasPrice = feeData.gasPrice ?? feeData.maxFeePerGas;
    if (gasPrice === null || gasPrice === undefined) {
      throw new RetryableSwapError('EVM_FEE_UNAVAILABLE', 'Unable to determine EVM gas price for transaction');
    }

    return gasPrice;
  }

  private async getGasStatus(ownerAddress: string, gasEstimatePromise: Promise<bigint>): Promise<EvmTransactionGasStatus> {
    const [nativeBalance, estimatedGasLimit, feeData] = await Promise.all([
      this.provider.getBalance(ownerAddress),
      gasEstimatePromise,
      this.provider.getFeeData(),
    ]);
    const gasPrice = feeData.gasPrice ?? feeData.maxFeePerGas;
    if (gasPrice === null || gasPrice === undefined) {
      throw new RetryableSwapError('EVM_FEE_UNAVAILABLE', 'Unable to determine EVM gas price for transaction');
    }
    const estimatedGasCostWei = estimatedGasLimit * gasPrice;

    return {
      ownerAddress,
      nativeBalanceWei: nativeBalance.toString(),
      estimatedGasLimit: estimatedGasLimit.toString(),
      estimatedGasPriceWei: gasPrice.toString(),
      estimatedGasCostWei: estimatedGasCostWei.toString(),
      hasEnoughNativeGas: nativeBalance >= estimatedGasCostWei,
    };
  }
}

export async function setupLocalE2eContext(ethers: {
  getSigners(): Promise<Array<SignerLike>>;
  deployContract(name: string): Promise<{
    waitForDeployment(): Promise<void>;
    getAddress(): Promise<string>;
    mint(to: string, amount: bigint): Promise<{ wait(): Promise<void> }>;
    balanceOf(owner: string): Promise<bigint>;
  }>;
  provider: ProviderLike;
}): Promise<{
  tempDir: string;
  cleanup(): Promise<void>;
  clock: SystemClock;
  store: FileSwapStore;
  symbolWatcher: FakeSymbolWatcher;
  evmClient: LocalE2eEvmClient;
  env: CreateSwapEnv;
  alice: SignerLike;
  bob: SignerLike;
  deployer: SignerLike;
  token: {
    getAddress(): Promise<string>;
    balanceOf(owner: string): Promise<bigint>;
  };
  htlcAddress: string;
}> {
  const [deployer, bob, alice] = await ethers.getSigners();
  assert.ok(deployer && bob && alice, 'At least three local signers are required');

  const tempDir = await mkdtemp(join(tmpdir(), 'symbol-polygon-e2e-'));
  const clock = new SystemClock();
  const store = new FileSwapStore(tempDir);
  const symbolWatcher = new FakeSymbolWatcher();

  const token = await ethers.deployContract('MockErc20');
  await token.waitForDeployment();
  const tokenAddress = (await token.getAddress()).toLowerCase();

  const htlc = await ethers.deployContract('PolygonJpycHtlc');
  await htlc.waitForDeployment();
  const htlcAddress = (await htlc.getAddress()).toLowerCase();

  await (await token.mint(bob.address, BigInt(ERC20_AMOUNT))).wait();
  const bobToken = new Contract(tokenAddress, new Interface(erc20ReadAbi), bob);
  await (await bobToken.approve(htlcAddress, BigInt(ERC20_AMOUNT))).wait();

  const signerByPrivateKey = new Map<string, SignerLike>([
    [ALICE_EVM_PRIVATE_KEY, alice],
    [BOB_EVM_PRIVATE_KEY, bob],
  ]);
  const evmClient = new LocalE2eEvmClient(ethers.provider, htlcAddress, signerByPrivateKey);
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  const env: CreateSwapEnv = {
    SYMBOL_NODE_URL,
    SYMBOL_GENERATION_HASH,
    SYMBOL_EPOCH_ADJUSTMENT,
    SYMBOL_NETWORK_TYPE,
    BOB_SYMBOL_ADDRESS,
    EVM_RPC_URL: 'http://127.0.0.1:8545',
    EVM_CHAIN_ID: chainId,
    EVM_HTLC_CONTRACT_ADDRESS: htlcAddress,
    EVM_ERC20_TOKEN_ADDRESS: tokenAddress,
    ALICE_EVM_ADDRESS: alice.address.toLowerCase(),
    BOB_EVM_ADDRESS: bob.address.toLowerCase(),
    EVM_MIN_CONFIRMATIONS: 7,
    SYMBOL_MIN_CONFIRMATIONS: 40,
    SYMBOL_MAX_ROLLBACK_BLOCKS: 40,
    CREATE_REQUIRE_HTLC_VERIFICATION: false,
    SWAP_DATA_DIR: tempDir,
  };

  return {
    tempDir,
    cleanup: async () => rm(tempDir, { recursive: true, force: true }),
    clock,
    store,
    symbolWatcher,
    evmClient,
    env,
    alice,
    bob,
    deployer,
    token,
    htlcAddress,
  };
}

export function createSignedSymbolTx(hash: string): SignedSymbolTransaction {
  return {
    payload: '00',
    hash,
  };
}
