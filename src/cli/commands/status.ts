import { loadStoreEnv } from '../../config/env.js';
import { parseFlagArgs, requireStringArg } from '../args.js';
import { writeCommandResult } from '../output.js';
import { presentStatusResult } from '../presenters.js';
import { createCliStore } from '../store.js';

export async function runStatusCommand(args: string[]): Promise<void> {
  const options = parseFlagArgs(args);
  const env = loadStoreEnv();
  const store = createCliStore(env.SWAP_DATA_DIR);
  const record = await store.load(requireStringArg(options, 'swap-id'));
  writeCommandResult('status', presentStatusResult(record));
}
