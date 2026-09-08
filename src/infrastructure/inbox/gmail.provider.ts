import { MAX_RESUME_SIZE } from "@/services/resume.service";
import { resolveGmailOAuth } from "@/services/system-settings.service";
import {
  InboxProviderError,
  type InboxAttachment,
  type InboxFetchResult,
  type InboxMessage,
  type InboxProvider,
} from "@/infrastructure/inbox/inbox-provider";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const PDF = "application/pdf";
const DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
// Phase 5.6: CV anh dinh kem email cung duoc chap nhan (parse bang AI vision).
const IMAGE_JPEG = "image/jpeg";
const IMAGE_PNG = "image/png";
const IMAGE_WEBP = "image/webp";

type FetchLike = typeof fetch;

interface GmailHeader {
  name?: string;
  value?: string;
}

export interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { attachmentId?: string; size?: number; data?: string };
  parts?: GmailPart[];
}

interface GmailMessageResponse {
  id?: string;
  internalDate?: string;
  payload?: GmailPart;
}

interface GmailProviderConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: FetchLike;
}

function decodeBase64Url(value: string): Buffer {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64");
}

function header(part: GmailPart, name: string): string | undefined {
  return part.headers?.find(
    (item) => item.name?.toLowerCase() === name.toLowerCase(),
  )?.value;
}

function splitAddresses(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((address) => address.trim())
    .filter(Boolean);
}

// Inline = anh/logo nhúng trong noi dung thu (co Content-ID hoac disposition
// inline). Phase 5.6: KHONG con coi moi image/* la inline - anh co filename va
// khong co Content-ID duoc xem la CV anh dinh kem hop le.
function isInlinePart(part: GmailPart): boolean {
  const disposition = header(part, "Content-Disposition")?.toLowerCase() ?? "";
  return (
    disposition.startsWith("inline") || Boolean(header(part, "Content-ID"))
  );
}

function allowedMime(mimeType: string): boolean {
  return (
    mimeType === PDF ||
    mimeType === DOCX ||
    mimeType === IMAGE_JPEG ||
    mimeType === IMAGE_PNG ||
    mimeType === IMAGE_WEBP
  );
}

export function collectGmailAttachmentParts(payload?: GmailPart): GmailPart[] {
  if (!payload) return [];
  const found: GmailPart[] = [];
  const visit = (part: GmailPart) => {
    if ((part.filename ?? "").trim()) found.push(part);
    for (const child of part.parts ?? []) visit(child);
  };
  visit(payload);
  return found;
}

function mapHttpFailure(status: number, oauth = false): InboxProviderError {
  if (oauth || status === 401 || status === 403) {
    return new InboxProviderError("GMAIL_OAUTH_FAILED", false);
  }
  if (status === 429) {
    return new InboxProviderError("GMAIL_RATE_LIMITED", true);
  }
  if (status >= 500) {
    return new InboxProviderError("GMAIL_PROVIDER_UNAVAILABLE", true);
  }
  return new InboxProviderError("GMAIL_PROVIDER_FAILED", false);
}

export class GmailInboxProvider implements InboxProvider {
  private readonly fetchImpl: FetchLike;

