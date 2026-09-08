// ============================================================================
// System integration settings (ADMIN-only). Cho phep cau hinh AI + Gmail truc
// tiep tu giao dien thay vi sua file .env. Nguyen tac:
// - Secret (API key, OAuth) duoc ma hoa AES-256-GCM TRUOC khi ghi DB
//   (src/lib/secrets.ts); plaintext khong bao gio duoc persist.
// - Thu tu uu tien giai quyet: SystemSetting (DB) -> bien moi truong (.env).
//   Gia tri trong DB thang env; xoa key trong DB -> tro ve env.
// - Chi ADMIN doc/ghi. View tra ve UI luon mask secret.
// - Cache nho (TTL 30s) de provider factory khong doc DB moi request;
//   save/delete goi invalidate ngay.
// ============================================================================
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  decryptSecret,
  encryptSecret,
  isDedicatedSecretsKeyConfigured,
  maskSecret,
  SecretsKeyError,
} from "@/lib/secrets";
import type { AuthContext } from "@/services/job.service";

// ---------------------------------------------------------------------------
// Key registry: moi key khai bao fallback env + co phai secret khong.
// ---------------------------------------------------------------------------

export interface SettingDef {
  key: string;
  secret: boolean;
  envFallback: readonly string[]; // doc lan luot, gia tri khac rong dau tien
  label: string;
}

export const SETTING_DEFS: readonly SettingDef[] = [
  { key: "ai.provider", secret: false, envFallback: ["AI_PROVIDER"], label: "Nhà cung cấp AI" },
  { key: "ai.geminiApiKeys", secret: true, envFallback: ["GEMINI_API_KEYS", "GEMINI_API_KEY"], label: "Khóa API Gemini" },
  { key: "ai.model", secret: false, envFallback: ["GEMINI_MODEL"], label: "Mô hình Gemini" },
  { key: "ai.opencodeApiKey", secret: true, envFallback: ["AI_API_KEY"], label: "Khóa API OpenCode Zen" },
  { key: "gmail.clientId", secret: false, envFallback: ["GMAIL_CLIENT_ID"], label: "Gmail OAuth Client ID" },
  { key: "gmail.clientSecret", secret: true, envFallback: ["GMAIL_CLIENT_SECRET"], label: "Gmail OAuth Client Secret" },
  { key: "gmail.refreshToken", secret: true, envFallback: ["GMAIL_REFRESH_TOKEN"], label: "Gmail Refresh Token" },
  { key: "gmail.mailboxAddress", secret: false, envFallback: ["GMAIL_MAILBOX_ADDRESS"], label: "Hộp thư nhận CV" },
  { key: "gmail.sendFrom", secret: false, envFallback: ["GMAIL_SEND_FROM"], label: "Địa chỉ gửi email" },
  { key: "gmail.jobAliases", secret: false, envFallback: ["GMAIL_JOB_ALIASES"], label: "Ánh xạ vị trí theo bí danh" },
  { key: "company.name", secret: false, envFallback: ["COMPANY_NAME"], label: "Tên công ty" },
] as const;

const DEF_BY_KEY = new Map(SETTING_DEFS.map((def) => [def.key, def]));

export function isKnownSettingKey(key: string): boolean {
  return DEF_BY_KEY.has(key);
}

// ---------------------------------------------------------------------------
// Resolution: DB (decrypt) -> env fallback. Cache TTL 30s + invalidate.
// ---------------------------------------------------------------------------

const CACHE_TTL_MS = 30_000;
let cache: Map<string, string | null> | null = null;
let cacheAt = 0;

export function invalidateSystemSettingsCache(): void {
  cache = null;
}

export function setSystemSettingsCacheForTests(
  values: Map<string, string | null> | null,
): void {
  cache = values;
  cacheAt = Date.now();
}

async function loadSettingsMap(): Promise<Map<string, string | null>> {
  if (cache && Date.now() - cacheAt < CACHE_TTL_MS) return cache;
  const rows = await prisma.systemSetting.findMany();
  const map = new Map<string, string | null>();
  for (const def of SETTING_DEFS) {
    const row = rows.find((r) => r.key === def.key);
    if (!row) {
      map.set(def.key, null);
      continue;
    }
    map.set(def.key, def.secret ? decryptSecret(row.value) : row.value);
  }
  cache = map;
  cacheAt = Date.now();
  return map;
}

