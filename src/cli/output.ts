export function writeCommandResult(command: string, data: Record<string, unknown>): void {
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        command,
        data,
      },
      null,
      2,
    )}\n`,
  );
}
