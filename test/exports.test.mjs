import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);

test('ESM and CJS builds load cleanly for all four entrypoints', async () => {
  const esmMain = await import('../dist/esm/index.js');
  const esmWebhooks = await import('../dist/esm/webhooks.js');
  const esmBrowser = await import('../dist/esm/browser.js');
  const esmReact = await import('../dist/esm/react.js');

  assert.equal(typeof esmMain.OwlletPay, 'function');
  assert.equal(typeof esmWebhooks.constructWebhookEvent, 'function');
  assert.equal(typeof esmBrowser.mountWidget, 'function');
  assert.equal(typeof esmReact.OwlletPayWidget, 'function');

  const cjsMain = require('../dist/cjs/index.js');
  const cjsWebhooks = require('../dist/cjs/webhooks.js');
  const cjsBrowser = require('../dist/cjs/browser.js');
  const cjsReact = require('../dist/cjs/react.js');

  assert.equal(typeof cjsMain.OwlletPay, 'function');
  assert.equal(typeof cjsWebhooks.constructWebhookEvent, 'function');
  assert.equal(typeof cjsBrowser.mountWidget, 'function');
  assert.equal(typeof cjsReact.OwlletPayWidget, 'function');
});

test('SDK source only targets public /api/pay/v1 routes and official OwlletPay hosts', () => {
  const srcFiles = fs.readdirSync(path.join(ROOT, 'src')).map((f) => path.join(ROOT, 'src', f));
  const allowedHosts = new Set(['https://core.owlletapp.com', 'https://pay.owlletpay.com']);

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const apiPaths = content.match(/\/api\/[a-z0-9/_-]+/gi) ?? [];
    for (const apiPath of apiPaths) {
      assert.equal(apiPath.startsWith('/api/pay/v1/'), true, `Unexpected API path ${apiPath} in ${file}`);
    }
    const hosts = content.match(/https:\/\/[a-z0-9.-]+/gi) ?? [];
    for (const host of hosts) {
      assert.equal(allowedHosts.has(host), true, `Unexpected host ${host} in ${file}`);
    }
  }
});
