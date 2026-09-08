// ============================================================================
// OutboundEmailProvider abstraction (Phase 5.5). Provider code lives behind an
// interface so tests use a fake provider and never call a real network service.
// Errors carry a safe code (never response bodies / credentials) plus a
// retryable flag the queue runner uses to retry transient rate-limit/5xx.
// ============================================================================

export type OutboundProviderName = "GMAIL";

export interface OutboundEmailMessage {
  to: string;
  from: string;
  subject: string;
  body: string;
}

export interface OutboundSendResult {
  provider: OutboundProviderName | string;
  providerMessageId: string | null;
}

export interface OutboundEmailProvider {
  send(input: OutboundEmailMessage): Promise<OutboundSendResult>;
}

// Safe error code: DB/UI chi luu code (khong bao gio log raw response, secret,
// hay PII). retryable=true chi cho transient failures (rate limit/5xx/network).
export class OutboundProviderError extends Error {
  constructor(
    public readonly code: string,
    public readonly retryable: boolean,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "OutboundProviderError";
  }
}
