import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import {
  OwlletWebhookSignatureError,
  constructWebhookEvent,
  verifyWebhookSignature,
} from '../dist/esm/webhooks.js';

function sign(secret, timestamp, rawBody) {
  const digest = createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest('hex');
  return `v1=${digest}`;
}

test('verifyWebhookSignature validates raw bytes and rejects tampering or stale timestamps', () => {
  const secret = 'whsec_test_secret_123';
  const now = 1_800_000_000;
  const rawBody = Buffer.from(JSON.stringify({
    event_id: 'evt_1',
    event_type: 'session.completed',
    environment: 'live',
    created_at: now,
    data: { session_id: 'ses_1', merchant_reference: 'INV-1', status: 'completed' },
  }));
  const ts = String(now - 60);
  const sig = sign(secret, ts, rawBody);

  assert.equal(verifyWebhookSignature({ secret, timestamp: ts, signature: sig, rawBody, nowSeconds: now }), true);
  assert.equal(verifyWebhookSignature({ secret, timestamp: ts, signature: sig, rawBody: rawBody.toString('utf8'), nowSeconds: now }), true);
  assert.equal(verifyWebhookSignature({ secret, timestamp: ts, signature: sig, rawBody: Buffer.from(rawBody.toString() + ' '), nowSeconds: now }), false);
  assert.equal(verifyWebhookSignature({ secret, timestamp: String(now - 301), signature: sign(secret, String(now - 301), rawBody), rawBody, nowSeconds: now }), false);
  assert.equal(verifyWebhookSignature({ secret, timestamp: ts, signature: 'v2=' + sig.slice(3), rawBody, nowSeconds: now }), false);
});

test('constructWebhookEvent parses verified Headers and plain header maps', () => {
  const secret = 'whsec_test_secret_456';
  const now = 1_800_000_000;
  const payload = {
    event_id: 'evt_2',
    event_type: 'session.completed',
    environment: 'sandbox',
    created_at: now,
    data: { session_id: 'ses_2' },
  };
  const rawBody = JSON.stringify(payload);
  const ts = String(now);
  const sig = sign(secret, ts, rawBody);

  const fromMap = constructWebhookEvent({
    secret,
    headers: { 'X-Owllet-Timestamp': ts, 'X-Owllet-Signature': sig, 'X-Owllet-Event-Id': 'evt_2' },
    rawBody,
    nowSeconds: now,
  });
  assert.deepEqual(fromMap, payload);

  const fromHeaders = constructWebhookEvent({
    secret,
    headers: new Headers({ 'x-owllet-timestamp': ts, 'x-owllet-signature': sig, 'x-owllet-event-id': 'evt_2' }),
    rawBody,
    nowSeconds: now,
  });
  assert.deepEqual(fromHeaders, payload);

  assert.throws(
    () => constructWebhookEvent({
      secret,
      headers: { 'x-owllet-timestamp': ts, 'x-owllet-signature': sig, 'x-owllet-event-id': 'evt_other' },
      rawBody,
      nowSeconds: now,
    }),
    (err) => err instanceof OwlletWebhookSignatureError && /event_id/i.test(err.message),
  );
});
