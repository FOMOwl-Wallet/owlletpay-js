import { useEffect, useRef, type CSSProperties } from 'react';
import { mountWidget, type WidgetCallbacks } from './browser.js';
import type { WidgetTheme } from './types.js';

export interface OwlletPayWidgetProps extends WidgetCallbacks {
  sessionId: string;
  clientToken: string;
  publishableKey: string;
  widgetUrl?: string;
  theme?: WidgetTheme;
  baseUrl?: string;
  title?: string;
  readyTimeoutMs?: number;
  className?: string;
  style?: CSSProperties;
}

export function OwlletPayWidget(props: OwlletPayWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef<WidgetCallbacks>({});

  callbacksRef.current = {
    onReady: props.onReady,
    onStatus: props.onStatus,
    onCompleted: props.onCompleted,
    onFailed: props.onFailed,
    onError: props.onError,
    onKycRequired: props.onKycRequired,
    onTrackingError: props.onTrackingError,
    onEvent: props.onEvent,
    onReadyTimeout: props.onReadyTimeout,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mounted = mountWidget(el, {
      sessionId: props.sessionId,
      clientToken: props.clientToken,
      publishableKey: props.publishableKey,
      widgetUrl: props.widgetUrl,
      theme: props.theme,
      baseUrl: props.baseUrl,
      title: props.title,
      readyTimeoutMs: props.readyTimeoutMs,
      onReady: (e) => callbacksRef.current.onReady?.(e),
      onStatus: (e) => callbacksRef.current.onStatus?.(e),
      onCompleted: (e) => callbacksRef.current.onCompleted?.(e),
      onFailed: (e) => callbacksRef.current.onFailed?.(e),
      onError: (e) => callbacksRef.current.onError?.(e),
      onKycRequired: (e) => callbacksRef.current.onKycRequired?.(e),
      onTrackingError: (e) => callbacksRef.current.onTrackingError?.(e),
      onEvent: (e) => callbacksRef.current.onEvent?.(e),
      onReadyTimeout: () => callbacksRef.current.onReadyTimeout?.(),
    });

    return () => mounted.destroy();
  }, [
    props.sessionId,
    props.clientToken,
    props.publishableKey,
    props.widgetUrl,
    props.theme,
    props.baseUrl,
    props.title,
    props.readyTimeoutMs,
  ]);

  return (
    <div
      ref={containerRef}
      className={props.className}
      style={props.style}
      data-owlletpay-widget-container=""
    />
  );
}
