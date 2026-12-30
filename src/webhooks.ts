import { createHmac, timingSafeEqual } from 'node:crypto';
import { OwlletWebhookSignatureError } from './errors.js';
import type { WebhookEventPayload } from './types.js';

export { OwlletWebhookSignatureError };

export type WebhookHeadersInput =
  | Headers
  | Record<string, string | string[] | undefined>;

export interface VerifyWebhookSignatureInput {
  secret: string;
  timestamp: string;
  signature: string;
  rawBody: string | Buffer | Uint8Array;
  toleranceSeconds?: number;
  nowSeconds?: number;
}

export interface ConstructWebhookEventInput {
  secret: string;
  headers: WebhookHeadersInput;
  rawBody: string | Buffer | Uint8Array;
  toleranceSeconds?: number;
  nowSeconds?: number;
}

function readHeader(headers: WebhookHeadersInput, target: string): string | undefined {
  const lower = target.toLowerCase();
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return headers.get(lower) ?? undefined;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) {
      if (Array.isArray(value)) return value[0];
      return value;
    }
  }
  return undefined;
}

function toBytes(rawBody: string | Buffer | Uint8Array): Buffer {
  if (Buffer.isBuffer(rawBody)) return rawBody;
  if (rawBody instanceof Uint8Array) return Buffer.from(rawBody);
  return Buffer.from(rawBody, 'utf8');
}

export function verifyWebhookSignature(input: VerifyWebhookSignatureInput): boolean {
  const tolerance = input.toleranceSeconds ?? 300;
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!input.secret || typeof input.timestamp !== 'string' || typeof input.signature !== 'string') {
    return false;
  }
  if (!/^\d+$/.test(input.timestamp)) return false;
  const ts = Number(input.timestamp);
  if (!Number.isSafeInteger(ts) || Math.abs(now - ts) > tolerance) return false;
  if (!/^v1=[0-9a-fA-F]{64}$/.test(input.signature)) return false;

  const expected = createHmac('sha256', input.secret)
    .update(`${input.timestamp}.`)
    .update(toBytes(input.rawBody))
    .digest();
  const actual = Buffer.from(input.signature.slice(3), 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function constructWebhookEvent(input: ConstructWebhookEventInput): WebhookEventPayload {
  const timestamp = readHeader(input.headers, 'x-owllet-timestamp');
  const signature = readHeader(input.headers, 'x-owllet-signature');
  const eventIdHeader = readHeader(input.headers, 'x-owllet-event-id');

  if (!timestamp) {
    throw new OwlletWebhookSignatureError('Missing X-Owllet-Timestamp header.');
  }
  if (!signature) {
    throw new OwlletWebhookSignatureError('Missing X-Owllet-Signature header.');
  }
  const ok = verifyWebhookSignature({
    secret: input.secret,
    timestamp,
    signature,
    rawBody: input.rawBody,
    toleranceSeconds: input.toleranceSeconds,
    nowSeconds: input.nowSeconds,
  });
  if (!ok) {
    throw new OwlletWebhookSignatureError('Signature mismatch or timestamp outside tolerance window.');
  }

  let payload: WebhookEventPayload;
  try {
    payload = JSON.parse(toBytes(input.rawBody).toString('utf8')) as WebhookEventPayload;
  } catch {
    throw new OwlletWebhookSignatureError('Webhook body is not valid JSON.');
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.event_id !== 'string' ||
    typeof payload.event_type !== 'string'
  ) {
    throw new OwlletWebhookSignatureError('Webhook payload is missing event_id or event_type.');
  }
  if (eventIdHeader && eventIdHeader !== payload.event_id) {
    throw new OwlletWebhookSignatureError('X-Owllet-Event-Id header does not match payload event_id.');
  }
  return payload;
}