  constructor(private readonly config: GmailProviderConfig) {
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  private async accessToken(): Promise<string> {
    let response: Response;
    try {
      response = await this.fetchImpl(GOOGLE_TOKEN_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          refresh_token: this.config.refreshToken,
          grant_type: "refresh_token",
        }),
        cache: "no-store",
      });
    } catch {
      throw new InboxProviderError("GMAIL_PROVIDER_UNAVAILABLE", true);
    }
    if (!response.ok) throw mapHttpFailure(response.status, true);
    const json = (await response.json()) as { access_token?: unknown };
    if (typeof json.access_token !== "string" || !json.access_token) {
      throw new InboxProviderError("GMAIL_OAUTH_FAILED", false);
    }
    return json.access_token;
  }

  private async gmailJson<T>(url: string, token: string): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
      });
    } catch {
      throw new InboxProviderError("GMAIL_PROVIDER_UNAVAILABLE", true);
    }
    if (!response.ok) throw mapHttpFailure(response.status);
    return (await response.json()) as T;
  }

  private async attachment(
    messageId: string,
    part: GmailPart,
    token: string,
  ): Promise<InboxAttachment> {
    const fileName = (part.filename ?? "attachment").trim();
    const mimeType = (part.mimeType ?? "application/octet-stream").toLowerCase();
    const size = part.body?.size ?? 0;
    const inline = isInlinePart(part);
    const providerAttachmentId = part.body?.attachmentId ?? null;

    if (inline) {
      return {
        providerAttachmentId,
        fileName,
        mimeType,
        size,
        inline,
        ignoredReason: "INLINE_ATTACHMENT",
      };
    }
    if (!allowedMime(mimeType)) {
      return {
        providerAttachmentId,
        fileName,
        mimeType,
        size,
        inline,
        ignoredReason: "UNSUPPORTED_FILE_TYPE",
      };
    }
    if (size > MAX_RESUME_SIZE) {
      return {
        providerAttachmentId,
        fileName,
        mimeType,
        size,
        inline,
        ignoredReason: "FILE_TOO_LARGE",
      };
    }

    let encoded = part.body?.data;
    if (!encoded && providerAttachmentId) {
      const detail = await this.gmailJson<{ data?: string; size?: number }>(
        `${GMAIL_API}/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(providerAttachmentId)}`,
        token,
      );
      encoded = detail.data;
    }
    if (!encoded) {
      return {
        providerAttachmentId,
        fileName,
        mimeType,
        size,
        inline,
        ignoredReason: "ATTACHMENT_DATA_MISSING",
      };
    }
    const data = decodeBase64Url(encoded);
    if (data.length > MAX_RESUME_SIZE) {
      return {
        providerAttachmentId,
        fileName,
        mimeType,
        size: data.length,
        inline,
        ignoredReason: "FILE_TOO_LARGE",
      };
    }
    return {
      providerAttachmentId,
      fileName,
      mimeType,
      size: data.length,
      inline,
      data,
    };
  }

  private async message(id: string, token: string): Promise<InboxMessage> {
    const raw = await this.gmailJson<GmailMessageResponse>(
      `${GMAIL_API}/users/me/messages/${encodeURIComponent(id)}?format=full`,
      token,
    );
    if (!raw.id || !raw.payload) {
      throw new InboxProviderError("GMAIL_MESSAGE_MALFORMED", false);
    }
    const parts = collectGmailAttachmentParts(raw.payload);
    const attachments: InboxAttachment[] = [];
    for (const part of parts) {
      try {
        attachments.push(await this.attachment(raw.id, part, token));
      } catch (error) {
        attachments.push({
          providerAttachmentId: part.body?.attachmentId ?? null,
          fileName: (part.filename ?? "attachment").trim(),
          mimeType: (part.mimeType ?? "application/octet-stream").toLowerCase(),
          size: part.body?.size ?? 0,
          inline: isInlinePart(part),
          ignoredReason:
            error instanceof InboxProviderError ? error.code : "ATTACHMENT_FETCH_FAILED",
        });
      }
    }
    const receivedAt = raw.internalDate
      ? new Date(Number(raw.internalDate))
      : new Date(header(raw.payload, "Date") ?? 0);
    if (Number.isNaN(receivedAt.getTime())) {
      throw new InboxProviderError("GMAIL_MESSAGE_MALFORMED", false);
    }
    return {
      provider: "GMAIL",
      providerMessageId: raw.id,
      sender: header(raw.payload, "From")?.trim() || "Unknown sender",
      recipients: splitAddresses(
        header(raw.payload, "To") ?? header(raw.payload, "Delivered-To"),
      ),
      subject: header(raw.payload, "Subject")?.trim() || null,
      receivedAt,
      attachments,
    };
  }

  async fetchMessages(input: {
    mailboxAddress: string;
    maxResults?: number;
  }): Promise<InboxFetchResult> {
    const token = await this.accessToken();
    const params = new URLSearchParams({
      maxResults: String(Math.min(Math.max(input.maxResults ?? 50, 1), 100)),
      q: "has:attachment newer_than:30d",
    });
    const list = await this.gmailJson<{ messages?: Array<{ id?: string }> }>(
      `${GMAIL_API}/users/me/messages?${params.toString()}`,
      token,
    );
    const messages: InboxMessage[] = [];
    const failures: InboxFetchResult["failures"] = [];
    for (const item of list.messages ?? []) {
      if (!item.id) {
        failures.push({ providerMessageId: "unknown", error: "GMAIL_MESSAGE_MALFORMED" });
        continue;
      }
      try {
        messages.push(await this.message(item.id, token));
      } catch (error) {
        failures.push({
          providerMessageId: item.id,
          error: error instanceof Error ? error.message : "GMAIL_MESSAGE_MALFORMED",
        });
      }
    }
    return { messages, failures };
  }
}

// Factory: DB (SystemSetting, ma hoa) truoc, env fallback. Async vi can doc DB.
// Error code an toan, khong bao gio lo gia tri secret.
export async function createGmailInboxProvider(): Promise<GmailInboxProvider> {
  const oauth = await resolveGmailOAuth();
  if (!oauth) {
    throw new InboxProviderError("GMAIL_NOT_CONFIGURED", false);
  }
  return new GmailInboxProvider(oauth);
}
