import { expect } from 'chai';
import { network } from 'hardhat';

const { ethers } = await network.connect();

describe('PolygonJpycHtlc', function () {
  async function deployFixture() {
    const [deployer, bob, alice] = await ethers.getSigners();

    const token = await ethers.deployContract('MockErc20');
    const htlc = await ethers.deployContract('PolygonJpycHtlc');

    const amount = ethers.parseUnits('10', 18);
    await token.mint(bob.address, amount);

    return { deployer, bob, alice, token, htlc, amount };
  }

  function hash256Secret(secretHex: string): string {
    const secretBytes = ethers.getBytes(secretHex);
    return ethers.sha256(ethers.sha256(secretBytes));
  }

  async function latestTimestamp(): Promise<number> {
    const block = await ethers.provider.getBlock('latest');
    return Number(block!.timestamp);
  }

  it('locks ERC20 into the HTLC', async function () {
    const { bob, alice, token, htlc, amount } = await deployFixture();
    const secret = ethers.hexlify(ethers.randomBytes(32));
    const secretHash = hash256Secret(secret);
    const swapId = ethers.keccak256(ethers.toUtf8Bytes('swap-lock'));
    const refundTimestamp = (await latestTimestamp()) + 3600;

    await token.connect(bob).approve(await htlc.getAddress(), amount);
    await htlc.connect(bob).lock(
      swapId,
      await token.getAddress(),
      alice.address,
      secretHash,
      amount,
      refundTimestamp,
    );

    const stored = await htlc.swaps(swapId);
    expect(stored.sender).to.equal(bob.address);
    expect(stored.receiver).to.equal(alice.address);
    expect(stored.token).to.equal(await token.getAddress());
    expect(stored.secretHash).to.equal(secretHash);
    expect(stored.amount).to.equal(amount);
    expect(await token.balanceOf(await htlc.getAddress())).to.equal(amount);
  });

  it('allows the receiver to claim with the correct secret', async function () {
    const { bob, alice, token, htlc, amount } = await deployFixture();
    const secret = ethers.hexlify(ethers.randomBytes(32));
    const secretHash = hash256Secret(secret);
    const swapId = ethers.keccak256(ethers.toUtf8Bytes('swap-claim'));
    const refundTimestamp = (await latestTimestamp()) + 3600;

    await token.connect(bob).approve(await htlc.getAddress(), amount);
    await htlc.connect(bob).lock(
      swapId,
      await token.getAddress(),
      alice.address,
      secretHash,
      amount,
      refundTimestamp,
    );

    await htlc.connect(alice).claim(swapId, secret);

    const stored = await htlc.swaps(swapId);
    expect(stored.claimed).to.equal(true);
    expect(await token.balanceOf(alice.address)).to.equal(amount);
    expect(await token.balanceOf(await htlc.getAddress())).to.equal(0n);
  });

  it('rejects a claim with the wrong secret', async function () {
    const { bob, alice, token, htlc, amount } = await deployFixture();
    const secret = ethers.hexlify(ethers.randomBytes(32));
    const wrongSecret = ethers.hexlify(ethers.randomBytes(32));
    const secretHash = hash256Secret(secret);
    const swapId = ethers.keccak256(ethers.toUtf8Bytes('swap-wrong-secret'));
    const refundTimestamp = (await latestTimestamp()) + 3600;

    await token.connect(bob).approve(await htlc.getAddress(), amount);
    await htlc.connect(bob).lock(
      swapId,
      await token.getAddress(),
      alice.address,
      secretHash,
      amount,
      refundTimestamp,
    );

    await expect(htlc.connect(alice).claim(swapId, wrongSecret)).to.be.rejected;

    const stored = await htlc.swaps(swapId);
    expect(stored.claimed).to.equal(false);
    expect(await token.balanceOf(await htlc.getAddress())).to.equal(amount);
  });

  it('allows the sender to refund after timeout', async function () {
    const { bob, alice, token, htlc, amount } = await deployFixture();
    const secret = ethers.hexlify(ethers.randomBytes(32));
    const secretHash = hash256Secret(secret);
    const swapId = ethers.keccak256(ethers.toUtf8Bytes('swap-refund'));
    const refundTimestamp = (await latestTimestamp()) + 120;

    await token.connect(bob).approve(await htlc.getAddress(), amount);
    await htlc.connect(bob).lock(
      swapId,
      await token.getAddress(),
      alice.address,
      secretHash,
      amount,
      refundTimestamp,
    );

    await ethers.provider.send('evm_setNextBlockTimestamp', [refundTimestamp + 1]);
    await ethers.provider.send('evm_mine', []);

    await htlc.connect(bob).refund(swapId);

    const stored = await htlc.swaps(swapId);
    expect(stored.refunded).to.equal(true);
    expect(await token.balanceOf(bob.address)).to.equal(amount);
    expect(await token.balanceOf(await htlc.getAddress())).to.equal(0n);
  });
});
