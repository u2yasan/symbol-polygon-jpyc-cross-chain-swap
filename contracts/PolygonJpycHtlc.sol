// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20Minimal {
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

contract PolygonJpycHtlc {
    struct Swap {
        address sender;
        address receiver;
        address token;
        bytes32 secretHash;
        uint256 amount;
        uint256 refundTimestamp;
        bool claimed;
        bool refunded;
    }

    mapping(bytes32 => Swap) public swaps;

    event Locked(
        bytes32 indexed swapId,
        address indexed sender,
        address indexed receiver,
        address token,
        bytes32 secretHash,
        uint256 amount,
        uint256 refundTimestamp
    );

    event Claimed(bytes32 indexed swapId, bytes32 secret);
    event Refunded(bytes32 indexed swapId);

    error SwapAlreadyExists(bytes32 swapId);
    error SwapNotFound(bytes32 swapId);
    error InvalidAddress();
    error InvalidAmount();
    error InvalidRefundTimestamp();
    error InvalidSecret();
    error Unauthorized();
    error SwapAlreadyClosed(bytes32 swapId);
    error RefundNotReady(bytes32 swapId, uint256 refundTimestamp, uint256 currentTimestamp);
    error TokenTransferFailed();

    function lock(
        bytes32 swapId,
        address token,
        address receiver,
        bytes32 secretHash,
        uint256 amount,
        uint256 refundTimestamp
    ) external {
        if (swaps[swapId].sender != address(0)) {
            revert SwapAlreadyExists(swapId);
        }
        if (token == address(0) || receiver == address(0)) {
            revert InvalidAddress();
        }
        if (amount == 0) {
            revert InvalidAmount();
        }
        if (refundTimestamp <= block.timestamp) {
            revert InvalidRefundTimestamp();
        }

        swaps[swapId] = Swap({
            sender: msg.sender,
            receiver: receiver,
            token: token,
            secretHash: secretHash,
            amount: amount,
            refundTimestamp: refundTimestamp,
            claimed: false,
            refunded: false
        });

        if (!IERC20Minimal(token).transferFrom(msg.sender, address(this), amount)) {
            delete swaps[swapId];
            revert TokenTransferFailed();
        }

        emit Locked(swapId, msg.sender, receiver, token, secretHash, amount, refundTimestamp);
    }

    function claim(bytes32 swapId, bytes32 secret) external {
        Swap storage swap = _requireOpenSwap(swapId);
        if (msg.sender != swap.receiver) {
            revert Unauthorized();
        }
        if (_hash256(secret) != swap.secretHash) {
            revert InvalidSecret();
        }

        swap.claimed = true;
        if (!IERC20Minimal(swap.token).transfer(swap.receiver, swap.amount)) {
            swap.claimed = false;
            revert TokenTransferFailed();
        }

        emit Claimed(swapId, secret);
    }

    function refund(bytes32 swapId) external {
        Swap storage swap = _requireOpenSwap(swapId);
        if (msg.sender != swap.sender) {
            revert Unauthorized();
        }
        if (block.timestamp < swap.refundTimestamp) {
            revert RefundNotReady(swapId, swap.refundTimestamp, block.timestamp);
        }

        swap.refunded = true;
        if (!IERC20Minimal(swap.token).transfer(swap.sender, swap.amount)) {
            swap.refunded = false;
            revert TokenTransferFailed();
        }

        emit Refunded(swapId);
    }

    function _requireOpenSwap(bytes32 swapId) internal view returns (Swap storage swap) {
        swap = swaps[swapId];
        if (swap.sender == address(0)) {
            revert SwapNotFound(swapId);
        }
        if (swap.claimed || swap.refunded) {
            revert SwapAlreadyClosed(swapId);
        }
    }

    function _hash256(bytes32 secret) internal pure returns (bytes32) {
        return sha256(abi.encodePacked(sha256(abi.encodePacked(secret))));
    }
}
