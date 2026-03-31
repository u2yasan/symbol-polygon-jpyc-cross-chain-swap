export function createEnvLines(values: Record<string, string | undefined>): string[] {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value}`);
}

export function writeJsonWithEnv(payload: Record<string, unknown>, envValues: Record<string, string | undefined>): void {
  process.stdout.write(
    `${JSON.stringify(
      {
        ...payload,
        env: createEnvLines(envValues),
      },
      null,
      2,
    )}\n`,
  );
}
