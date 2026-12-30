# `@owllet/pay-sdk`

TypeScript and JavaScript SDK for integrating OwlletPay into your backend, web app, or React frontend.

It covers the four ways merchants and partners integrate with `/api/pay/v1`:

- **Hosted Checkout** (`mode: 'checkout'`): redirect shoppers to `pay.owlletpay.com` with your locked bank or wallet.
- **Embeddable Widget** (`mode: 'widget_onramp' | 'widget_offramp'`): mount the buy/withdraw flow inside your site or app with email sign-in, tiered verification, and EVM/Solana wallet signing.
- **Payment Links**: fetch public link details and open a checkout session from a link slug.
- **Headless API**: quote, initiate, submit a signed transaction hash, check status, and verify webhooks from your own UI.

Requires Node.js 20+ on the server. No runtime dependencies.

## Install

```bash
npm install @owllet/pay-sdk
```

Pick the subpath that matches where your code runs:

- `@owllet/pay-sdk` - Node.js server client, URL helpers, and webhook verification
- `@owllet/pay-sdk/webhooks` - standalone webhook verification if you only need signatures
- `@owllet/pay-sdk/browser` - iframe embed, checkout redirect, and public payment link helper
- `@owllet/pay-sdk/react` - `<OwlletPayWidget />` wrapper for React 18 and 19

## Hosted Checkout (server redirect)

Create the session on your backend with your secret key (`ow_sk_test_*` for sandbox, `ow_sk_live_*` for live). Never expose secret keys to the browser.

```ts
import { OwlletPay, buildCheckoutUrl } from '@owllet/pay-sdk';

const owllet = new OwlletPay({
  apiKey: process.env.OWLLET_SECRET_KEY!,
});

// Shopper pays USDC on Base; you receive NGN in your locked bank account
const session = await owllet.sessions.create({
  mode: 'checkout',
  direction: 'offramp',
  merchant_reference: 'INV-1049',
  amount: '75000.00',
  amount_kind: 'fiat',
  currency: 'NGN',
  asset: 'USDC',
  network: 'evm:8453',
  bank: {
    code: '058',
    account_number: '0123456789',
    account_name: 'SANDBOX TEST ACCOUNT',
  },
  return_url: 'https://yourstore.com/orders/1049/thanks',
  cancel_url: 'https://yourstore.com/orders/1049',
});

const url = buildCheckoutUrl(
  { checkout_url: session.checkout_url!, client_token: session.client_token },
  { theme: 'light' },
);

// Redirect top-level (do not put Hosted Checkout inside an iframe)
res.redirect(303, url);
```

Stellar (`stellar:mainnet`, `USDC`) works on Hosted Checkout only. Widget sessions reject it up front.

## Verifying webhooks before you fulfill

Never fulfill from `return_url` or an iframe message, since a user can close the tab early or fake a client callback. Verify the raw request body signature with your webhook secret, deduplicate by `event_id`, and call `verifyFulfillment()`.

```ts
import express from 'express';
import { OwlletPay } from '@owllet/pay-sdk';

const app = express();
const owllet = new OwlletPay({ apiKey: process.env.OWLLET_SECRET_KEY! });

app.post(
  '/webhooks/owlletpay',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    let event;
    try {
      event = owllet.webhooks.constructEvent({
        secret: process.env.OWLLET_WEBHOOK_SECRET!,
        headers: req.headers,
        rawBody: req.body, // must be the raw Buffer, not parsed JSON
      });
    } catch {
      return res.status(400).send('Invalid signature');
    }

    if (await alreadyProcessed(event.event_id)) {
      return res.status(200).send('ok');
    }

    if (event.event_type === 'session.completed' && event.data.session_id) {
      const { session } = await owllet.verifyFulfillment(event.data.session_id, {
        merchantReference: event.data.merchant_reference,
        currency: 'NGN',
        expectedFiatAmount: '75000.00',
      });
      await markOrderPaid(session.locked_parameters.merchant_reference, session.session_id);
    }

    await saveProcessedEvent(event.event_id);
    return res.status(200).send('ok');
  },
);
```

`verifyFulfillment()` checks that the session matches your SDK environment, has `status === 'completed'`, has `review_required === false`, and matches your expected reference, currency, and exact decimal amount (including scientific notation like `1e-6`).

## Embeddable Widget

Create a `widget_onramp` or `widget_offramp` session on your server, pass `session_id` and `client_token` to your frontend, and mount the widget with your publishable key (`ow_pk_*`). Make sure your domain is listed under Allowed Origins in the dashboard.

### Vanilla JS

```ts
import { mountWidget } from '@owllet/pay-sdk/browser';

const widget = mountWidget('#owllet-widget', {
  sessionId: session.session_id,
  clientToken: session.client_token,
  publishableKey: 'ow_pk_test_...',
  theme: 'dark',
  onCompleted: ({ sessionId }) => refreshOrderOnServer(sessionId),
  onReadyTimeout: () => showReloadButton(), // fires after 30s if iframe never sends ready
});

// When leaving the page
widget.destroy();
```

### React

```tsx
import { OwlletPayWidget } from '@owllet/pay-sdk/react';

export function RampView({ session }: { session: { session_id: string; client_token: string } }) {
  return (
    <OwlletPayWidget
      sessionId={session.session_id}
      clientToken={session.client_token}
      publishableKey={process.env.NEXT_PUBLIC_OWLLET_PK!}
      theme="dark"
      onCompleted={({ sessionId }) => refreshOrderOnServer(sessionId)}
    />
  );
}
```

## Headless flow & native signing

If you render your own UI (or use `funding_mode: 'host_managed'` in a wallet app), walk through quote → initiate → submit hash:

```ts
const quote = await owllet.sessions.quote(session.session_id, {
  direction: 'offramp',
  amount_kind: 'fiat',
  amount: '50000.00',
  asset: 'USDC',
  network: 'solana:mainnet',
  currency: 'NGN',
});

const initiated = await owllet.sessions.initiate(session.session_id, {
  quote_id: quote.quote_id,
  funding_mode: 'host_managed',
  refund_wallet: userSolanaAddress,
  bank: { code: '058', account_number: '0123456789' },
});

// Sign initiated.instructions in your wallet, then tell OwlletPay the hash
await owllet.sessions.submitTx(session.session_id, txSignature);
```

For manual transfers where the user pays a QR address or virtual bank account, call `owllet.sessions.markPaid(session.session_id)` after they confirm payment.

## Payment Links (browser-safe)

No secret key needed to read a public link or open a checkout session from its slug:

```ts
import { createPublicLinkClient } from '@owllet/pay-sdk/browser';

const links = createPublicLinkClient();
const link = await links.retrieve('vip-pass');
const session = await links.createSession('vip-pass', {
  expected_revision: link.revision,
  asset: 'USDC',
  network: link.network,
});
```

An `idempotency_key` UUID is generated automatically when omitted.

## Sandbox testing

Use an `ow_sk_test_*` key, generate payment instructions first, then trigger a simulated outcome:

```ts
await owllet.sessions.simulate(session.session_id, { status: 'completed' });
```

Calling `simulate()` with a live key (`ow_sk_live_*`) throws immediately without touching the network.

## Retries & timeouts

Requests time out after 30 seconds by default (`timeoutMs`). `GET` calls and `POST` calls carrying an `Idempotency-Key` retry up to 2 times (`maxRetries`) on `429`, `502`, `503`, `504`, and network errors. `sessions.create` and `sessions.initiate` attach a UUID `Idempotency-Key` automatically if you don't pass one.

## License

MIT © FOMOwl Limited
