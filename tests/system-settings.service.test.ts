// Tests cho cau hinh tich hop he thong (Phase 5): ma hoa secret, RBAC,
// view mask, resolution DB-first -> env fallback, connection tests.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
} from "@/lib/secrets";
import {
  deleteSystemSettings,
  resolveAiConfig,
  resolveGmailMailbox,
  resolveGmailOAuth,
  resolveGmailSendFrom,
  resolveJobAliases,
  resolveSetting,
  saveSystemSettings,
  testAiConnection,
  testGmailConnection,
} from "@/services/system-settings.service";
import { authCtx, createUser, resetDb } from "./helpers";

const ORIGINAL_ENV = { ...process.env };

beforeEach(async () => {
  await resetDb();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllGlobals();
});

describe("secrets encryption (AES-256-GCM)", () => {
  it("round-trips plaintext and masks for display", () => {
    const cipher = encryptSecret("super-secret-key-123");
    expect(cipher).toMatch(/^v1:/);
    expect(cipher).not.toContain("super-secret-key-123");
    expect(decryptSecret(cipher)).toBe("super-secret-key-123");
    expect(maskSecret("super-secret-key-123")).toBe("supe\u2022\u2022\u2022\u2022");
    expect(maskSecret("abc")).toBe("\u2022\u2022\u2022\u2022");
  });

  it("returns null for tampered ciphertext (never throws)", () => {
    const cipher = encryptSecret("value");
    const parts = cipher.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(decryptSecret(parts.join(":"))).toBeNull();
    expect(decryptSecret("garbage")).toBeNull();
  });
});

describe("saveSystemSettings RBAC + persistence", () => {
  it("RECRUITER khong duoc ghi cau hinh", async () => {
    const recruiter = await createUser("rec-set@test.dev", "RECRUITER");
    await expect(
      saveSystemSettings(authCtx(recruiter), { ai: { provider: "fake" } }),
    ).rejects.toThrowError("FORBIDDEN");
  });

  it("ADMIN luu secret: DB chi chua ciphertext, view chi tra masked", async () => {
    const admin = await createUser("admin-set@test.dev", "ADMIN");
    const view = await saveSystemSettings(authCtx(admin), {
      ai: { provider: "gemini", geminiApiKeys: "super-secret-key-123", model: "m1" },
      gmail: { clientId: "cid", clientSecret: "csecret-xyz", refreshToken: "rt-abc" },
      company: { name: "Cong ty Test" },
    });

    // DB: secret da ma hoa, plain giu nguyen
    const keyRow = await prisma.systemSetting.findUniqueOrThrow({
      where: { key: "ai.geminiApiKeys" },
    });
    expect(keyRow.isSecret).toBe(true);
    expect(keyRow.value).toMatch(/^v1:/);
    expect(keyRow.value).not.toContain("super-secret-key-123");
    expect(decryptSecret(keyRow.value)).toBe("super-secret-key-123");

    const modelRow = await prisma.systemSetting.findUniqueOrThrow({
      where: { key: "ai.model" },
    });
    expect(modelRow.isSecret).toBe(false);
    expect(modelRow.value).toBe("m1");

    // View: khong lo plaintext secret bat ky dau
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("super-secret-key-123");
    expect(serialized).not.toContain("csecret-xyz");
    expect(serialized).not.toContain("rt-abc");
    const gemini = view.settings.find((s) => s.key === "ai.geminiApiKeys")!;
    expect(gemini.configured).toBe(true);
    expect(gemini.source).toBe("db");
    expect(gemini.masked).toBe("supe\u2022\u2022\u2022\u2022");
    expect(gemini.value).toBeUndefined();
    expect(view.ai.configured).toBe(true);
    expect(view.gmail.configured).toBe(true);
  });

  it("chuoi rong = xoa key; input khong hop le bi tu choi", async () => {
    const admin = await createUser("admin-set2@test.dev", "ADMIN");
    await saveSystemSettings(authCtx(admin), {
      ai: { geminiApiKeys: "k1" },
      gmail: { mailboxAddress: "cv@test.dev" },
    });
    await saveSystemSettings(authCtx(admin), {
      ai: { geminiApiKeys: "" },
      gmail: { mailboxAddress: "" },
    });
    expect(await prisma.systemSetting.count()).toBe(0);

    await expect(
      saveSystemSettings(authCtx(admin), { gmail: { mailboxAddress: "not-an-email" } }),
    ).rejects.toThrow();
    await expect(
      saveSystemSettings(authCtx(admin), { unknownGroup: {} }),
    ).rejects.toThrow();
  });

  it("deleteSystemSettings chi xoa key hop le (RBAC ADMIN)", async () => {
    const admin = await createUser("admin-set3@test.dev", "ADMIN");
    const recruiter = await createUser("rec-set3@test.dev", "RECRUITER");
    await saveSystemSettings(authCtx(admin), {
      ai: { provider: "fake", model: "m1" },
    });
    await expect(
      deleteSystemSettings(authCtx(recruiter), ["ai.provider"]),
    ).rejects.toThrowError("FORBIDDEN");

    const view = await deleteSystemSettings(authCtx(admin), [
      "ai.provider",
      "bogus.key",
    ]);
    expect(await prisma.systemSetting.findUnique({ where: { key: "ai.provider" } })).toBeNull();
    expect(view.settings.find((s) => s.key === "ai.model")?.source).toBe("db");
  });
});

