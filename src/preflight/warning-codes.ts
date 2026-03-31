export const PREFLIGHT_WARNING_CODES = {
  OWNER_BALANCE_SHARE_HIGH: 'OWNER_BALANCE_SHARE_HIGH',
  TOKEN_METADATA_UNAVAILABLE: 'TOKEN_METADATA_UNAVAILABLE',
} as const;

export type PreflightWarningCode =
  typeof PREFLIGHT_WARNING_CODES[keyof typeof PREFLIGHT_WARNING_CODES];

export const PREFLIGHT_WARNING_SEVERITIES = {
  WARNING: 'warning',
} as const;

export type PreflightWarningSeverity =
  typeof PREFLIGHT_WARNING_SEVERITIES[keyof typeof PREFLIGHT_WARNING_SEVERITIES];

export type PreflightWarning = {
  code: PreflightWarningCode;
  severity: PreflightWarningSeverity;
  message: string;
};

export const PREFLIGHT_WARNING_SEVERITY_PRIORITY: Record<PreflightWarningSeverity, number> = {
  [PREFLIGHT_WARNING_SEVERITIES.WARNING]: 1,
};

export const PREFLIGHT_WARNING_CODE_TO_SEVERITY: Record<PreflightWarningCode, PreflightWarningSeverity> = {
  [PREFLIGHT_WARNING_CODES.OWNER_BALANCE_SHARE_HIGH]: PREFLIGHT_WARNING_SEVERITIES.WARNING,
  [PREFLIGHT_WARNING_CODES.TOKEN_METADATA_UNAVAILABLE]: PREFLIGHT_WARNING_SEVERITIES.WARNING,
};

export function createPreflightWarning(code: PreflightWarningCode, message: string): PreflightWarning {
  return {
    code,
    severity: PREFLIGHT_WARNING_CODE_TO_SEVERITY[code],
    message,
  };
}

export function createPreflightWarnings(
  entries: Array<{ code: PreflightWarningCode; message: string; enabled?: boolean }>,
): PreflightWarning[] {
  return entries
    .filter((entry) => entry.enabled ?? true)
    .map((entry) => createPreflightWarning(entry.code, entry.message));
}
