import { OwlletPayError } from './errors.js';
import type { ErrorEnvelope, RequestOptions } from './types.js';

export type FetchLike = typeof fetch;

export interface HttpConfig {
  baseUrl: string;
  apiKey?: string;
  fetchImpl: FetchLike;
  timeoutMs: number;
  maxRetries: number;
}

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

export function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  throw new OwlletPayError(
    'INVALID_REQUEST',
    400,
    'Runtime lacks crypto.randomUUID(). Pass an explicit idempotencyKey option.',
  );
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  return undefined;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mergeQuery(baseUrl: string, path: string, query?: Record<string, string | number | undefined>): string {
  const url = new URL(`${baseUrl.replace(/\/+$/, '')}${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

export async function requestJson<T>(
  config: HttpConfig,
  params: {
    method: 'GET' | 'POST';
    path: string;
    query?: Record<string, string | number | undefined>;
    body?: unknown;
    auth?: boolean;
    requireIdempotency?: boolean;
    options?: RequestOptions;
  },
): Promise<T> {
  const url = mergeQuery(config.baseUrl, params.path, params.query);
  const idempotencyKey =
    params.options?.idempotencyKey ??
    (params.requireIdempotency ? generateIdempotencyKey() : undefined);

  const canRetry = params.method === 'GET' || Boolean(idempotencyKey);
  const retries = canRetry ? config.maxRetries : 0;
  const timeoutMs = params.options?.timeoutMs ?? config.timeoutMs;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (params.auth !== false && config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  const hasBody = params.body !== undefined;
  const serializedBody = hasBody ? JSON.stringify(params.body) : undefined;
  if (hasBody) {
    headers['Content-Type'] = 'application/json';
  }

  let attempt = 0;
  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const parentSignal = params.options?.signal;
    const onParentAbort = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) {
        clearTimeout(timer);
        controller.abort();
      } else {
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
      }
    }

    try {
      const response = await config.fetchImpl(url, {
        method: params.method,
        headers,
        body: serializedBody,
        signal: controller.signal,
      });

      const retryAfterSeconds = parseRetryAfter(response.headers.get('retry-after'));
      const rawText = await response.text();
      let parsed: unknown = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }

      if (response.ok) {
        return (parsed ?? {}) as T;
      }

      if (RETRYABLE_STATUSES.has(response.status) && attempt < retries) {
        attempt += 1;
        const waitMs =
          retryAfterSeconds !== undefined
            ? Math.min(retryAfterSeconds * 1000, 5000)
            : Math.min(250 * 2 ** (attempt - 1), 2000);
        await delay(waitMs);
        continue;
      }

      const env = parsed && typeof parsed === 'object' ? (parsed as Partial<ErrorEnvelope>) : {};
      throw new OwlletPayError(
        env.error ?? 'SERVICE_UNAVAILABLE',
        response.status,
        env.message ?? `OwlletPay request failed with HTTP ${response.status}.`,
        {
          timestamp: env.timestamp,
          details: env.details,
          retryAfterSeconds,
        },
      );
    } catch (error) {
      if (error instanceof OwlletPayError) {
        throw error;
      }
      if (attempt < retries && !parentSignal?.aborted) {
        attempt += 1;
        await delay(Math.min(250 * 2 ** (attempt - 1), 2000));
        continue;
      }
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? `OwlletPay request timed out after ${timeoutMs}ms.`
          : error instanceof Error
            ? error.message
            : 'Network error communicating with OwlletPay.';
      throw new OwlletPayError('SERVICE_UNAVAILABLE', 503, message);
    } finally {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    }
  }
}
