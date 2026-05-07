import { network } from 'hardhat';
import { Interface } from 'ethers';
import {
  EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH,
  getBytecodeHash,
} from '../src/evm/htlc-bytecode.js';
import {
  createPreflightWarnings,
  createPreflightWarning,
  PREFLIGHT_WARNING_CODES,
  type PreflightWarning,
} from '../src/preflight/warning-codes.js';
import { writeJsonWithEnv } from './output-helpers.js';

const erc20Abi = [
  'function approve(address spender,uint256 amount) returns (bool)',
  'function allowance(address owner,address spender) view returns (uint256)',
  'function balanceOf(address account) view returns (uint256)',
  'function totalSupply() view returns (uint256)',
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
] as const;

const connection = await network.connect();
const { ethers } = connection;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.amount) {
    throw new Error('Missing approval amount. Pass --amount in token base units');
  }

  const [operator] = await ethers.getSigners();
  if (!operator) {
    throw new Error('No signer account is available for the selected network');
  }

  const tokenAddress = await resolveTokenAddress(args, operator.address, args.amount);
  const providerNetwork = await ethers.provider.getNetwork();
  const [operatorNativeBalanceBeforeWei, feeData] = await Promise.all([
    ethers.provider.getBalance(operator.address),
    ethers.provider.getFeeData(),
  ]);
  const gasPrice = feeData.gasPrice ?? feeData.maxFeePerGas;
  if (gasPrice === null) {
    throw new Error('Unable to determine EVM gas price for preflight operations');
  }

  const contract = await ethers.deployContract('PolygonJpycHtlc');
  const deploymentTx = contract.deploymentTransaction();
  if (!deploymentTx) {
    throw new Error('HTLC deployment transaction is unavailable');
  }
  const deploymentGasEstimate = await ethers.provider.estimateGas({
    from: operator.address,
    data: deploymentTx.data,
  });
  await contract.waitForDeployment();
  const contractAddress = await contract.getAddress();
  const deploymentReceipt = await deploymentTx.wait();
  if (!deploymentReceipt) {
    throw new Error('HTLC deployment receipt is unavailable');
  }

  const runtimeBytecode = await ethers.provider.getCode(contractAddress);
  if (runtimeBytecode === '0x') {
    throw new Error(`No contract bytecode found after deployment at ${contractAddress}`);
  }

  const actualBytecodeHash = getBytecodeHash(runtimeBytecode);
  const bytecodeMatches = actualBytecodeHash === EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH;
  if (!bytecodeMatches) {
    throw new Error(
      `Configured HTLC bytecode mismatch: address=${contractAddress} actual=${actualBytecodeHash} expected=${EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH}`,
    );
  }

  const token = new ethers.Contract(tokenAddress, new Interface(erc20Abi), operator);
  const requiredAmount = BigInt(args.amount);
  const [allowanceBefore, balanceBefore, tokenTotalSupply] = await Promise.all([
    token.allowance(operator.address, contractAddress) as Promise<bigint>,
    token.balanceOf(operator.address) as Promise<bigint>,
    token.totalSupply() as Promise<bigint>,
  ]);
  const metadata = await readTokenMetadata(token, args.strictTokenMetadata);
  if (balanceBefore < requiredAmount) {
    throw new Error(
      `Insufficient ERC20 balance for approval target: required=${args.amount} balance=${balanceBefore.toString()}`,
    );
  }
  const ownerBalanceShareBps = tokenTotalSupply === 0n
    ? '0'
    : ((balanceBefore * 10000n) / tokenTotalSupply).toString();
  const ownerBalanceShareWarnThresholdBps = BigInt(args.ownerBalanceShareWarnThresholdBps ?? '9000');
  const ownerBalanceShareWarning = BigInt(ownerBalanceShareBps) >= ownerBalanceShareWarnThresholdBps;
  const warnings: PreflightWarning[] = [
    ...metadata.warnings,
    ...createPreflightWarnings([
      {
        code: PREFLIGHT_WARNING_CODES.OWNER_BALANCE_SHARE_HIGH,
        enabled: ownerBalanceShareWarning,
        message: `Operator wallet controls ${ownerBalanceShareBps} bps of token supply, above warning threshold ${ownerBalanceShareWarnThresholdBps.toString()} bps`,
      },
    ]),
  ];

  const approvalGasEstimate = await token.approve.estimateGas(contractAddress, requiredAmount);
  const approvalTx = await token.approve(contractAddress, requiredAmount);
  const approvalReceipt = await approvalTx.wait();
  if (!approvalReceipt) {
    throw new Error('ERC20 approval receipt is unavailable');
  }
  const [allowanceAfter, balanceAfter, operatorNativeBalanceAfterWei] = await Promise.all([
    token.allowance(operator.address, contractAddress) as Promise<bigint>,
    token.balanceOf(operator.address) as Promise<bigint>,
    ethers.provider.getBalance(operator.address),
  ]);
  const deploymentEffectiveGasPrice = deploymentReceipt.gasPrice ?? gasPrice;
  const approvalEffectiveGasPrice = approvalReceipt.gasPrice ?? gasPrice;
  const deploymentActualGasCostWei = deploymentReceipt.gasUsed * deploymentEffectiveGasPrice;
  const approvalActualGasCostWei = approvalReceipt.gasUsed * approvalEffectiveGasPrice;
  const estimatedDeploymentGasCostWei = deploymentGasEstimate * gasPrice;
  const estimatedApprovalGasCostWei = approvalGasEstimate * gasPrice;
  const totalEstimatedGasCostWei = estimatedDeploymentGasCostWei + estimatedApprovalGasCostWei;
  const totalActualGasCostWei = deploymentActualGasCostWei + approvalActualGasCostWei;
  const minimumNativeBalanceWei = BigInt(args.minNativeBalanceWei ?? '0');
  const requiredNativeBalanceWei = totalEstimatedGasCostWei + minimumNativeBalanceWei;
  const hasMinimumNativeBalance = operatorNativeBalanceBeforeWei >= requiredNativeBalanceWei;
  if (!hasMinimumNativeBalance) {
    throw new Error(
      `Insufficient native balance for preflight threshold: required=${requiredNativeBalanceWei.toString()} current=${operatorNativeBalanceBeforeWei.toString()} minimumReserve=${minimumNativeBalanceWei.toString()}`,
    );
  }
  const remainingNativeBalanceWei = operatorNativeBalanceBeforeWei - totalActualGasCostWei;

  writeJsonWithEnv(
    {
      ok: true,
      network: connection.networkName,
      chainId: providerNetwork.chainId.toString(),
      operator: operator.address,
      tokenAddress,
      tokenTotalSupply: tokenTotalSupply.toString(),
      ownerBalanceShareBps,
      ownerBalanceShareWarnThresholdBps: ownerBalanceShareWarnThresholdBps.toString(),
      ownerBalanceShareWarning,
      warnings,
      tokenName: metadata.tokenName,
      tokenSymbol: metadata.tokenSymbol,
      tokenDecimals: metadata.tokenDecimals,
      strictTokenMetadata: args.strictTokenMetadata,
      contract: 'PolygonJpycHtlc',
      contractAddress,
      deploymentTxHash: deploymentTx?.hash ?? null,
      approvalTxHash: approvalTx.hash,
      approveAmount: args.amount,
      operatorNativeBalanceBeforeWei: operatorNativeBalanceBeforeWei.toString(),
      operatorNativeBalanceAfterWei: operatorNativeBalanceAfterWei.toString(),
      operatorNativeBalanceSpentWei: (operatorNativeBalanceBeforeWei - operatorNativeBalanceAfterWei).toString(),
      minimumNativeBalanceWei: minimumNativeBalanceWei.toString(),
      requiredNativeBalanceWei: requiredNativeBalanceWei.toString(),
      hasMinimumNativeBalance,
      remainingNativeBalanceWei: remainingNativeBalanceWei.toString(),
      balanceBefore: balanceBefore.toString(),
      balanceAfter: balanceAfter.toString(),
      allowanceBefore: allowanceBefore.toString(),
      allowanceAfter: allowanceAfter.toString(),
      gasPriceWei: gasPrice.toString(),
      deploymentGasEstimate: deploymentGasEstimate.toString(),
      deploymentGasUsed: deploymentReceipt.gasUsed.toString(),
      deploymentEffectiveGasPriceWei: deploymentEffectiveGasPrice.toString(),
      deploymentEstimatedGasCostWei: estimatedDeploymentGasCostWei.toString(),
      deploymentActualGasCostWei: deploymentActualGasCostWei.toString(),
      approvalGasEstimate: approvalGasEstimate.toString(),
      approvalGasUsed: approvalReceipt.gasUsed.toString(),
      approvalEffectiveGasPriceWei: approvalEffectiveGasPrice.toString(),
      approvalEstimatedGasCostWei: estimatedApprovalGasCostWei.toString(),
      approvalActualGasCostWei: approvalActualGasCostWei.toString(),
      totalEstimatedGasCostWei: totalEstimatedGasCostWei.toString(),
      totalActualGasCostWei: totalActualGasCostWei.toString(),
      expectedBytecodeHash: EXPECTED_EVM_ERC20_HTLC_RUNTIME_BYTECODE_HASH,
      actualBytecodeHash,
      bytecodeMatches,
    },
    {
      EVM_CHAIN_ID: providerNetwork.chainId.toString(),
      EVM_ERC20_TOKEN_ADDRESS: tokenAddress,
      EVM_HTLC_CONTRACT_ADDRESS: contractAddress,
      EVM_HTLC_BYTECODE_MATCH: String(bytecodeMatches),
      LAST_ERC20_APPROVE_AMOUNT: args.amount,
      LAST_ERC20_APPROVE_OWNER: operator.address,
    },
  );
}

