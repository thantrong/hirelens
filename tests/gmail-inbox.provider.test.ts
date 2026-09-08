import { describe, expect, it, vi } from "vitest";
import {
  collectGmailAttachmentParts,
  GmailInboxProvider,
  type GmailPart,
} from "@/infrastructure/inbox/gmail.provider";
import { InboxProviderError } from "@/infrastructure/inbox/inbox-provider";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("GmailInboxProvider", () => {
  it("traverses nested MIME parts without treating containers as attachments", () => {
    const payload: GmailPart = {
      mimeType: "multipart/mixed",
      parts: [
        { mimeType: "text/plain", body: { data: "aGk=" } },
        {
          mimeType: "multipart/alternative",
          parts: [
            { filename: "cv.pdf", mimeType: "application/pdf", body: { attachmentId: "a1" } },
            { filename: "photo.png", mimeType: "image/png", body: { attachmentId: "a2" } },
          ],
        },
      ],
    };
    expect(collectGmailAttachmentParts(payload).map((part) => part.filename)).toEqual([
      "cv.pdf",
      "photo.png",
    ]);
  });

  it("downloads only allowed CV parts and records inline/unsupported reasons", async () => {
    const pdf = Buffer.from("%PDF-1.4\ncontent").toString("base64url");
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com")) return json({ access_token: "token" });
      if (url.includes("/messages?") ) return json({ messages: [{ id: "m1" }] });
      if (url.includes("/attachments/a1")) return json({ data: pdf, size: 16 });
      if (url.includes("/messages/m1?format=full")) {
        return json({
          id: "m1",
          internalDate: "1786932000000",
          payload: {
            headers: [
              { name: "From", value: "Jane <jane@example.com>" },
              { name: "To", value: "cv@example.com" },
              { name: "Subject", value: "Engineer" },
            ],
            parts: [
              { filename: "cv.pdf", mimeType: "application/pdf", body: { attachmentId: "a1", size: 16 } },
              { filename: "avatar.png", mimeType: "image/png", headers: [{ name: "Content-ID", value: "x" }], body: { attachmentId: "a2", size: 20 } },
              { filename: "notes.txt", mimeType: "text/plain", body: { attachmentId: "a3", size: 20 } },
            ],
          },
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    const provider = new GmailInboxProvider({
      clientId: "id",
      clientSecret: "secret",
      refreshToken: "refresh",
      fetchImpl: fetchImpl as typeof fetch,
    });
    const result = await provider.fetchMessages({ mailboxAddress: "cv@example.com" });
    expect(result.messages[0].attachments).toMatchObject([
      { fileName: "cv.pdf" },
      { fileName: "avatar.png", ignoredReason: "INLINE_ATTACHMENT" },
      { fileName: "notes.txt", ignoredReason: "UNSUPPORTED_FILE_TYPE" },
    ]);
    expect(result.messages[0].attachments[0].data).toEqual(Buffer.from("%PDF-1.4\ncontent"));
    expect(fetchImpl.mock.calls.filter(([url]) => String(url).includes("/attachments/")).length).toBe(1);
  });

  it("Phase 5.6: anh dinh kem co filename (khong Content-ID) la CV anh hop le", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64url");
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com")) return json({ access_token: "token" });
      if (url.includes("/messages?")) return json({ messages: [{ id: "m2" }] });
      if (url.includes("/attachments/a9")) return json({ data: png, size: 8 });
      if (url.includes("/messages/m2?format=full")) {
        return json({
          id: "m2",
          internalDate: "1786932000000",
          payload: {
            headers: [
              { name: "From", value: "Jane <jane@example.com>" },
              { name: "To", value: "cv@example.com" },
              { name: "Subject", value: "Engineer" },
            ],
            parts: [
              // Anh dinh kem that (co filename, khong Content-ID) -> download
              { filename: "CV_photo.png", mimeType: "image/png", body: { attachmentId: "a9", size: 8 } },
              // Logo nhung trong noi dung thu (Content-ID) -> van bo qua
              { filename: "logo.png", mimeType: "image/png", headers: [{ name: "Content-ID", value: "logo" }], body: { attachmentId: "a10", size: 5 } },
            ],
          },
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    const provider = new GmailInboxProvider({
      clientId: "id",
      clientSecret: "secret",
      refreshToken: "refresh",
      fetchImpl: fetchImpl as typeof fetch,
    });
    const result = await provider.fetchMessages({ mailboxAddress: "cv@example.com" });
    const [photo, logo] = result.messages[0].attachments;
    expect(photo.fileName).toBe("CV_photo.png");
    expect(photo.ignoredReason ?? null).toBeNull();
    expect(logo).toMatchObject({ fileName: "logo.png", ignoredReason: "INLINE_ATTACHMENT" });
    expect(result.messages[0].attachments[0].data?.subarray(0, 4)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    );
  });

  it("maps OAuth and provider failures without exposing response credentials", async () => {
    const oauthFetch = vi.fn(async () => json({ error: "invalid_grant" }, 400));
    const provider = new GmailInboxProvider({
      clientId: "id",
      clientSecret: "secret",
      refreshToken: "refresh",
      fetchImpl: oauthFetch as unknown as typeof fetch,
    });
    await expect(provider.fetchMessages({ mailboxAddress: "cv@example.com" })).rejects.toMatchObject({
      code: "GMAIL_OAUTH_FAILED",
      retryable: false,
    } satisfies Partial<InboxProviderError>);

    const rateLimitFetch = vi
      .fn()
      .mockResolvedValueOnce(json({ access_token: "token" }))
      .mockResolvedValueOnce(json({ error: "rate limit" }, 429));
    const rateLimited = new GmailInboxProvider({
      clientId: "id",
      clientSecret: "secret",
      refreshToken: "refresh",
      fetchImpl: rateLimitFetch as unknown as typeof fetch,
    });
    await expect(rateLimited.fetchMessages({ mailboxAddress: "cv@example.com" })).rejects.toMatchObject({
      code: "GMAIL_RATE_LIMITED",
      retryable: true,
    } satisfies Partial<InboxProviderError>);
  });
});
