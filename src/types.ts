export type OwlletEnvironment = 'live' | 'sandbox';
export type SessionMode = 'checkout' | 'widget_onramp' | 'widget_offramp';
export type PaymentDirection = 'onramp' | 'offramp';
export type AmountKind = 'fiat' | 'crypto';
export type FundingMode = 'manual_transfer' | 'wallet_connect' | 'host_managed';
export type DestinationMode = 'merchant_locked' | 'user_provided';
export type FeePayer = 'customer' | 'merchant';
export type WidgetTheme = 'light' | 'dark';
export type SupportedAsset = 'USDC' | 'USDT' | 'BNB' | 'ETH' | 'SOL' | 'EURC' | 'cNGN';

export type SessionStatus =
  | 'created'
  | 'quoted'
  | 'awaiting_payment'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'expired'
  | 'review_required';

export type ReceiptDeliveryStatus =
  | 'waiting'
  | 'queued'
  | 'sending'
  | 'accepted'
  | 'unknown'
  | 'failed'
  | 'cancelled';

export type AttemptState =
  | 'signing_started'
  | 'awaiting_wallet_result'
  | 'broadcast_evidence_received'
  | 'outcome_uncertain'
  | 'reconciled'
  | 'cancelled';

export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'AUTH_REQUIRED'
  | 'KYC_REQUIRED'
  | 'QUOTE_INVALIDATED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'PROVIDER_UNAVAILABLE'
  | 'SERVICE_UNAVAILABLE'
  | (string & {});

export interface ErrorEnvelope {
  error: ErrorCode;
  message: string;
  timestamp: string;
  details?: Record<string, unknown>;
}

export interface BankAccountInput {
  code: string;
  account_number: string;
  account_name?: string;
}

export interface SessionBindingBase {
  merchant_reference: string;
  currency: 'NGN';
  amount?: string | null;
  amount_kind?: AmountKind;
  asset?: SupportedAsset | string | null;
  network?: string | null;
  min_amount?: string | null;
  max_amount?: string | null;
  sender?: Record<string, unknown> | null;
  funding_mode?: FundingMode | null;
  allowed_funding_modes?: FundingMode[] | null;
  destination_mode?: DestinationMode | null;
  destination_wallet?: string | null;
  refund_wallet?: string | null;
  bank?: BankAccountInput | null;
  refund_bank?: BankAccountInput | null;
  return_url?: string | null;
  cancel_url?: string | null;
  metadata?: Record<string, unknown> | null;
  external_user_id?: string | null;
  customer_email?: string | null;
  customer_kyc_tier?: 0 | 1 | 2 | 3 | null;
}

export interface CheckoutOnrampInput extends SessionBindingBase {
  mode: 'checkout';
  direction: 'onramp';
  amount: string;
  asset: SupportedAsset | string;
  network: string;
  destination_wallet: string;
}

export interface CheckoutOfframpInput extends SessionBindingBase {
  mode: 'checkout';
  direction: 'offramp';
  amount: string;
  asset: SupportedAsset | string;
  network: string;
  bank: BankAccountInput;
}

export interface WidgetOnrampInput extends SessionBindingBase {
  mode: 'widget_onramp';
  direction: 'onramp';
}

export interface WidgetOfframpInput extends SessionBindingBase {
  mode: 'widget_offramp';
  direction: 'offramp';
}

export type CreateSessionInput =
  | CheckoutOnrampInput
  | CheckoutOfframpInput
  | WidgetOnrampInput
  | WidgetOfframpInput;

export interface SessionBinding extends SessionBindingBase {
  mode: SessionMode;
  direction: PaymentDirection;
}

export interface PublicAmounts {
  exchange_rate: string;
  fiat_amount: string;
  crypto_amount: string;
  visible_fee_amount: string;
  network_fee: string;
  partner_fee: string;
  total_to_pay: string;
  net_receive: string;
  fee_payer: FeePayer;
  currency: string;
  asset: string;
  network: string;
}

export interface BankTransferInstructions {
  type: 'bank_transfer';
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  exact_amount: string | null;
  currency: string;
  expires_at: number | null;
}

