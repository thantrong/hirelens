// ============================================================================
// Gmail outbound sender (Phase 5.5). Reuses the same OAuth configuration as
// the inbound Gmail integration (GMAIL_CLIENT_ID/SECRET/REFRESH_TOKEN) and the
// Gmail API. Sender address: GMAIL_SEND_FROM, fallback GMAIL_MAILBOX_ADDRESS.
// Credentials never stored in DB; provider errors exposed to the browser as
// safe codes only. Tests inject a fetch stub — no real network.
// ============================================================================
import {
  OutboundProviderError,
  type OutboundEmailMessage,
  type OutboundEmailProvider,
  type OutboundSendResult,
} from "@/infrastructure/outbound/outbound-provider";
import { resolveGmailOAuth } from "@/services/system-settings.service";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

type FetchLike = typeof fetch;

interface GmailSendResponse {
  id?: string;
}

interface GmailSendProviderConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: FetchLike;
}

// RFC 2047 encoded-word cho subject co ky tu khong phai ASCII (Vietnamese text).
export function encodeRfc2047(value: string): string {
  const safe = value.replace(/[\r\n]+/g, " ").trim();
  if (/^[\x00-\x7F]*$/.test(safe)) return safe;
  return `=?UTF-8?B?${Buffer.from(safe, "utf8").toString("base64")}?=`;
}

// Build raw RFC 2822 message; body gui dang text/plain base64 (an toan cho
// ky tu dac biet / xuong dong).
export function buildRawMessage(message: OutboundEmailMessage): string {
  const bodyB64 = Buffer.from(message.body, "utf8").toString("base64");
  const raw = [
    `From: ${message.from}`,
    `To: ${message.to}`,
    `Subject: ${encodeRfc2047(message.subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    bodyB64,
  ].join("\r\n");
  return Buffer.from(raw, "utf8").toString("base64url");
}

function mapHttpFailure(status: number, oauth = false): OutboundProviderError {
  if (oauth || status === 401 || status === 403) {
    return new OutboundProviderError("GMAIL_OAUTH_FAILED", false);
  }
  if (status === 429) {
    return new OutboundProviderError("GMAIL_RATE_LIMITED", true);
  }
  if (status >= 500) {
    return new OutboundProviderError("GMAIL_PROVIDER_UNAVAILABLE", true);
  }
  if (status === 400) {
    return new OutboundProviderError("GMAIL_SEND_REJECTED", false);
  }
  return new OutboundProviderError("GMAIL_PROVIDER_FAILED", false);
}

export class GmailSendProvider implements OutboundEmailProvider {
  private readonly fetchImpl: FetchLike;

  constructor(private readonly config: GmailSendProviderConfig) {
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
      throw new OutboundProviderError("GMAIL_PROVIDER_UNAVAILABLE", true);
    }
    if (!response.ok) throw mapHttpFailure(response.status, true);
    const json = (await response.json()) as { access_token?: unknown };
    if (typeof json.access_token !== "string" || !json.access_token) {
      throw new OutboundProviderError("GMAIL_OAUTH_FAILED", false);
    }
    return json.access_token;
  }

  async send(message: OutboundEmailMessage): Promise<OutboundSendResult> {
    let token: string;
    try {
      token = await this.accessToken();
    } catch (error) {
      throw this.normalize(error);
    }

    let response: Response;
    try {
      response = await this.fetchImpl(
        `${GMAIL_API}/users/me/messages/send`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ raw: buildRawMessage(message) }),
          cache: "no-store",
        },
      );
    } catch {
      throw new OutboundProviderError("GMAIL_PROVIDER_UNAVAILABLE", true);
    }
    if (!response.ok) throw mapHttpFailure(response.status);
    const body = (await response.json()) as GmailSendResponse;
    if (!body.id) {
      throw new OutboundProviderError("GMAIL_SEND_REJECTED", false);
    }
    return { provider: "GMAIL", providerMessageId: body.id };
  }

  private normalize(error: unknown): OutboundProviderError {
    return error instanceof OutboundProviderError
      ? error
      : new OutboundProviderError("GMAIL_PROVIDER_FAILED", false);
  }
}

// Factory: DB (SystemSetting, ma hoa) truoc, env fallback. Async vi can doc DB.
// Error code an toan, khong bao gio lo gia tri secret.
export async function createGmailSendProvider(): Promise<GmailSendProvider> {
  const oauth = await resolveGmailOAuth();
  if (!oauth) {
    throw new OutboundProviderError("OUTBOUND_NOT_CONFIGURED", false);
  }
  return new GmailSendProvider(oauth);
}
