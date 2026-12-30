import { OwlletPayError } from './errors.js';
import { generateIdempotencyKey, requestJson, type FetchLike, type HttpConfig } from './http.js';
import type {
  AssetsResponse,
  BankVerifyInput,
  BankVerifyResponse,
  BanksResponse,
  CancelSessionResponse,
  ClaimAttemptResponse,
  ClientActionResponse,
  CorridorsResponse,
  CreateLinkSessionInput,
  CreateSessionInput,
  InitiateRequest,
  ListSessionsParams,
  ListSessionsResponse,
  NetworksResponse,
  OwlletEnvironment,
  PublicPaymentLink,
  QuoteRequest,
  QuoteResponse,
  ReceiptResponse,
  ReportAttemptInput,
  RequestOptions,
  SessionCreatedResponse,
  SessionStatusResponse,
  SessionViewResponse,
  SimulateRequest,
} from './types.js';
import {
  DEFAULT_API_BASE_URL,
  normalizeCanonicalNetwork,
} from './urls.js';
import { constructWebhookEvent, verifyWebhookSignature } from './webhooks.js';

export interface OwlletPayOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  fetch?: FetchLike;
}

export interface VerifyFulfillmentExpectations {
  merchantReference?: string;
  currency?: string;
  expectedFiatAmount?: string;
  expectedCryptoAmount?: string;
}

export interface VerifyFulfillmentResult {
  verified: true;
  session: SessionViewResponse;
}

function normalizeDecimal(value: string): string | null {
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) return null;
  let digits = match[1] + (match[2] ?? '');
  const exp = match[3] ? Number(match[3]) : 0;
  if (!Number.isSafeInteger(exp) || Math.abs(exp) > 100) return null;
  let point = match[1].length + exp;
  if (point <= 0) {
    digits = '0'.repeat(-point) + digits;
    point = 0;
  } else if (point >= digits.length) {
    digits += '0'.repeat(point - digits.length);
  }
  const whole = digits.slice(0, point).replace(/^0+/, '') || '0';
  const frac = digits.slice(point).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
}

function encodeSegment(value: string): string {
  return encodeURIComponent(value);
}

export class OwlletPay {
  readonly environment: OwlletEnvironment;
  private readonly http: HttpConfig;

  readonly webhooks = {
    verifySignature: verifyWebhookSignature,
    constructEvent: constructWebhookEvent,
  };

  readonly sessions = {
    create: (input: CreateSessionInput, options?: RequestOptions): Promise<SessionCreatedResponse> => {
      if (
        input.mode !== 'checkout' &&
        input.network &&
        normalizeCanonicalNetwork(input.network) === 'stellar:mainnet'
      ) {
        return Promise.reject(
          new OwlletPayError(
            'INVALID_REQUEST',
            400,
            'Stellar (stellar:mainnet) is only available on Hosted Checkout.',
          ),
        );
      }
      return requestJson<SessionCreatedResponse>(this.http, {
        method: 'POST',
        path: '/api/pay/v1/sessions',
        body: input,
        requireIdempotency: true,
        options,
      });
    },

    list: (params?: ListSessionsParams, options?: RequestOptions): Promise<ListSessionsResponse> =>
      requestJson<ListSessionsResponse>(this.http, {
        method: 'GET',
        path: '/api/pay/v1/sessions',
        query: params
          ? {
              status: params.status,
              mode: params.mode,
              merchant_reference: params.merchant_reference,
              from: params.from,
              to: params.to,
              page: params.page,
              limit: params.limit,
            }
          : undefined,
        options,
      }),

    retrieve: (sessionId: string, options?: RequestOptions): Promise<SessionViewResponse> =>
      requestJson<SessionViewResponse>(this.http, {
        method: 'GET',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}`,
        options,
      }),

    quote: (
      sessionId: string,
      input: QuoteRequest,
      options?: RequestOptions,
    ): Promise<QuoteResponse> =>
      requestJson<QuoteResponse>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/quote`,
        body: input,
        options,
      }),

