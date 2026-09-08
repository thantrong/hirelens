// Phase 5.5: Unit test cho GmailSendProvider (outbound send). Dung fetch stub -
// khong goi mang that. Kiem tra token refresh, raw message, va phan loai loi
// (retryable vs permanent) de queue runner retry dung policy.
import { describe, it, expect, vi } from "vitest";
import {
  GmailSendProvider,
  encodeRfc2047,
  buildRawMessage,
} from "@/infrastructure/outbound/gmail-send.provider";
import { OutboundProviderError } from "@/infrastructure/outbound/outbound-provider";

function stubFetch(
  routes: Array<{ matcher: RegExp; response: Response }>,
  fallback?: Response,
): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const hit = routes.find((r) => r.matcher.test(url));
    if (hit) return hit.response;
    if (fallback) return fallback;
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const MESSAGE = {
  to: "candidate@example.com",
  from: "hr@company.example",
  subject: "Thư mời phỏng vấn – Engineer",
  body: "Kính gửi bạn,\n\nMời phỏng vấn.\n\nTrân trọng,\nCông ty",
};

function providerWith(fetchImpl: typeof fetch) {
  return new GmailSendProvider({
    clientId: "cid",
    clientSecret: "csecret",
    refreshToken: "rtoken",
    fetchImpl,
  });
}

describe("encodeRfc2047 / buildRawMessage", () => {
  it("subject ASCII khong can encoded-word", () => {
    expect(encodeRfc2047("Interview Invitation")).toBe("Interview Invitation");
  });

  it("loai bo xuong dong de khong the chen email header", () => {
    expect(encodeRfc2047("Hello\r\nBcc: attacker@example.com")).toBe(
      "Hello Bcc: attacker@example.com",
    );
  });

  it("subject Vietnamese -> UTF-8 base64 encoded-word", () => {
    expect(encodeRfc2047("Thư mời")).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
  });

  it("raw message chua dung MIME fields + base64 body, raw la base64url", () => {
    const raw = buildRawMessage(MESSAGE);
    const decoded = Buffer.from(raw, "base64url").toString("utf8");
    expect(decoded).toContain(`From: ${MESSAGE.from}`);
    expect(decoded).toContain(`To: ${MESSAGE.to}`);
    expect(decoded).toContain("MIME-Version: 1.0");
    expect(decoded).toContain("Content-Type: text/plain; charset=UTF-8");
    expect(decoded).toContain("Content-Transfer-Encoding: base64");
    // Body phai la base64 cua noi dung text/plain goc.
    expect(decoded).not.toContain(MESSAGE.body);
    const bodyB64 = decoded.split("\r\n\r\n")[1];
    expect(Buffer.from(bodyB64, "base64").toString("utf8")).toBe(MESSAGE.body);
  });
});

describe("GmailSendProvider.send", () => {
  it("success: refresh token -> gmail/users/me/messages/send -> result", async () => {
    const fetchImpl = stubFetch([
      {
        matcher: /token$/,
        response: jsonResponse(200, { access_token: "at1" }),
      },
      {
        matcher: /gmail\/v1/,
        response: jsonResponse(200, { id: "msg-abc" }),
      },
    ]);
    const provider = providerWith(fetchImpl);

    const result = await provider.send(MESSAGE);
    expect(result).toEqual({ provider: "GMAIL", providerMessageId: "msg-abc" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("token refresh loi (401) -> GMAIL_OAUTH_FAILED permanent", async () => {
    const fetchImpl = stubFetch([
      { matcher: /token$/, response: jsonResponse(401, { error: "invalid_grant" }) },
    ]);
    const provider = providerWith(fetchImpl);

    await expect(provider.send(MESSAGE)).rejects.toMatchObject({
      code: "GMAIL_OAUTH_FAILED",
      retryable: false,
    });
  });

  it("token refresh network error -> GMAIL_PROVIDER_UNAVAILABLE retryable", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const provider = providerWith(fetchImpl);

    await expect(provider.send(MESSAGE)).rejects.toMatchObject({
      code: "GMAIL_PROVIDER_UNAVAILABLE",
      retryable: true,
    });
  });

  it("send 429 -> GMAIL_RATE_LIMITED retryable", async () => {
    const fetchImpl = stubFetch([
      { matcher: /token$/, response: jsonResponse(200, { access_token: "at1" }) },
      { matcher: /gmail\/v1/, response: jsonResponse(429, {}) },
    ]);
    const provider = providerWith(fetchImpl);

    await expect(provider.send(MESSAGE)).rejects.toMatchObject({
      code: "GMAIL_RATE_LIMITED",
      retryable: true,
    });
  });

  it("send 5xx -> GMAIL_PROVIDER_UNAVAILABLE retryable", async () => {
    const fetchImpl = stubFetch([
      { matcher: /token$/, response: jsonResponse(200, { access_token: "at1" }) },
      { matcher: /gmail\/v1/, response: jsonResponse(503, {}) },
    ]);
    const provider = providerWith(fetchImpl);

    await expect(provider.send(MESSAGE)).rejects.toMatchObject({
      code: "GMAIL_PROVIDER_UNAVAILABLE",
      retryable: true,
    });
  });

  it("send 403 (scope/denied) -> GMAIL_OAUTH_FAILED permanent", async () => {
    const fetchImpl = stubFetch([
      { matcher: /token$/, response: jsonResponse(200, { access_token: "at1" }) },
      { matcher: /gmail\/v1/, response: jsonResponse(403, {}) },
    ]);
    const provider = providerWith(fetchImpl);

    await expect(provider.send(MESSAGE)).rejects.toMatchObject({
      code: "GMAIL_OAUTH_FAILED",
      retryable: false,
    });
  });

  it("send response khong co id -> GMAIL_SEND_REJECTED permanent", async () => {
    const fetchImpl = stubFetch([
      { matcher: /token$/, response: jsonResponse(200, { access_token: "at1" }) },
      { matcher: /gmail\/v1/, response: jsonResponse(200, {}) },
    ]);
    const provider = providerWith(fetchImpl);

    await expect(provider.send(MESSAGE)).rejects.toMatchObject({
      code: "GMAIL_SEND_REJECTED",
      retryable: false,
    });
  });

  it("moi loi la OutboundProviderError (code/retryable props)", async () => {
    const fetchImpl = stubFetch([
      { matcher: /token$/, response: jsonResponse(200, { access_token: "at1" }) },
      { matcher: /gmail\/v1/, response: jsonResponse(400, {}) },
    ]);
    const provider = providerWith(fetchImpl);

    try {
      await provider.send(MESSAGE);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(OutboundProviderError);
      expect((e as OutboundProviderError).code).toBe("GMAIL_SEND_REJECTED");
    }
  });
});
