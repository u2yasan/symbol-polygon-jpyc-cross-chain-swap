import type { RetryState } from '../domain/types.js';

export const RETRY_STALLED_THRESHOLD = 3;
export const RETRY_STALLED_WARNING_CODE = 'WATCH_RETRY_STALLED';

export interface RetrySummary {
  active: boolean;
  stalled: boolean;
  warningCode?: string;
  retryKey?: string;
  phase?: RetryState['phase'];
  code?: string;
  target?: string;
  count?: number;
  firstSeenAt?: string;
  lastSeenAt?: string;
}

export function buildRetrySummary(retryState?: RetryState): RetrySummary {
  if (!retryState) {
    return {
      active: false,
      stalled: false,
      warningCode: undefined,
    };
  }

  const stalled = retryState.count >= RETRY_STALLED_THRESHOLD;
  return {
    active: true,
    stalled,
    warningCode: stalled ? RETRY_STALLED_WARNING_CODE : undefined,
    retryKey: retryState.retryKey,
    phase: retryState.phase,
    code: retryState.code,
    target: retryState.target,
    count: retryState.count,
    firstSeenAt: retryState.firstSeenAt,
    lastSeenAt: retryState.lastSeenAt,
  };
}

export function getRetryWarnings(summary: RetrySummary): string[] {
  return summary.warningCode ? [summary.warningCode] : [];
}