describe("resolution DB-first -> env fallback", () => {
  it("DB thang env; xoa DB thi tro ve env; key la khong ton tai", async () => {
    const admin = await createUser("admin-res@test.dev", "ADMIN");
    process.env.GMAIL_MAILBOX_ADDRESS = "env@test.dev";

    expect(await resolveGmailMailbox()).toBe("env@test.dev");
    await saveSystemSettings(authCtx(admin), {
      gmail: { mailboxAddress: "db@test.dev" },
    });
    expect(await resolveGmailMailbox()).toBe("db@test.dev");

    await deleteSystemSettings(authCtx(admin), ["gmail.mailboxAddress"]);
    expect(await resolveGmailMailbox()).toBe("env@test.dev");
    expect(await resolveSetting("gmail.clientId")).toBeNull();
  });

  it("resolveGmailOAuth can du 3 thanh phan; sendFrom fallback mailbox", async () => {
    const admin = await createUser("admin-oauth@test.dev", "ADMIN");
    expect(await resolveGmailOAuth()).toBeNull();

    await saveSystemSettings(authCtx(admin), {
      gmail: { clientId: "cid", clientSecret: "cs", refreshToken: "rt" },
    });
    expect(await resolveGmailOAuth()).toEqual({
      clientId: "cid",
      clientSecret: "cs",
      refreshToken: "rt",
    });

    // sendFrom chua co -> fallback mailbox (env)
    process.env.GMAIL_MAILBOX_ADDRESS = "mailbox@test.dev";
    expect(await resolveGmailSendFrom()).toBe("mailbox@test.dev");
    await saveSystemSettings(authCtx(admin), {
      gmail: { sendFrom: "hr@test.dev" },
    });
    expect(await resolveGmailSendFrom()).toBe("hr@test.dev");
  });

  it("resolveJobAliases: DB JSON thang env, JSON hong -> {}", async () => {
    const admin = await createUser("admin-alias@test.dev", "ADMIN");
    process.env.GMAIL_JOB_ALIASES = JSON.stringify({ env: "job-env" });
    expect(await resolveJobAliases()).toEqual({ env: "job-env" });

    await saveSystemSettings(authCtx(admin), {
      gmail: { jobAliases: { db: "job-db" } },
    });
    expect(await resolveJobAliases()).toEqual({ db: "job-db" });

    await prisma.systemSetting.update({
      where: { key: "gmail.jobAliases" },
      data: { value: "{invalid json" },
    });
    // invalidate cache de doc ban hong
    const { invalidateSystemSettingsCache } = await import(
      "@/services/system-settings.service"
    );
    invalidateSystemSettingsCache();
    expect(await resolveJobAliases()).toEqual({});
  });

  it("resolveAiConfig tach nhieu khoa va khong trung lap", async () => {
    const admin = await createUser("admin-ai@test.dev", "ADMIN");
    await saveSystemSettings(authCtx(admin), {
      ai: { provider: "gemini", geminiApiKeys: "k1, k2\nk1", model: "m" },
    });
    const config = await resolveAiConfig();
    expect(config.provider).toBe("gemini");
    expect(config.geminiApiKeys).toEqual(["k1", "k2"]);
    expect(config.model).toBe("m");
  });
});

describe("connection tests", () => {
  it("AI fake provider: ok khong can goi mang", async () => {
    const admin = await createUser("admin-test@test.dev", "ADMIN");
    await saveSystemSettings(authCtx(admin), { ai: { provider: "fake" } });
    const result = await testAiConnection();
    expect(result.ok).toBe(true);
  });

  it("AI chua co key -> ok:false; co key -> goi Google (mock fetch)", async () => {
    expect((await testAiConnection()).ok).toBe(false);

    const admin = await createUser("admin-test2@test.dev", "ADMIN");
    await saveSystemSettings(authCtx(admin), {
      ai: { provider: "gemini", geminiApiKeys: "good-key\nbad-key" },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await testAiConnection();
    expect(result.ok).toBe(true);
    expect(result.message).toContain("h\u1EE3p l\u1EC7");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("Gmail: thieu OAuth -> ok:false; du OAuth -> doi token (mock fetch)", async () => {
    expect((await testGmailConnection()).ok).toBe(false);

    const admin = await createUser("admin-test3@test.dev", "ADMIN");
    await saveSystemSettings(authCtx(admin), {
      gmail: { clientId: "cid", clientSecret: "cs", refreshToken: "rt" },
    });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ access_token: "ya29.token" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await testGmailConnection();
    expect(result.ok).toBe(true);
    const call = fetchMock.mock.calls[0];
    expect(String(call[0])).toContain("oauth2.googleapis.com");

    // Google tu choi -> ok:false, khong lo chi tiet
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 400 })),
    );
    expect((await testGmailConnection()).ok).toBe(false);
  });
});
