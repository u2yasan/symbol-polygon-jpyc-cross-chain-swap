import { HtlcVerificationError, RetryableSwapError, StateTransitionError, StoreCorruptionError, SwapError, ValidationError } from '../domain/errors.js';
import type { RetryState, SwapStatus } from '../domain/types.js';
import { buildRetrySummary, getRetryWarnings } from './retry-summary.js';

type CommandFailureExtra = Record<string, unknown> & {
  retryState?: RetryState;
};

export function buildCommandFailureLogContext(
  event: string,
  phase: string,
  status: SwapStatus,
  error: unknown,
  extra: CommandFailureExtra = {},
): Record<string, unknown> {
  const { retryState, ...rest } = extra;
  const retrySummary = buildRetrySummary(retryState);
  const warnings = getRetryWarnings(retrySummary);
  return {
    event,
    phase,
    status,
    retryable: error instanceof RetryableSwapError,
    code: error instanceof SwapError ? error.code : 'CLI_ERROR',
    error: error instanceof Error ? error.message : String(error),
    ...rest,
    retrySummary,
    warnings,
    warningCode: retrySummary.warningCode,
  };
}

export function attachCommandFailureContext<TError>(
  error: TError,
  phase: string,
  status: SwapStatus,
  extra: CommandFailureExtra = {},
): TError {
  if (error instanceof SwapError) {
    const { retryState, ...rest } = extra;
    const retrySummary = buildRetrySummary(retryState);
    const warnings = getRetryWarnings(retrySummary);
    const context = {
      phase,
      status,
      ...rest,
      retrySummary,
      warnings,
      warningCode: retrySummary.warningCode,
      ...(error.context ?? {}),
    };

    if (error instanceof RetryableSwapError) {
      return new RetryableSwapError(error.code, error.message, context) as TError;
    }

    if (error instanceof ValidationError) {
      return new ValidationError(error.message, context) as TError;
    }

    if (error instanceof HtlcVerificationError) {
      return new HtlcVerificationError(error.message, context) as TError;
    }

    if (error instanceof StateTransitionError || error instanceof StoreCorruptionError) {
      return new SwapError(error.code, error.message, context) as TError;
    }

    return new SwapError(error.code, error.message, context) as TError;
  }

  return error;
}