function envValue(def: SettingDef): string | null {
  for (const name of def.envFallback) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

/** Gia tri hieu luc (DB truoc, env sau). Secret duoc giai ma; null = chua co. */
export async function resolveSetting(key: string): Promise<string | null> {
  const def = DEF_BY_KEY.get(key);
  if (!def) return null;
  const map = await loadSettingsMap();
  const dbValue = map.get(key);
  if (dbValue !== null && dbValue !== undefined && dbValue.trim() !== "") {
    return dbValue;
  }
  return envValue(def);
}

export interface ResolvedSettingInfo {
  key: string;
  label: string;
  secret: boolean;
  configured: boolean;
  source: "db" | "env" | "none";
  /** Chi plain setting moi tra gia tri; secret chi tra masked. */
  value?: string;
  masked?: string;
}

async function describeSetting(def: SettingDef): Promise<ResolvedSettingInfo> {
  const map = await loadSettingsMap();
  const dbValue = map.get(def.key);
  const hasDb = Boolean(dbValue && dbValue.trim() !== "");
  const env = envValue(def);
  const source: ResolvedSettingInfo["source"] = hasDb ? "db" : env ? "env" : "none";
  const effective = hasDb ? dbValue! : env;
  const info: ResolvedSettingInfo = {
    key: def.key,
    label: def.label,
    secret: def.secret,
    configured: Boolean(effective),
    source,
  };
  if (def.secret) {
    if (effective) info.masked = maskSecret(effective);
  } else if (effective) {
    info.value = effective;
  }
  return info;
}

// ---------------------------------------------------------------------------
// View + save + delete (ADMIN-only; route handler kiem tra role)
// ---------------------------------------------------------------------------

export interface SystemSettingsView {
  dedicatedSecretsKey: boolean; // SECRETS_KEY duoc dat rieng (khong dan xuat tu AUTH_SECRET)
  settings: ResolvedSettingInfo[];
  ai: { configured: boolean; provider: string | null; model: string | null };
  gmail: { configured: boolean; mailboxAddress: string | null; sendFrom: string | null };
}

export async function getSystemSettingsView(): Promise<SystemSettingsView> {
  const settings = await Promise.all(SETTING_DEFS.map(describeSetting));
  const byKey = new Map(settings.map((s) => [s.key, s]));
  const provider = byKey.get("ai.provider");
  const keys = byKey.get("ai.geminiApiKeys");
  const opencode = byKey.get("ai.opencodeApiKey");
  const clientId = byKey.get("gmail.clientId");
  const clientSecret = byKey.get("gmail.clientSecret");
  const refreshToken = byKey.get("gmail.refreshToken");
  const mailbox = byKey.get("gmail.mailboxAddress");
  const sendFrom = byKey.get("gmail.sendFrom");

  const activeProvider = provider?.value ?? null;
  const aiConfigured =
    activeProvider === "fake"
      ? true
      : activeProvider === "opencode-zen"
        ? Boolean(opencode?.configured)
        : activeProvider === "gemini"
          ? Boolean(keys?.configured)
          : Boolean(keys?.configured); // chua chon provider: co key Gemini van san sang

  return {
    dedicatedSecretsKey: isDedicatedSecretsKeyConfigured(),
    settings,
    ai: {
      configured: aiConfigured,
      provider: activeProvider,
      model: byKey.get("ai.model")?.value ?? null,
    },
    gmail: {
      configured: Boolean(
        clientId?.configured && clientSecret?.configured && refreshToken?.configured,
      ),
      mailboxAddress: mailbox?.value ?? null,
      sendFrom: sendFrom?.value ?? null,
    },
  };
}

const emailLike = z.string().trim().email().max(254);

export const SaveSystemSettingsSchema = z
  .object({
  ai: z
    .object({
      provider: z.enum(["gemini", "opencode-zen", "fake"]).optional(),
      geminiApiKeys: z.string().max(8_000).optional(), // 1 key/dong hoac phan tach boi dau phay
      model: z
        .string()
        .trim()
        .max(120)
        .regex(/^[A-Za-z0-9._-]+$/, "Tên mô hình không hợp lệ")
        .optional(),
      opencodeApiKey: z.string().max(2_000).optional(),
    })
    .strict()
    .optional(),
  gmail: z
    .object({
      clientId: z.string().trim().max(500).optional(),
      clientSecret: z.string().trim().max(500).optional(),
      refreshToken: z.string().trim().max(2_000).optional(),
      mailboxAddress: emailLike.optional().or(z.literal("")),
      sendFrom: emailLike.optional().or(z.literal("")),
      jobAliases: z.record(z.string(), z.string().trim().min(1)).optional(),
    })
    .strict()
    .optional(),
  company: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
    })
    .strict()
    .optional(),
  })
  .strict();

export type SaveSystemSettingsInput = z.infer<typeof SaveSystemSettingsSchema>;