function parseArgs(argv: string[]): {
  token?: string;
  amount?: string;
  minNativeBalanceWei?: string;
  ownerBalanceShareWarnThresholdBps?: string;
  strictTokenMetadata: boolean;
} {
  const parsed: {
    token?: string;
    amount?: string;
    minNativeBalanceWei?: string;
    ownerBalanceShareWarnThresholdBps?: string;
    strictTokenMetadata: boolean;
    deployMockToken?: boolean;
    deployNoMetadataMockToken?: boolean;
  } = {
    token: process.env.PREFLIGHT_TOKEN_ADDRESS,
    amount: process.env.PREFLIGHT_APPROVE_AMOUNT,
    minNativeBalanceWei: process.env.PREFLIGHT_MIN_NATIVE_BALANCE_WEI,
    ownerBalanceShareWarnThresholdBps: process.env.PREFLIGHT_OWNER_BALANCE_SHARE_WARN_THRESHOLD_BPS,
    strictTokenMetadata: ['1', 'true'].includes((process.env.PREFLIGHT_STRICT_TOKEN_METADATA ?? '').toLowerCase()),
    deployMockToken: process.env.PREFLIGHT_DEPLOY_MOCK_TOKEN === '1',
    deployNoMetadataMockToken: process.env.PREFLIGHT_DEPLOY_NO_METADATA_MOCK_TOKEN === '1',
  };

  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key?.startsWith('--')) {
      continue;
    }

    if (key === '--deploy-mock-token') {
      parsed.deployMockToken = true;
      continue;
    }

    if (key === '--deploy-no-metadata-mock-token') {
      parsed.deployNoMetadataMockToken = true;
      continue;
    }

    if (key === '--strict-token-metadata') {
      parsed.strictTokenMetadata = true;
      continue;
    }

    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${key}`);
    }

    switch (key) {
      case '--token':
        parsed.token = value;
        break;
      case '--amount':
        parsed.amount = value;
        break;
      case '--min-native-balance-wei':
        parsed.minNativeBalanceWei = value;
        break;
      case '--owner-balance-share-warn-threshold-bps':
        parsed.ownerBalanceShareWarnThresholdBps = value;
        break;
      case '--strict-token-metadata':
        parsed.strictTokenMetadata = ['1', 'true'].includes(value.toLowerCase());
        break;
      case '--network':
        break;
      default:
        break;
    }

    index += 1;
  }

  return parsed;
}

async function resolveTokenAddress(
  args: { token?: string; amount?: string; deployMockToken?: boolean; deployNoMetadataMockToken?: boolean },
  operatorAddress: string,
  mintAmount: string,
): Promise<string> {
  if (args.token) {
    return args.token;
  }

  if (process.env.EVM_ERC20_TOKEN_ADDRESS) {
    return process.env.EVM_ERC20_TOKEN_ADDRESS;
  }

  if (!args.deployMockToken && !args.deployNoMetadataMockToken) {
    throw new Error('Missing token address. Pass --token, set EVM_ERC20_TOKEN_ADDRESS, use --deploy-mock-token, or use --deploy-no-metadata-mock-token');
  }

  const token = await ethers.deployContract(args.deployNoMetadataMockToken ? 'MockErc20NoMetadata' : 'MockErc20');
  await token.waitForDeployment();
  await (await token.mint(operatorAddress, BigInt(mintAmount))).wait();
  return await token.getAddress();
}

async function readTokenMetadata(
  token: {
    target: string;
    name(): Promise<string>;
    symbol(): Promise<string>;
    decimals(): Promise<bigint>;
  },
  strictTokenMetadata: boolean,
): Promise<{
  tokenName: string | null;
  tokenSymbol: string | null;
  tokenDecimals: number | null;
  warnings: PreflightWarning[];
}> {
  const [nameResult, symbolResult, decimalsResult] = await Promise.allSettled([
    token.name(),
    token.symbol(),
    token.decimals(),
  ]);

  const failures = [
    nameResult.status === 'rejected' ? 'name' : null,
    symbolResult.status === 'rejected' ? 'symbol' : null,
    decimalsResult.status === 'rejected' ? 'decimals' : null,
  ].filter((value): value is string => value !== null);

  if (failures.length > 0) {
    const message = `Token metadata unavailable for fields=${failures.join(',')} token=${token.target}`;
    if (strictTokenMetadata) {
      throw new Error(`${message}. Disable strict mode only if missing ERC20 metadata is operationally acceptable`);
    }

    return {
      tokenName: null,
      tokenSymbol: null,
      tokenDecimals: null,
      warnings: [
        createPreflightWarning(PREFLIGHT_WARNING_CODES.TOKEN_METADATA_UNAVAILABLE, message),
      ],
    };
  }

  return {
    tokenName: nameResult.value,
    tokenSymbol: symbolResult.value,
    tokenDecimals: Number(decimalsResult.value),
    warnings: [],
  };
}

await main();
