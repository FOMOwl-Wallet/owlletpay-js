import type { ErrorCode } from './types.js';

export class OwlletPayError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly timestamp?: string;
  readonly details?: Record<string, unknown>;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ErrorCode,
    status: number,
    message: string,
    opts?: {
      timestamp?: string;
      details?: Record<string, unknown>;
      retryAfterSeconds?: number;
    },
  ) {
    super(message);
    this.name = 'OwlletPayError';
    this.code = code;
    this.status = status;
    this.timestamp = opts?.timestamp;
    this.details = opts?.details;
    this.retryAfterSeconds = opts?.retryAfterSeconds;
  }
}

export class OwlletWebhookSignatureError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`Invalid OwlletPay webhook signature: ${reason}`);
    this.name = 'OwlletWebhookSignatureError';
    this.reason = reason;
  }
}
