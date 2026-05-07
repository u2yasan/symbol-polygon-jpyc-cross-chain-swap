import { runCheckEnvCommand } from './commands/check-env.js';
import { runCreateCommand } from './commands/create.js';
import { runEvmClaimCommand } from './commands/evm-claim.js';
import { runEvmLockCommand } from './commands/evm-lock.js';
import { runEvmRefundCommand } from './commands/evm-refund.js';
import { runListStalledCommand } from './commands/list-stalled.js';
import { runStatusCommand } from './commands/status.js';
import { runSymbolLockCommand } from './commands/symbol-lock.js';
import { runSymbolProofCommand } from './commands/symbol-proof.js';
import { runWatchCommand } from './commands/watch.js';
import { CliUsageError, formatCliError } from './error.js';

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      return;
    case 'create':
      await runCreateCommand(args);
      return;
    case 'status':
      await runStatusCommand(args);
      return;
    case 'list-stalled':
      await runListStalledCommand(args);
      return;
    case 'symbol-lock':
      await runSymbolLockCommand(args);
      return;
    case 'evm-lock':
      await runEvmLockCommand(args);
      return;
    case 'evm-claim':
      await runEvmClaimCommand(args);
      return;
    case 'symbol-proof':
      await runSymbolProofCommand(args);
      return;
    case 'evm-refund':
      await runEvmRefundCommand(args);
      return;
    case 'watch':
      await runWatchCommand(args);
      return;
    case 'check-env':
      await runCheckEnvCommand(args);
      return;
    default:
      throw new CliUsageError('UNSUPPORTED_COMMAND', `Unsupported command: ${command}`);
  }
}

function printHelp(): void {
  process.stdout.write(
    [
      'Usage: npm run cli -- <command> [args]',
      '',
      'Commands:',
      '  create --symbol-amount <amount> --erc20-amount <base-units> [--symbol-recipient <addr>] [--symbol-duration-blocks <blocks>] [--evm-alice-address <addr>] [--evm-bob-address <addr>] [--evm-refund-seconds <seconds>] [--verify-htlc-bytecode] [--require-htlc-verification]',
      '  status --swap-id <swapId>        Show persisted swap status plus derived operator guidance',
      '  list-stalled [--count-only] [--limit <count>] [--warning-code <code>] [--updated-since <iso8601>]  Show persisted swaps whose retry history has reached WATCH_RETRY_STALLED',
      '  symbol-lock --swap-id <swapId>',
      '  evm-lock --swap-id <swapId>',
      '  evm-claim --swap-id <swapId> [--proof-hex <hex>]',
      '  symbol-proof --swap-id <swapId>',
      '  evm-refund --swap-id <swapId>',
      '  watch --swap-id <swapId>         Run watcher reads and return progress plus retryable context',
      '  check-env --for <create|htlc-bytecode|status|symbol-lock|evm-lock|evm-claim|symbol-proof|evm-refund|watch>',
      '',
      'Use `status` for a dry operator summary from persisted state.',
      'Use `watch` when you want live confirmation polling and retryable read diagnostics.',
      '',
    ].join('\n'),
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`${JSON.stringify({ ok: false, ...formatCliError(error) }, null, 2)}\n`);
  process.exitCode = 1;
});
