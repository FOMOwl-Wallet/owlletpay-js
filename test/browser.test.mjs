import assert from 'node:assert/strict';
import test from 'node:test';
import { createPublicLinkClient, mountWidget } from '../dist/esm/browser.js';

function createFakeDom() {
  const listeners = new Map();
  const children = [];
  const fakeWindow = {
    addEventListener(type, fn) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    removeEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn));
    },
    dispatchMessage(event) {
      for (const fn of listeners.get('message') ?? []) fn(event);
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length;
    },
  };
  const fakeHost = {
    appendChild(el) {
      el.parentNode = fakeHost;
      children.push(el);
    },
    removeChild(el) {
      const idx = children.indexOf(el);
      if (idx >= 0) children.splice(idx, 1);
      el.parentNode = null;
    },
    children,
  };
  const fakeDoc = {
    createElement(tag) {
      assert.equal(tag, 'iframe');
      const attrs = {};
      return {
        tagName: 'IFRAME',
        src: '',
        title: '',
        style: {},
        attrs,
        contentWindow: { id: 'widget-win' },
        parentNode: null,
        setAttribute(k, v) { attrs[k] = v; },
        remove() { this.parentNode?.removeChild(this); },
      };
    },
    querySelector(sel) {
      return sel === '#widget' ? fakeHost : null;
    },
  };
  return { fakeWindow, fakeHost, fakeDoc };
}

test('mountWidget validates origin/source, clears ready timer, and cleans up on destroy', () => {
  const { fakeWindow, fakeHost, fakeDoc } = createFakeDom();
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = fakeWindow;
  globalThis.document = fakeDoc;

  try {
    const events = [];
    const widget = mountWidget('#widget', {
      sessionId: 'ses_w1',
      clientToken: 'ow_cs_token',
      publishableKey: 'ow_pk_test_123',
      theme: 'dark',
      readyTimeoutMs: 60_000,
      onReady: (e) => events.push(['ready', e.sessionId]),
      onCompleted: (e) => events.push(['completed', e.sessionId]),
      onKycRequired: (e) => events.push(['kyc', e.required_tier]),
    });

    assert.equal(widget.iframe.attrs.referrerpolicy, 'origin');
    assert.equal(widget.iframe.attrs.allow, 'clipboard-write');
    assert.equal(widget.url, 'https://pay.owlletpay.com/widget?session=ses_w1&key=ow_pk_test_123&token=ow_cs_token&theme=dark');
    assert.equal(fakeHost.children.length, 1);

    // Wrong origin -> ignored
    fakeWindow.dispatchMessage({
      origin: 'https://evil.example',
      source: widget.iframe.contentWindow,
      data: { source: 'owlletpay-widget', event: 'owlletpay:completed', sessionId: 'ses_w1' },
    });
    // Wrong source -> ignored
    fakeWindow.dispatchMessage({
      origin: 'https://pay.owlletpay.com',
      source: { id: 'other-win' },
      data: { source: 'owlletpay-widget', event: 'owlletpay:completed', sessionId: 'ses_w1' },
    });
    // Valid messages -> handled
    fakeWindow.dispatchMessage({
      origin: 'https://pay.owlletpay.com',
      source: widget.iframe.contentWindow,
      data: { source: 'owlletpay-widget', event: 'owlletpay:ready', sessionId: 'ses_w1' },
    });
    fakeWindow.dispatchMessage({
      origin: 'https://pay.owlletpay.com',
      source: widget.iframe.contentWindow,
      data: { source: 'owlletpay-widget', event: 'owlletpay:kyc_required', required_tier: 2 },
    });
    fakeWindow.dispatchMessage({
      origin: 'https://pay.owlletpay.com',
      source: widget.iframe.contentWindow,
      data: { source: 'owlletpay-widget', event: 'owlletpay:completed', sessionId: 'ses_w1' },
    });

    assert.deepEqual(events, [['ready', 'ses_w1'], ['kyc', 2], ['completed', 'ses_w1']]);

    widget.destroy();
    assert.equal(fakeHost.children.length, 0);
    assert.equal(fakeWindow.listenerCount('message'), 0);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('createPublicLinkClient calls unauthenticated payment link endpoints', async () => {
  const calls = [];
  const client = createPublicLinkClient({
    baseUrl: 'https://core.example.test',
    fetch: async (url, init) => {
      calls.push({ url: String(url), auth: init.headers.Authorization, body: init.body });
      return new Response(JSON.stringify({ slug: 'vip-pass', revision: 3 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  await client.retrieve('vip-pass');
  await client.createSession('vip-pass', { expected_revision: 3, asset: 'USDC' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].auth, undefined);
  assert.equal(calls[1].auth, undefined);
  const body = JSON.parse(calls[1].body);
  assert.equal(typeof body.idempotency_key, 'string');
  assert.ok(body.idempotency_key.length >= 16);
});
