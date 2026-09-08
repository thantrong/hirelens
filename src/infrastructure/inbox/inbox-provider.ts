export type InboxProviderName = "GMAIL";

export interface InboxAttachment {
  providerAttachmentId: string | null;
  fileName: string;
  mimeType: string;
  size: number;
  inline: boolean;
  data?: Buffer;
  ignoredReason?: string;
}

export interface InboxMessage {
  provider: InboxProviderName;
  providerMessageId: string;
  sender: string;
  recipients: string[];
  subject: string | null;
  receivedAt: Date;
  attachments: InboxAttachment[];
}

export interface InboxMessageFailure {
  providerMessageId: string;
  error: string;
}

export interface InboxFetchResult {
  messages: InboxMessage[];
  failures: InboxMessageFailure[];
}

export interface InboxProvider {
  fetchMessages(input: {
    mailboxAddress: string;
    maxResults?: number;
  }): Promise<InboxFetchResult>;
}

export class InboxProviderError extends Error {
  constructor(
    public readonly code: string,
    public readonly retryable: boolean,
  ) {
    super(code);
    this.name = "InboxProviderError";
  }
}
