export const htlcAbi = [
  'function lock(bytes32 swapId,address token,address receiver,bytes32 secretHash,uint256 amount,uint256 refundTimestamp)',
  'function claim(bytes32 swapId,bytes32 secret)',
  'function refund(bytes32 swapId)',
] as const;
