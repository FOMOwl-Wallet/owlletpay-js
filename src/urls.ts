import { OwlletPayError } from './errors.js';
import type { WidgetTheme } from './types.js';

export const DEFAULT_API_BASE_URL = 'https://core.owlletapp.com';
export const DEFAULT_CHECKOUT_BASE_URL = 'https://pay.owlletpay.com';

export function buildCheckoutUrl(
  input: { checkout_url: string; client_token: string },
  opts?: { theme?: WidgetTheme },
): string {
  if (!input.checkout_url || !input.client_token) {
    throw new OwlletPayError('INVALID_REQUEST', 400, 'checkout_url and client_token are required.');
  }
  const url = new URL(input.checkout_url);
  url.searchParams.set('token', input.client_token);
  if (opts?.theme) {
    url.searchParams.set('theme', opts.theme);
  }
  return url.toString();
}

export function buildWidgetUrl(
  input: { widget_url?: string; session_id: string; client_token: string },
  publishableKey: string,
  opts?: { theme?: WidgetTheme; baseUrl?: string },
): string {
  if (!input.session_id || !input.client_token || !publishableKey) {
    throw new OwlletPayError(
      'INVALID_REQUEST',
      400,
      'session_id, client_token, and publishableKey are required.',
    );
  }
  if (!/^ow_pk_(test|live)_/.test(publishableKey)) {
    throw new OwlletPayError(
      'INVALID_REQUEST',
      400,
      'publishableKey must start with ow_pk_test_ or ow_pk_live_.',
    );
  }
  const base = (opts?.baseUrl ?? DEFAULT_CHECKOUT_BASE_URL).replace(/\/+$/, '');
  const url = input.widget_url
    ? new URL(input.widget_url)
    : new URL(`${base}/widget`);
  url.searchParams.set('session', input.session_id);
  url.searchParams.set('key', publishableKey);
  url.searchParams.set('token', input.client_token);
  if (opts?.theme) {
    url.searchParams.set('theme', opts.theme);
  }
  return url.toString();
}

const NETWORK_ALIASES: Record<string, string> = {
  base: 'evm:8453',
  'evm:8453': 'evm:8453',
  bsc: 'evm:56',
  bep20: 'evm:56',
  'bnb-smart-chain': 'evm:56',
  'evm:56': 'evm:56',
  ethereum: 'evm:1',
  eth: 'evm:1',
  erc20: 'evm:1',
  'evm:1': 'evm:1',
  polygon: 'evm:137',
  matic: 'evm:137',
  'evm:137': 'evm:137',
  arbitrum: 'evm:42161',
  'arbitrum-one': 'evm:42161',
  'evm:42161': 'evm:42161',
  celo: 'evm:42220',
  'evm:42220': 'evm:42220',
  hyperevm: 'evm:999',
  'evm:999': 'evm:999',
  solana: 'solana:mainnet',
  sol: 'solana:mainnet',
  spl: 'solana:mainnet',
  'solana:mainnet': 'solana:mainnet',
  stellar: 'stellar:mainnet',
  'stellar:mainnet': 'stellar:mainnet',
  tron: 'tron:mainnet',
  trc20: 'tron:mainnet',
  'tron:mainnet': 'tron:mainnet',
};

export function normalizeCanonicalNetwork(network: string): string {
  const value = network.trim().toLowerCase();
  return Object.hasOwn(NETWORK_ALIASES, value) ? NETWORK_ALIASES[value] : value;
}