function normalizeApiKeys(raw: string): string {
  return raw
    .split(/[\n,]/)
    .map((v) => v.trim())
    .filter(Boolean)
    .join("\n");
}

async function upsertSetting(
  key: string,
  value: string | null,
  userId: string,
): Promise<void> {
  const def = DEF_BY_KEY.get(key);
  if (!def) return;
  if (value === null || value.trim() === "") {
    await prisma.systemSetting.deleteMany({ where: { key } });
    return;
  }
  const stored = def.secret ? encryptSecret(value.trim()) : value.trim();
  await prisma.systemSetting.upsert({
    where: { key },
    update: { value: stored, updatedById: userId },
    create: { key, value: stored, isSecret: def.secret, updatedById: userId },
  });
}

export async function saveSystemSettings(
  user: AuthContext,
  input: unknown,
): Promise<SystemSettingsView> {
  if (user.role !== "ADMIN") throw new Error("FORBIDDEN");
  const data = SaveSystemSettingsSchema.parse(input);

  const writes: Array<[string, string | null]> = [];
  if (data.ai) {
    if (data.ai.provider !== undefined) writes.push(["ai.provider", data.ai.provider]);
    if (data.ai.geminiApiKeys !== undefined)
      writes.push(["ai.geminiApiKeys", normalizeApiKeys(data.ai.geminiApiKeys)]);
    if (data.ai.model !== undefined) writes.push(["ai.model", data.ai.model]);
    if (data.ai.opencodeApiKey !== undefined)
      writes.push(["ai.opencodeApiKey", data.ai.opencodeApiKey]);
  }
  if (data.gmail) {
    if (data.gmail.clientId !== undefined) writes.push(["gmail.clientId", data.gmail.clientId]);
    if (data.gmail.clientSecret !== undefined)
      writes.push(["gmail.clientSecret", data.gmail.clientSecret]);
    if (data.gmail.refreshToken !== undefined)
      writes.push(["gmail.refreshToken", data.gmail.refreshToken]);
    if (data.gmail.mailboxAddress !== undefined)
      writes.push(["gmail.mailboxAddress", data.gmail.mailboxAddress]);
    if (data.gmail.sendFrom !== undefined) writes.push(["gmail.sendFrom", data.gmail.sendFrom]);
    if (data.gmail.jobAliases !== undefined)
      writes.push([
        "gmail.jobAliases",
        Object.keys(data.gmail.jobAliases).length > 0
          ? JSON.stringify(data.gmail.jobAliases)
          : "",
      ]);
  }
  if (data.company?.name !== undefined) writes.push(["company.name", data.company.name]);

  try {
    for (const [key, value] of writes) {
      await upsertSetting(key, value, user.id);
    }
  } catch (e) {
    if (e instanceof SecretsKeyError) throw new Error("SECRETS_KEY_UNAVAILABLE");
    throw e;
  }
  invalidateSystemSettingsCache();
  return getSystemSettingsView();
}

export async function deleteSystemSettings(
  user: AuthContext,
  keys: string[],
): Promise<SystemSettingsView> {
  if (user.role !== "ADMIN") throw new Error("FORBIDDEN");
  const valid = keys.filter(isKnownSettingKey);
  if (valid.length > 0) {
    await prisma.systemSetting.deleteMany({ where: { key: { in: valid } } });
  }
  invalidateSystemSettingsCache();
  return getSystemSettingsView();
}

// ---------------------------------------------------------------------------
// Resolved config objects cho provider factories (DB-first, env fallback)
// ---------------------------------------------------------------------------

export interface ResolvedGmailOAuth {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export async function resolveGmailOAuth(): Promise<ResolvedGmailOAuth | null> {
  const [clientId, clientSecret, refreshToken] = await Promise.all([
    resolveSetting("gmail.clientId"),
    resolveSetting("gmail.clientSecret"),
    resolveSetting("gmail.refreshToken"),
  ]);
  if (!clientId || !clientSecret || !refreshToken) return null;
  return { clientId, clientSecret, refreshToken };
}

export async function resolveGmailMailbox(): Promise<string | null> {
  return resolveSetting("gmail.mailboxAddress");
}

export async function resolveGmailSendFrom(): Promise<string | null> {
  return (
    (await resolveSetting("gmail.sendFrom")) ??
    (await resolveSetting("gmail.mailboxAddress"))
  );
}

export async function resolveCompanyName(): Promise<string> {
  return (await resolveSetting("company.name")) ?? "Công ty HireLens";
}

export async function resolveJobAliases(): Promise<Record<string, string>> {
  const raw = await resolveSetting("gmail.jobAliases");
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([alias, jobId]) => alias.trim() && typeof jobId === "string" && jobId.trim(),
      ),
    ) as Record<string, string>;
  } catch {
    return {};
  }
}

