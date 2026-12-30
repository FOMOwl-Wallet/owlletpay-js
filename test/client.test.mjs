import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OwlletPay,
  OwlletPayError,
  buildCheckoutUrl,
  buildWidgetUrl,
} from '../dist/esm/index.js';

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

test('OwlletPay enforces secret key prefixes and detects environment', () => {
  const sandbox = new OwlletPay({ apiKey: 'ow_sk_test_abc', fetch: async () => jsonResponse({}) });
  assert.equal(sandbox.environment, 'sandbox');
  const live = new OwlletPay({ apiKey: 'ow_sk_live_abc', fetch: async () => jsonResponse({}) });
  assert.equal(live.environment, 'live');
  assert.throws(
    () => new OwlletPay({ apiKey: 'ow_pk_live_abc', fetch: async () => jsonResponse({}) }),
    (err) => err instanceof OwlletPayError && err.code === 'INVALID_REQUEST' && err.status === 400,
  );
});

test('sessions.create retries transient 503 with the same Idempotency-Key and guards Stellar on Widget', async () => {
  const seen = [];
  const client = new OwlletPay({
    apiKey: 'ow_sk_test_abc',
    maxRetries: 2,
    fetch: async (url, init) => {
      seen.push({ url: String(url), method: init.method, headers: init.headers, body: init.body });
      if (seen.length === 1) {
        return jsonResponse({ error: 'SERVICE_UNAVAILABLE', message: 'busy', timestamp: '2026-12-30T00:00:00Z' }, 503);
      }
      return jsonResponse({
        session_id: 'ses_1',
        client_token: 'ow_cs_' + 'a'.repeat(64),
        checkout_url: 'https://pay.owlletpay.com/checkout/ses_1',
        expires_at: 2000000000,
        environment: 'sandbox',
        locked_parameters: JSON.parse(init.body),
      }, 201);
    },
  });

  await assert.rejects(
    () => client.sessions.create({
      mode: 'widget_offramp',
      direction: 'offramp',
      merchant_reference: 'w-stellar',
      currency: 'NGN',
      asset: 'USDC',
      network: 'stellar:mainnet',
    }),
    (err) => err instanceof OwlletPayError && /Hosted Checkout/i.test(err.message),
  );
  assert.equal(seen.length, 0);

  const created = await client.sessions.create({
    mode: 'checkout',
    direction: 'offramp',
    merchant_reference: 'ord-1',
    amount: '75000.00',
    amount_kind: 'fiat',
    currency: 'NGN',
    asset: 'USDC',
    network: 'stellar:mainnet',
    bank: { code: '058', account_number: '0123456789', account_name: 'TEST' },
  }, { idempotencyKey: 'idem-fixed-1' });

  assert.equal(created.session_id, 'ses_1');
  assert.equal(seen.length, 2);
  assert.equal(seen[0].headers['Idempotency-Key'], 'idem-fixed-1');
  assert.equal(seen[1].headers['Idempotency-Key'], 'idem-fixed-1');
  assert.equal(seen[0].headers.Authorization, 'Bearer ow_sk_test_abc');
});

