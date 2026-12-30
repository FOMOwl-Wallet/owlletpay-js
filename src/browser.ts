import { OwlletPayError } from './errors.js';
import { generateIdempotencyKey, requestJson, type FetchLike } from './http.js';
import type {
  CreateLinkSessionInput,
  PublicPaymentLink,
  RequestOptions,
  SessionCreatedResponse,
  WidgetEventPayloadMap,
  WidgetMessage,
  WidgetTheme,
} from './types.js';
import {
  buildCheckoutUrl,
  buildWidgetUrl,
  DEFAULT_API_BASE_URL,
  DEFAULT_CHECKOUT_BASE_URL,
} from './urls.js';

export { buildCheckoutUrl, buildWidgetUrl, OwlletPayError };
export type * from './types.js';

export interface OpenCheckoutOptions {
  checkoutUrl: string;
  clientToken: string;
  theme?: WidgetTheme;
}

export function openCheckout(options: OpenCheckoutOptions): string {
  const url = buildCheckoutUrl(
    { checkout_url: options.checkoutUrl, client_token: options.clientToken },
    { theme: options.theme },
  );
  if (typeof window !== 'undefined' && typeof window.location?.assign === 'function') {
    window.location.assign(url);
  }
  return url;
}

export interface WidgetCallbacks {
  onReady?: (event: WidgetEventPayloadMap['owlletpay:ready']) => void;
  onStatus?: (event: WidgetEventPayloadMap['owlletpay:status']) => void;
  onCompleted?: (event: WidgetEventPayloadMap['owlletpay:completed']) => void;
  onFailed?: (event: WidgetEventPayloadMap['owlletpay:failed']) => void;
  onError?: (event: WidgetEventPayloadMap['owlletpay:error']) => void;
  onKycRequired?: (event: WidgetEventPayloadMap['owlletpay:kyc_required']) => void;
  onTrackingError?: (event: WidgetEventPayloadMap['owlletpay:tracking_error']) => void;
  onEvent?: (event: WidgetMessage) => void;
  onReadyTimeout?: () => void;
}

export interface MountWidgetOptions extends WidgetCallbacks {
  sessionId: string;
  clientToken: string;
  publishableKey: string;
  widgetUrl?: string;
  theme?: WidgetTheme;
  baseUrl?: string;
  title?: string;
  readyTimeoutMs?: number;
  className?: string;
  style?: Partial<CSSStyleDeclaration>;
}

export interface MountedWidget {
  iframe: HTMLIFrameElement;
  url: string;
  destroy: () => void;
}

function resolveContainer(target: string | HTMLElement): HTMLElement {
  if (typeof target === 'string') {
    const el = document.querySelector(target);
    if (!el) {
      throw new OwlletPayError('INVALID_REQUEST', 400, `Widget container not found: ${target}`);
    }
    return el as HTMLElement;
  }
  return target;
}

export function mountWidget(
  container: string | HTMLElement,
  options: MountWidgetOptions,
): MountedWidget {
  const host = resolveContainer(container);
  const url = buildWidgetUrl(
    {
      widget_url: options.widgetUrl,
      session_id: options.sessionId,
      client_token: options.clientToken,
    },
    options.publishableKey,
    { theme: options.theme, baseUrl: options.baseUrl },
  );
  const expectedOrigin = new URL(url).origin;

  const iframe = document.createElement('iframe');
  iframe.src = url;
  iframe.title = options.title ?? 'OwlletPay Widget';
  iframe.setAttribute('referrerpolicy', 'origin');
  iframe.setAttribute('allow', 'clipboard-write');
  if (options.className) {
    iframe.className = options.className;
  }

  iframe.style.width = options.style?.width ?? '100%';
  iframe.style.maxWidth = options.style?.maxWidth ?? '860px';
  iframe.style.height = options.style?.height ?? '680px';
  iframe.style.border = options.style?.border ?? '0';
  iframe.style.borderRadius = options.style?.borderRadius ?? '16px';
  if (options.style) {
    Object.assign(iframe.style, options.style);
  }

  const timeoutMs = options.readyTimeoutMs ?? 30_000;
  let readyTimer: ReturnType<typeof setTimeout> | undefined;
  let destroyed = false;

  const clearReadyTimer = () => {
    if (readyTimer !== undefined) {
      clearTimeout(readyTimer);
      readyTimer = undefined;
    }
  };

  if (timeoutMs > 0) {
    readyTimer = setTimeout(() => {
      readyTimer = undefined;
      if (!destroyed) options.onReadyTimeout?.();
    }, timeoutMs);
  }

  const onMessage = (event: MessageEvent) => {
    if (destroyed) return;
    if (event.source !== iframe.contentWindow) return;
    if (event.origin !== expectedOrigin) return;
    const data = event.data as Partial<WidgetMessage> | null;
    if (!data || typeof data !== 'object' || data.source !== 'owlletpay-widget') return;
    if (typeof data.event !== 'string') return;

    const msg = data as WidgetMessage;
    options.onEvent?.(msg);

    switch (msg.event) {
      case 'owlletpay:ready':
        clearReadyTimer();
        options.onReady?.(msg);
        break;
      case 'owlletpay:status':
        options.onStatus?.(msg);
        break;
      case 'owlletpay:completed':
        options.onCompleted?.(msg);
        break;
      case 'owlletpay:failed':
        options.onFailed?.(msg);
        break;
      case 'owlletpay:error':
        options.onError?.(msg);
        break;
      case 'owlletpay:kyc_required':
        options.onKycRequired?.(msg);
        break;
      case 'owlletpay:tracking_error':
        options.onTrackingError?.(msg);
        break;
    }
  };

  window.addEventListener('message', onMessage);
  host.appendChild(iframe);

  return {
    iframe,
    url,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      clearReadyTimer();
      window.removeEventListener('message', onMessage);
      if (iframe.parentNode === host) {
        host.removeChild(iframe);
      } else {
        iframe.remove();
      }
    },
  };
}

export interface PublicLinkClientOptions {
  baseUrl?: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

export function createPublicLinkClient(options: PublicLinkClientOptions = {}) {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new OwlletPayError('INVALID_REQUEST', 400, 'No fetch implementation available.');
  }
  const config = {
    baseUrl: (options.baseUrl ?? DEFAULT_API_BASE_URL).replace(/\/+$/, ''),
    fetchImpl,
    timeoutMs: options.timeoutMs ?? 30_000,
    maxRetries: 1,
  };

  return {
    retrieve: (slug: string, reqOpts?: RequestOptions): Promise<PublicPaymentLink> =>
      requestJson<PublicPaymentLink>(config, {
        method: 'GET',
        path: `/api/pay/v1/links/${encodeURIComponent(slug)}`,
        auth: false,
        options: reqOpts,
      }),
    createSession: (
      slug: string,
      input: CreateLinkSessionInput = {},
      reqOpts?: RequestOptions,
    ): Promise<SessionCreatedResponse> =>
      requestJson<SessionCreatedResponse>(config, {
        method: 'POST',
        path: `/api/pay/v1/links/${encodeURIComponent(slug)}/sessions`,
        body: {
          ...input,
          idempotency_key: input.idempotency_key ?? generateIdempotencyKey(),
        },
        auth: false,
        options: reqOpts,
      }),
  };
}

export { DEFAULT_API_BASE_URL, DEFAULT_CHECKOUT_BASE_URL };