export interface CryptoDepositInstructions {
  type: 'crypto_deposit';
  funding_mode: 'manual_transfer';
  address: string;
  network: string;
  asset: string;
  exact_amount: string;
  exact_amount_raw: string;
  expires_at: number | null;
  qr_payload: string;
  qr_payload_type: string;
  sandbox?: boolean;
}

export interface UnsignedTransactionInstructions {
  type: 'unsigned_transaction';
  funding_mode?: 'wallet_connect' | 'host_managed';
  network?: string;
  token_contract?: string;
  to?: string;
  recipient?: string;
  data?: string;
  value?: string;
  asset?: string;
  token_decimals?: number;
  exact_amount?: string;
  exact_amount_raw?: string;
  expires_at?: number | null;
  [key: string]: unknown;
}

export interface UnsignedSolanaInstructions {
  type: 'unsigned_instructions';
  funding_mode?: 'wallet_connect' | 'host_managed';
  network?: string;
  token_contract?: string;
  to?: string;
  instructions?: unknown[];
  asset?: string;
  token_decimals?: number;
  exact_amount?: string;
  exact_amount_raw?: string;
  expires_at?: number | null;
  fee_payer?: string;
  [key: string]: unknown;
}

export type PaymentInstructions =
  | BankTransferInstructions
  | CryptoDepositInstructions
  | UnsignedTransactionInstructions
  | UnsignedSolanaInstructions;

export interface SessionCreatedResponse {
  session_id: string;
  client_token: string;
  checkout_url?: string;
  widget_url?: string;
  session_url?: string;
  expires_at: number;
  environment: OwlletEnvironment;
  locked_parameters: SessionBinding;
}

export interface SessionViewResponse {
  session_id: string;
  environment: OwlletEnvironment;
  status: SessionStatus;
  amounts?: PublicAmounts | null;
  locked_parameters: SessionBinding;
  instructions?: PaymentInstructions | null;
  tx_hash?: string | null;
  review_required: boolean;
  created_at: number;
  updated_at: number;
  expires_at: number;
  funded_at?: number | null;
  completed_at?: number | null;
}

export interface ListSessionsParams {
  status?: SessionStatus;
  mode?: SessionMode;
  merchant_reference?: string;
  from?: number;
  to?: number;
  page?: number;
  limit?: number;
}

export interface ListSessionsResponse {
  data: SessionViewResponse[];
  page: number;
  limit: number;
}

export interface QuoteRequest {
  direction: PaymentDirection;
  amount_kind: AmountKind;
  amount: string;
  asset: string;
  network: string;
  currency: 'NGN';
}

export interface QuoteResponse extends PublicAmounts {
  quote_id: string;
  session_id: string;
  quote_expires_at: number;
  visible_fee_percent?: string;
  manual_transfer_only?: boolean;
  requires_refund_bank?: boolean;
  requires_verified_sender?: boolean;
}

export interface InitiateRequest {
  quote_id: string;
  funding_mode?: FundingMode;
  destination_wallet?: string;
  refund_wallet?: string;
  bank?: BankAccountInput;
  refund_bank?: BankAccountInput;
}

export interface ProgressStep {
  step: string;
  completed: boolean;
  active?: boolean;
}

export interface PaymentAttemptView {
  attempt_id: string;
  state: AttemptState;
  lease_until: number;
  blocking: boolean;
}

export interface SessionStatusResponse {
  session_id: string;
  status: SessionStatus;
  progress: ProgressStep[];
  payment_submitted: boolean;
  can_correct_tx?: boolean;
  revision: number;
  tx_hash?: string | null;
  submitted_tx_hash?: string | null;
  verified_tx_hash?: string | null;
  anomaly_ack?: boolean;
  payment_attempt?: PaymentAttemptView | null;
  updated_at: number;
  funded_at?: number | null;
  instructions?: PaymentInstructions | null;
  expires_at: number;
  completed_at?: number | null;
  review_required: boolean;
}

export interface ReceiptBankView {
  name: string;
  account_number: string;
  account_name: string;
}

export interface ReceiptResponse {
  session_id: string;
  merchant_reference: string;
  status: SessionStatus;
  environment: OwlletEnvironment;
  direction: PaymentDirection;
  bank?: ReceiptBankView | null;
  quote?: PublicAmounts | null;
  review_required: boolean;
  verified_tx_hash?: string | null;
  submitted_tx_hash?: string | null;
  receipt_delivery?: ReceiptDeliveryStatus | null;
  transaction_hash?: string | null;
  created_at: number;
  payment_received_at?: number | null;
  completed_at?: number | null;
  progress: ProgressStep[];
}

