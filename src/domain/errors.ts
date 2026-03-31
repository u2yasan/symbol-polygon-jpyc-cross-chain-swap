export class SwapError extends Error {
  public readonly code: string;
  public readonly context?: Record<string, unknown>;

  public constructor(code: string, message: string, context?: Record<string, unknown>) {
    super(message);
    this.name = 'SwapError';
    this.code = code;
    this.context = context;
  }
}

export class RetryableSwapError extends SwapError {
  public constructor(code: string, message: string, context?: Record<string, unknown>) {
    super(code, message, context);
    this.name = 'RetryableSwapError';
  }
}

export class ValidationError extends SwapError {
  public constructor(message: string, context?: Record<string, unknown>) {
    super('VALIDATION_ERROR', message, context);
    this.name = 'ValidationError';
  }
}

export class HtlcVerificationError extends SwapError {
  public constructor(message: string, context?: Record<string, unknown>) {
    super('CREATE_HTLC_VERIFICATION_FAILED', message, context);
    this.name = 'HtlcVerificationError';
  }
}

export class ConfigError extends SwapError {
  public constructor(message: string, context?: Record<string, unknown>) {
    super('CONFIG_ERROR', message, context);
    this.name = 'ConfigError';
  }
}

export class StateTransitionError extends SwapError {
  public constructor(from: string, to: string, context?: Record<string, unknown>) {
    super('STATE_TRANSITION_ERROR', `Invalid swap transition: ${from} -> ${to}`, context);
    this.name = 'StateTransitionError';
  }
}

export class StoreCorruptionError extends SwapError {
  public constructor(path: string, message: string, context?: Record<string, unknown>) {
    super('STORE_CORRUPTION', `Invalid swap record at ${path}: ${message}`, context);
    this.name = 'StoreCorruptionError';
  }
}
