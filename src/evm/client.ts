import { Contract, Interface, JsonRpcProvider, Wallet } from 'ethers';
import { RetryableSwapError, ValidationError } from '../domain/errors.js';
import { htlcAbi } from './htlc-abi.js';
import { EXPECTED_ETC_ERC20_HTLC_RUNTIME_BYTECODE_HASH, getBytecodeHash } from './htlc-bytecode.js';

export interface EvmChainConfig {
  rpcUrl: string;
  chainId: number;
  contractAddress: string;
}

export interface EvmLockParams extends EvmChainConfig {
  signerPrivateKey: string;
  swapIdHex: string;
  tokenAddress: string;
  receiverAddress: string;
  secretHashHex: string;
  amount: string;
  refundTimestamp: number;
}

export interface EvmClaimParams extends EvmChainConfig {
  signerPrivateKey: string;
  swapIdHex: string;
  secretHex: string;
}

export interface EvmRefundParams extends EvmChainConfig {
  signerPrivateKey: string;
  swapIdHex: string;
}

export interface EvmWatcherClient {
  isTransactionConfirmed(txHash: string, minConfirmations: number): Promise<{ confirmed: boolean; blockNumber?: number }>;
  getCurrentTimestamp(): Promise<number>;
  extractSecretFromClaimTransaction(txHash: string): Promise<string>;
}

export interface EvmContractBytecodeStatus {
  contractAddress: string;
  actualBytecodeHash: string;
  expectedBytecodeHash: string;
  matches: boolean;
}

export interface EvmLockPrerequisites {
  ownerAddress: string;
  tokenAddress: string;
  spenderAddress: string;
  amount: string;
}

export interface EvmLockPrerequisiteStatus {
  ownerAddress: string;
  tokenAddress: string;
  spenderAddress: string;
  amount: string;
  allowance: string;
  balance: string;
  nativeBalanceWei: string;
  estimatedGasLimit: string;
  estimatedGasPriceWei: string;
  estimatedGasCostWei: string;
  hasEnoughAllowance: boolean;
  hasEnoughBalance: boolean;
  hasEnoughNativeGas: boolean;
}

export interface EvmTransactionGasPrerequisites {
  ownerAddress: string;
  signerPrivateKey: string;
}

export interface EvmTransactionGasStatus {
  ownerAddress: string;
  nativeBalanceWei: string;
  estimatedGasLimit: string;
  estimatedGasPriceWei: string;
  estimatedGasCostWei: string;
  hasEnoughNativeGas: boolean;
}

export class EvmHtlcClient implements EvmWatcherClient {
  private readonly provider: JsonRpcProvider;
  private readonly contractInterface = new Interface(htlcAbi);
  private readonly erc20Interface = new Interface([
    'function allowance(address owner,address spender) view returns (uint256)',
    'function balanceOf(address account) view returns (uint256)',
  ]);

  public constructor(
    private readonly config: EvmChainConfig,
  ) {
    this.provider = new JsonRpcProvider(config.rpcUrl, config.chainId, { staticNetwork: true });
  }

  public async lock(params: EvmLockParams): Promise<string> {
    const contract = await this.createWriteContract(params.signerPrivateKey);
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
    const contract = await this.createWriteContract(params.signerPrivateKey);
    const transaction = await contract.claim(params.swapIdHex, `0x${params.secretHex}`);
    return transaction.hash;
  }

  public async refund(params: EvmRefundParams): Promise<string> {
    const contract = await this.createWriteContract(params.signerPrivateKey);
    const transaction = await contract.refund(params.swapIdHex);
    return transaction.hash;
  }