export interface CancelSessionResponse {
  session_id: string;
  status: SessionStatus;
}

export interface ClientActionResponse {
  session_id: string;
  verification: 'pending_provider_reconciliation' | (string & {});
}

export interface ClaimAttemptResponse {
  attempt_id: string;
  state: AttemptState;
  lease_until: number;
  owned: boolean;
}

export interface ReportAttemptInput {
  client_ref: string;
  state: 'awaiting_wallet_result' | 'cancelled' | 'outcome_uncertain';
}

export interface SimulateRequest {
  status?: 'processing' | 'completed' | 'failed' | 'expired';
  tx_hash?: string;
}

export interface PublicPaymentLink {
  revision: number;
  slug: string;
  title: string;
  description?: string | null;
  link_type: 'fixed' | 'flexible';
  amount?: string | null;
  currency: string;
  assets: string[];
  direction: PaymentDirection;
  network: string;
}

export interface CreateLinkSessionInput {
  expected_revision?: number;
  idempotency_key?: string;
  network?: string;
  amount?: string;
  asset?: string;
  customer_email?: string;
}

export interface AssetsResponse {
  assets: string[];
  availability: string;
  environment: OwlletEnvironment;
}

export interface NetworksResponse {
  networks: string[];
  availability: string;
}

export interface CorridorsResponse {
  currencies: string[];
  availability: string;
}

export interface BankDirectoryItem {
  code: string;
  name: string;
  logo_url?: string;
}

export interface BanksResponse {
  banks: BankDirectoryItem[];
}

export interface BankVerifyInput {
  currency: 'NGN';
  account: BankAccountInput;
}

export interface BankVerifyResponse {
  account_name: string;
  account_number: string;
  bank_code: string;
}

export type WebhookEventType =
  | 'session.review_required'
  | 'session.anomaly.payout_reversed_after_settlement'
  | 'session.anomaly.refund_after_settlement'
  | 'session.anomaly.late_provider_completion'
  | 'session.anomaly.late_provider_funding'
  | 'webhook.test'
  | 'session.processing'
  | 'session.completed'
  | 'session.failed'
  | 'session.expired';

export interface WebhookEventData {
  session_id?: string;
  merchant_reference?: string;
  mode?: SessionMode | string;
  currency?: string;
  status?: SessionStatus | string;
  completed_at?: number | null;
}

export interface WebhookEventPayload {
  event_id: string;
  event_type: WebhookEventType;
  environment: OwlletEnvironment;
  created_at: number;
  data: WebhookEventData;
}

export interface RequestOptions {
  idempotencyKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type WidgetEventName =
  | 'owlletpay:ready'
  | 'owlletpay:status'
  | 'owlletpay:completed'
  | 'owlletpay:tracking_error'
  | 'owlletpay:failed'
  | 'owlletpay:error'
  | 'owlletpay:kyc_required';

export interface WidgetEventPayloadMap {
  'owlletpay:ready': { source: 'owlletpay-widget'; event: 'owlletpay:ready'; sessionId?: string };
  'owlletpay:status': {
    source: 'owlletpay-widget';
    event: 'owlletpay:status';
    sessionId?: string;
    status?: SessionStatus | string;
  };
  'owlletpay:completed': {
    source: 'owlletpay-widget';
    event: 'owlletpay:completed';
    sessionId?: string;
    status?: SessionStatus | string;
  };
  'owlletpay:tracking_error': {
    source: 'owlletpay-widget';
    event: 'owlletpay:tracking_error';
    sessionId?: string;
  };
  'owlletpay:failed': {
    source: 'owlletpay-widget';
    event: 'owlletpay:failed';
    sessionId?: string;
    status?: SessionStatus | string;
  };
  'owlletpay:error': {
    source: 'owlletpay-widget';
    event: 'owlletpay:error';
    sessionId?: string;
    reason?: string;
  };
  'owlletpay:kyc_required': {
    source: 'owlletpay-widget';
    event: 'owlletpay:kyc_required';
    required_tier?: number;
  };
}

export type WidgetMessage = WidgetEventPayloadMap[WidgetEventName];