    initiate: (
      sessionId: string,
      input: InitiateRequest,
      options?: RequestOptions,
    ): Promise<SessionViewResponse> =>
      requestJson<SessionViewResponse>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/initiate`,
        body: input,
        requireIdempotency: true,
        options,
      }),

    status: (sessionId: string, options?: RequestOptions): Promise<SessionStatusResponse> =>
      requestJson<SessionStatusResponse>(this.http, {
        method: 'GET',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/status`,
        options,
      }),

    receipt: (sessionId: string, options?: RequestOptions): Promise<ReceiptResponse> =>
      requestJson<ReceiptResponse>(this.http, {
        method: 'GET',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/receipt`,
        options,
      }),

    cancel: (sessionId: string, options?: RequestOptions): Promise<CancelSessionResponse> =>
      requestJson<CancelSessionResponse>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/cancel`,
        options,
      }),

    markPaid: (sessionId: string, options?: RequestOptions): Promise<ClientActionResponse> =>
      requestJson<ClientActionResponse>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/mark-paid`,
        options,
      }),

    submitTx: (
      sessionId: string,
      txHash: string,
      options?: RequestOptions,
    ): Promise<ClientActionResponse> =>
      requestJson<ClientActionResponse>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/submit-tx`,
        body: { tx_hash: txHash },
        options,
      }),

    claimAttempt: (
      sessionId: string,
      clientRef: string,
      options?: RequestOptions,
    ): Promise<ClaimAttemptResponse> =>
      requestJson<ClaimAttemptResponse>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/attempts`,
        body: { client_ref: clientRef },
        options,
      }),

    reportAttempt: (
      sessionId: string,
      attemptId: string,
      input: ReportAttemptInput,
      options?: RequestOptions,
    ): Promise<Record<string, unknown>> =>
      requestJson<Record<string, unknown>>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/attempts/${encodeSegment(attemptId)}`,
        body: input,
        options,
      }),

    simulate: (
      sessionId: string,
      input: SimulateRequest = {},
      options?: RequestOptions,
    ): Promise<SessionViewResponse> => {
      if (this.environment !== 'sandbox') {
        return Promise.reject(
          new OwlletPayError(
            'FORBIDDEN',
            403,
            'Session simulation is only available with Sandbox secret keys (ow_sk_test_*).',
          ),
        );
      }
      return requestJson<SessionViewResponse>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/sessions/${encodeSegment(sessionId)}/simulate`,
        body: input,
        options,
      });
    },
  };

  readonly links = {
    retrieve: (slug: string, options?: RequestOptions): Promise<PublicPaymentLink> =>
      requestJson<PublicPaymentLink>(this.http, {
        method: 'GET',
        path: `/api/pay/v1/links/${encodeSegment(slug)}`,
        auth: false,
        options,
      }),

    createSession: (
      slug: string,
      input: CreateLinkSessionInput = {},
      options?: RequestOptions,
    ): Promise<SessionCreatedResponse> =>
      requestJson<SessionCreatedResponse>(this.http, {
        method: 'POST',
        path: `/api/pay/v1/links/${encodeSegment(slug)}/sessions`,
        body: {
          ...input,
          idempotency_key: input.idempotency_key ?? generateIdempotencyKey(),
        },
        auth: false,
        options,
      }),
  };

  readonly catalog = {
    assets: (options?: RequestOptions): Promise<AssetsResponse> =>
      requestJson<AssetsResponse>(this.http, {
        method: 'GET',
        path: '/api/pay/v1/assets',
        options,
      }),

    networks: (options?: RequestOptions): Promise<NetworksResponse> =>
      requestJson<NetworksResponse>(this.http, {
        method: 'GET',
        path: '/api/pay/v1/networks',
        options,
      }),

    corridors: (options?: RequestOptions): Promise<CorridorsResponse> =>
      requestJson<CorridorsResponse>(this.http, {
        method: 'GET',
        path: '/api/pay/v1/corridors',
        options,
      }),
  };

  readonly banks = {
    list: (
      params?: { currency?: 'NGN'; q?: string },
      options?: RequestOptions,
    ): Promise<BanksResponse> =>
      requestJson<BanksResponse>(this.http, {
        method: 'GET',
        path: '/api/pay/v1/banks',
        query: {
          currency: params?.currency ?? 'NGN',
          q: params?.q,
        },
        options,
      }),

    verify: (
      input: BankVerifyInput,
      options?: RequestOptions,
    ): Promise<BankVerifyResponse> =>
      requestJson<BankVerifyResponse>(this.http, {
        method: 'POST',
        path: '/api/pay/v1/banks/verify',
        body: input,
        options,
      }),
  };

  constructor(options: OwlletPayOptions) {
    const key = options?.apiKey?.trim() ?? '';
    if (/^ow_sk_live_/.test(key)) {
      this.environment = 'live';
    } else if (/^ow_sk_test_/.test(key)) {
      this.environment = 'sandbox';
    } else {
      throw new OwlletPayError(
        'INVALID_REQUEST',
        400,
        'Server SDK requires a secret API key starting with ow_sk_test_ or ow_sk_live_.',
      );
    }

    const fetchImpl = options.fetch ?? globalThis.fetch;
    if (typeof fetchImpl !== 'function') {
      throw new OwlletPayError(
        'INVALID_REQUEST',
        400,
        'No fetch implementation found. Use Node.js 20+ or supply options.fetch.',
      );
    }

    this.http = {
      baseUrl: (options.baseUrl ?? DEFAULT_API_BASE_URL).replace(/\/+$/, ''),
      apiKey: key,
      fetchImpl,
      timeoutMs: options.timeoutMs ?? 30_000,
      maxRetries: options.maxRetries ?? 2,
    };
  }

  async verifyFulfillment(
    sessionId: string,
    expected: VerifyFulfillmentExpectations = {},
    options?: RequestOptions,
  ): Promise<VerifyFulfillmentResult> {
    const session = await this.sessions.retrieve(sessionId, options);
    if (session.session_id !== sessionId) {
      throw new OwlletPayError(
        'CONFLICT',
        409,
        `Returned session ID (${session.session_id}) does not match requested session (${sessionId}).`,
      );
    }
    if (session.environment !== this.environment) {
      throw new OwlletPayError(
        'CONFLICT',
        409,
        `Session environment (${session.environment}) does not match SDK environment (${this.environment}).`,
      );
    }
    if (session.status !== 'completed') {
      throw new OwlletPayError(
        'CONFLICT',
        409,
        `Session ${sessionId} is not completed (current status: ${session.status}).`,
      );
    }
    if (session.review_required) {
      throw new OwlletPayError(
        'CONFLICT',
        409,
        `Session ${sessionId} requires manual review before fulfillment.`,
      );
    }
    if (
      expected.merchantReference !== undefined &&
      session.locked_parameters.merchant_reference !== expected.merchantReference
    ) {
      throw new OwlletPayError(
        'CONFLICT',
        409,
        'Session merchant_reference does not match expected order reference.',
      );
    }
    if (
      expected.currency !== undefined &&
      (session.amounts?.currency ?? session.locked_parameters.currency) !== expected.currency
    ) {
      throw new OwlletPayError(
        'CONFLICT',
        409,
        'Session currency does not match expected currency.',
      );
    }
    if (expected.expectedFiatAmount !== undefined) {
      const actual = session.amounts?.fiat_amount
        ? normalizeDecimal(session.amounts.fiat_amount)
        : null;
      const target = normalizeDecimal(expected.expectedFiatAmount);
      if (!actual || !target || actual !== target) {
        throw new OwlletPayError(
          'CONFLICT',
          409,
          'Session fiat amount does not match expected order amount.',
        );
      }
    }
    if (expected.expectedCryptoAmount !== undefined) {
      const actual = session.amounts?.crypto_amount
        ? normalizeDecimal(session.amounts.crypto_amount)
        : null;
      const target = normalizeDecimal(expected.expectedCryptoAmount);
      if (!actual || !target || actual !== target) {
        throw new OwlletPayError(
          'CONFLICT',
          409,
          'Session crypto amount does not match expected order amount.',
        );
      }
    }
    return { verified: true, session };
  }
}