export interface ResolvedAiKeys {
  provider: string | null;
  geminiApiKeys: string[];
  model: string | null;
  opencodeApiKey: string | null;
}

export async function resolveAiConfig(): Promise<ResolvedAiKeys> {
  const [provider, rawKeys, model, opencodeApiKey] = await Promise.all([
    resolveSetting("ai.provider"),
    resolveSetting("ai.geminiApiKeys"),
    resolveSetting("ai.model"),
    resolveSetting("ai.opencodeApiKey"),
  ]);
  const values = rawKeys ? rawKeys.split(/[\n,]/) : [];
  return {
    provider: provider?.trim() || null,
    geminiApiKeys: [...new Set(values.map((v) => v.trim()).filter(Boolean))],
    model: model?.trim() || null,
    opencodeApiKey: opencodeApiKey?.trim() || null,
  };
}

// ---------------------------------------------------------------------------
// Connection tests (goi truc tiep provider endpoint, khong qua pipeline AI)
// ---------------------------------------------------------------------------

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

/** Kiem tra khoa Gemini: GET models/<model> voi x-goog-api-key. */
export async function testAiConnection(): Promise<ConnectionTestResult> {
  const config = await resolveAiConfig();
  const provider = config.provider ?? (config.geminiApiKeys.length > 0 ? "gemini" : null);
  if (provider === "fake") {
    return { ok: true, message: "Đang dùng mô hình giả lập (fake) cho môi trường demo." };
  }
  if (provider === "opencode-zen") {
    if (!config.opencodeApiKey) {
      return { ok: false, message: "Chưa có khóa API OpenCode Zen." };
    }
    return { ok: true, message: "Đã lưu cấu hình OpenCode Zen. Kết nối sẽ được kiểm chứng khi chạy đánh giá thật." };
  }
  if (config.geminiApiKeys.length === 0) {
    return { ok: false, message: "Chưa có khóa API Gemini để kiểm tra." };
  }
  const baseUrl =
    process.env.GEMINI_BASE_URL ??
    "https://generativelanguage.googleapis.com/v1beta";
  const model = config.model ?? process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
  const results: string[] = [];
  let anyOk = false;
  for (let i = 0; i < config.geminiApiKeys.length; i += 1) {
    try {
      const response = await fetch(`${baseUrl}/models/${model}?key=${encodeURIComponent(config.geminiApiKeys[i])}`, {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) {
        anyOk = true;
        results.push(`Khóa ${i + 1}: hợp lệ`);
      } else if (response.status === 400 || response.status === 403 || response.status === 404) {
        results.push(`Khóa ${i + 1}: không hợp lệ hoặc chưa bật Generative Language API`);
      } else if (response.status === 429) {
        anyOk = true; // key duoc chap nhan, chi dang bi gioi han quota
        results.push(`Khóa ${i + 1}: hợp lệ (đang chạm giới hạn quota)`);
      } else {
        results.push(`Khóa ${i + 1}: lỗi ${response.status}`);
      }
    } catch {
      results.push(`Khóa ${i + 1}: không kết nối được máy chủ Google`);
    }
  }
  return {
    ok: anyOk,
    message: anyOk
      ? `Kiểm tra thành công với mô hình ${model}. ${results.join(". ")}.`
      : `Kiểm tra thất bại. ${results.join(". ")}.`,
  };
}

/** Kiem tra OAuth Gmail: doi access token tu refresh token (khong doc thu). */
export async function testGmailConnection(): Promise<ConnectionTestResult> {
  const oauth = await resolveGmailOAuth();
  if (!oauth) {
    return {
      ok: false,
      message:
        "Chưa đủ thông tin OAuth Gmail (Client ID, Client Secret, Refresh Token).",
    };
  }
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: oauth.clientId,
        client_secret: oauth.clientSecret,
        refresh_token: oauth.refreshToken,
        grant_type: "refresh_token",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      return {
        ok: false,
        message:
          "Google từ chối thông tin OAuth. Hãy kiểm tra lại Client ID, Client Secret và Refresh Token.",
      };
    }
    const json = (await response.json()) as { access_token?: unknown };
    if (typeof json.access_token !== "string" || !json.access_token) {
      return { ok: false, message: "Google không trả về access token." };
    }
    return {
      ok: true,
      message:
        "Kết nối Gmail thành công. Hãy đảm bảo OAuth client đã bật quyền đọc Gmail (nhận CV) và gmail.send (gửi thư).",
    };
  } catch {
    return { ok: false, message: "Không kết nối được máy chủ Google." };
  }
}