test('sessions.simulate rejects live keys locally and endpoints wire correctly', async () => {
  const live = new OwlletPay({
    apiKey: 'ow_sk_live_abc',
    fetch: async () => { throw new Error('should not hit network'); },
  });
  await assert.rejects(
    () => live.sessions.simulate('ses_1', { status: 'completed' }),
    (err) => err instanceof OwlletPayError && err.code === 'FORBIDDEN' && err.status === 403,
  );

  const calls = [];
  const sandbox = new OwlletPay({
    apiKey: 'ow_sk_test_abc',
    baseUrl: 'https://core.example.test',
    fetch: async (url, init) => {
      calls.push({ url: String(url), method: init.method, auth: init.headers.Authorization });
      return jsonResponse({ ok: true });
    },
  });

  await sandbox.sessions.list({ status: 'completed', from: 100, to: 200, limit: 20 });
  await sandbox.sessions.quote('ses_1', {
    direction: 'offramp', amount_kind: 'fiat', amount: '10000', asset: 'USDC', network: 'evm:8453', currency: 'NGN',
  });
  await sandbox.sessions.initiate('ses_1', { quote_id: 'qt_1', funding_mode: 'manual_transfer' });
  await sandbox.sessions.status('ses_1');
  await sandbox.sessions.receipt('ses_1');
  await sandbox.sessions.cancel('ses_1');
  await sandbox.sessions.markPaid('ses_1');
  await sandbox.sessions.submitTx('ses_1', '0x' + 'a'.repeat(64));
  await sandbox.sessions.claimAttempt('ses_1', 'client_ref_1234567890');
  await sandbox.sessions.reportAttempt('ses_1', 'att_1', { client_ref: 'client_ref_1234567890', state: 'cancelled' });
  await sandbox.sessions.simulate('ses_1', { status: 'completed' });
  await sandbox.links.retrieve('vip-pass');
  await sandbox.links.createSession('vip-pass', { asset: 'USDC' });
  await sandbox.catalog.assets();
  await sandbox.catalog.networks();
  await sandbox.catalog.corridors();
  await sandbox.banks.list({ q: 'opay' });
  await sandbox.banks.verify({ currency: 'NGN', account: { code: '058', account_number: '0123456789' } });

  assert.equal(calls.length, 18);
  assert.equal(calls[0].url, 'https://core.example.test/api/pay/v1/sessions?status=completed&from=100&to=200&limit=20');
  assert.equal(calls[6].url, 'https://core.example.test/api/pay/v1/sessions/ses_1/mark-paid');
  assert.equal(calls[7].url, 'https://core.example.test/api/pay/v1/sessions/ses_1/submit-tx');
  assert.equal(calls[11].auth, undefined);
  assert.equal(calls[12].auth, undefined);
  assert.equal(calls[16].url, 'https://core.example.test/api/pay/v1/banks?currency=NGN&q=opay');
});

test('verifyFulfillment enforces status, review_required, environment, reference, and decimal amount equality', async () => {
  let payload = {
    session_id: 'ses_ok',
    environment: 'live',
    status: 'completed',
    review_required: false,
    locked_parameters: {
      mode: 'checkout', direction: 'offramp', merchant_reference: 'INV-42', currency: 'NGN',
    },
    amounts: {
      exchange_rate: '1500', fiat_amount: '75000.0', crypto_amount: '0.000001',
      visible_fee_amount: '375.00', network_fee: '0', partner_fee: '0',
      total_to_pay: '0.000001', net_receive: '75000', fee_payer: 'customer',
      currency: 'NGN', asset: 'USDC', network: 'evm:8453',
    },
    created_at: 1, updated_at: 2, expires_at: 3,
  };
  const client = new OwlletPay({
    apiKey: 'ow_sk_live_abc',
    fetch: async () => jsonResponse(payload),
  });

  const verified = await client.verifyFulfillment('ses_ok', {
    merchantReference: 'INV-42',
    currency: 'NGN',
    expectedFiatAmount: '75000.00',
    expectedCryptoAmount: '1e-6',
  });
  assert.equal(verified.verified, true);

  payload = { ...payload, session_id: 'ses_wrong' };
  await assert.rejects(() => client.verifyFulfillment('ses_ok'), /session ID/i);

  payload = { ...payload, session_id: 'ses_ok', review_required: true };
  await assert.rejects(() => client.verifyFulfillment('ses_ok'), /manual review/i);

  payload = { ...payload, review_required: false, amounts: { ...payload.amounts, fiat_amount: '74999.99' } };
  await assert.rejects(
    () => client.verifyFulfillment('ses_ok', { expectedFiatAmount: '75000.00' }),
    /fiat amount/i,
  );
});

test('URL builders append tokens safely and validate publishable key prefix', () => {
  assert.equal(
    buildCheckoutUrl({ checkout_url: 'https://pay.owlletpay.com/checkout/ses_1', client_token: 'ow_cs_123' }, { theme: 'dark' }),
    'https://pay.owlletpay.com/checkout/ses_1?token=ow_cs_123&theme=dark',
  );
  assert.equal(
    buildWidgetUrl({ session_id: 'ses_2', client_token: 'ow_cs_456' }, 'ow_pk_test_xyz', { theme: 'light' }),
    'https://pay.owlletpay.com/widget?session=ses_2&key=ow_pk_test_xyz&token=ow_cs_456&theme=light',
  );
  assert.throws(
    () => buildWidgetUrl({ session_id: 'ses_2', client_token: 'ow_cs_456' }, 'ow_sk_test_wrong'),
    /ow_pk_/,
  );
});