  public async isTransactionConfirmed(txHash: string, minConfirmations: number): Promise<{ confirmed: boolean; blockNumber?: number }> {
    try {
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
    } catch (error) {
      if (error instanceof RetryableSwapError) {
        throw error;
      }

      throw new RetryableSwapError(
        'EVM_CONFIRMATION_CHECK_UNAVAILABLE',
        `Unable to check EVM transaction confirmation for ${txHash}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  public async getCurrentTimestamp(): Promise<number> {
    const block = await this.provider.getBlock('latest');
    if (!block) {
      throw new RetryableSwapError('EVM_BLOCK_UNAVAILABLE', 'Latest EVM block is unavailable');
    }

    const timestamp = Number(block.timestamp);
    if (!Number.isInteger(timestamp) || timestamp < 0) {
      throw new RetryableSwapError('EVM_BLOCK_TIMESTAMP_INVALID', `Latest EVM block has invalid timestamp: ${String(block.timestamp)}`);
    }

    return timestamp;
  }

  public async extractSecretFromClaimTransaction(txHash: string): Promise<string> {
    let transaction;
    try {
      transaction = await this.provider.getTransaction(txHash);
    } catch (error) {
      throw new RetryableSwapError(
        'EVM_CLAIM_READ_UNAVAILABLE',
        `Unable to read claim transaction ${txHash}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    if (!transaction?.data) {
      throw new RetryableSwapError('EVM_CLAIM_NOT_FOUND', `Claim transaction not found: ${txHash}`);
    }

    const parsed = this.contractInterface.parseTransaction({
      data: transaction.data,
      value: transaction.value,
    });
    if (!parsed || parsed.name !== 'claim') {
      throw new ValidationError(`Transaction ${txHash} is not an HTLC claim call`);
    }

    const secret = parsed.args[1];
    const value = typeof secret === 'string' ? secret : String(secret);
    return value.replace(/^0x/, '').toLowerCase();
  }

  public async assertExpectedContractBytecode(): Promise<EvmContractBytecodeStatus> {
    const deployedBytecode = await this.provider.getCode(this.config.contractAddress);
    if (deployedBytecode === '0x') {
      throw new ValidationError(`No contract bytecode found at configured HTLC address ${this.config.contractAddress}`);
    }

    const actualBytecodeHash = getBytecodeHash(deployedBytecode);
    const status = {
      contractAddress: this.config.contractAddress,
      actualBytecodeHash,
      expectedBytecodeHash: EXPECTED_ETC_ERC20_HTLC_RUNTIME_BYTECODE_HASH,
      matches: actualBytecodeHash === EXPECTED_ETC_ERC20_HTLC_RUNTIME_BYTECODE_HASH,
    };

    if (!status.matches) {
      throw new ValidationError(
        `Configured HTLC bytecode mismatch: address=${status.contractAddress} actual=${status.actualBytecodeHash} expected=${status.expectedBytecodeHash}`,
      );
    }

    return status;
  }

  public async getLockPrerequisiteStatus(
    params: EvmLockPrerequisites & Pick<EvmLockParams, 'signerPrivateKey' | 'swapIdHex' | 'receiverAddress' | 'secretHashHex' | 'refundTimestamp'>,
  ): Promise<EvmLockPrerequisiteStatus> {
    const signer = await this.createSigner(params.signerPrivateKey);
    const token = new Contract(params.tokenAddress, this.erc20Interface, this.provider);
    const writeContract = new Contract(this.config.contractAddress, htlcAbi, signer);
    const [allowance, balance, nativeBalance, feeData] = await Promise.all([
      token.allowance(params.ownerAddress, params.spenderAddress) as Promise<bigint>,
      token.balanceOf(params.ownerAddress) as Promise<bigint>,
      this.provider.getBalance(params.ownerAddress),
      this.provider.getFeeData(),
    ]);
    const requiredAmount = BigInt(params.amount);
    const gasPrice = feeData.gasPrice ?? feeData.maxFeePerGas;
    if (gasPrice === null) {
      throw new RetryableSwapError('EVM_FEE_UNAVAILABLE', 'Unable to determine EVM gas price for transaction');
    }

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
        hasEnoughNativeGas: nativeBalance >= 0n,
      };
    }

    const estimatedGasLimit = await writeContract.lock.estimateGas(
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
    params: EvmTransactionGasPrerequisites & Pick<EvmClaimParams, 'swapIdHex' | 'secretHex'>,
  ): Promise<EvmTransactionGasStatus> {
    const signer = await this.createSigner(params.signerPrivateKey);
    const writeContract = new Contract(this.config.contractAddress, htlcAbi, signer);
    return this.getGasStatus(
      params.ownerAddress,
      writeContract.claim.estimateGas(params.swapIdHex, `0x${params.secretHex}`),
    );
  }

  public async getRefundPrerequisiteStatus(
    params: EvmTransactionGasPrerequisites & Pick<EvmRefundParams, 'swapIdHex'>,
  ): Promise<EvmTransactionGasStatus> {
    const signer = await this.createSigner(params.signerPrivateKey);
    const writeContract = new Contract(this.config.contractAddress, htlcAbi, signer);
    return this.getGasStatus(
      params.ownerAddress,
      writeContract.refund.estimateGas(params.swapIdHex),
    );
  }

  public async getSignerAddress(privateKey: string): Promise<string> {
    const signer = await this.createSigner(privateKey);
    return signer.address;
  }

  private async createWriteContract(privateKey: string): Promise<Contract> {
    const signer = await this.createSigner(privateKey);
    return new Contract(this.config.contractAddress, htlcAbi, signer);
  }

  private async getGasStatus(ownerAddress: string, gasEstimatePromise: Promise<bigint>): Promise<EvmTransactionGasStatus> {
    const [nativeBalance, estimatedGasLimit, feeData] = await Promise.all([
      this.provider.getBalance(ownerAddress),
      gasEstimatePromise,
      this.provider.getFeeData(),
    ]);
    const gasPrice = feeData.gasPrice ?? feeData.maxFeePerGas;
    if (gasPrice === null) {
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

  private async createSigner(privateKey: string): Promise<Wallet> {
    const network = await this.provider.getNetwork();
    if (Number(network.chainId) !== this.config.chainId) {
      throw new ValidationError(`Configured EVM chainId ${this.config.chainId} does not match RPC chainId ${network.chainId}`);
    }

    return new Wallet(privateKey, this.provider);
  }
}
