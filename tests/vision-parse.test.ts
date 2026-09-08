// Phase 5.6: Tests cho CV anh / PDF scan - AI vision transcription.
// Bao gom: validation magic bytes anh, parse routing (anh -> transcribeDocument),
// PDF scan fallback, va hanh vi tung provider (Gemini/Fake/OpenCodeZen).
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { parseResumeInternal } from "@/services/parse.service";
import { validateResumeFile } from "@/services/resume.service";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import { getAiProvider } from "@/infrastructure/ai";
import { AiProviderError } from "@/infrastructure/ai/ai-provider";
import { GeminiProvider } from "@/infrastructure/ai/gemini.provider";
import { FakeAiProvider } from "@/infrastructure/ai/fake-ai.provider";
import { OpenCodeZenProvider } from "@/infrastructure/ai/opencode-zen.provider";
import { makeEmptyPdf } from "./fixtures";
import { resetDb, createUser, createJob, createApplication } from "./helpers";

vi.mock("@/infrastructure/ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/ai")>();
  return { ...actual, getAiProvider: vi.fn() };
});

const mockedGetProvider = vi.mocked(getAiProvider);

const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_HEAD = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
function makeWebp(): Buffer {
  return Buffer.concat([
    Buffer.from("RIFF", "latin1"),
    Buffer.from([0x24, 0x00, 0x00, 0x00]),
    Buffer.from("WEBP", "latin1"),
    Buffer.from("VP8 ", "latin1"),
  ]);
}

describe("image resume validation", () => {
  it("chap nhan JPEG/PNG/WebP dung magic bytes", () => {
    expect(() =>
      validateResumeFile({ name: "cv.png", type: "image/png", size: 100, buffer: PNG_HEAD }),
    ).not.toThrow();
    expect(() =>
      validateResumeFile({ name: "cv.jpg", type: "image/jpeg", size: 100, buffer: JPEG_HEAD }),
    ).not.toThrow();
    expect(() =>
      validateResumeFile({ name: "cv.webp", type: "image/webp", size: 100, buffer: makeWebp() }),
    ).not.toThrow();
  });

  it("tu choi khi magic bytes khong khop MIME khai bao", () => {
    // khai PNG nhung buffer la JPEG head -> FILE_TYPE_MISMATCH
    expect(() =>
      validateResumeFile({ name: "fake.png", type: "image/png", size: 100, buffer: JPEG_HEAD }),
    ).toThrowError("FILE_TYPE_MISMATCH");
    // khai JPEG nhung buffer la PNG head
    expect(() =>
      validateResumeFile({ name: "fake.jpg", type: "image/jpeg", size: 100, buffer: PNG_HEAD }),
    ).toThrowError("FILE_TYPE_MISMATCH");
    // exe van bi tu choi
    expect(() =>
      validateResumeFile({
        name: "evil.exe",
        type: "application/x-msdownload",
        size: 10,
        buffer: Buffer.from("MZ"),
      }),
    ).toThrowError("UNSUPPORTED_FILE_TYPE");
  });
});

describe("AI vision transcription (parse service)", () => {
  let recruiterId: string;
  let appId: string;

  beforeEach(async () => {
    await resetDb();
    const recruiter = await createUser("vision@test.dev", "RECRUITER");
    recruiterId = recruiter.id;
    const job = await createJob(recruiter.id, "FE");
    const candidate = await prisma.candidate.create({
      data: { fullName: "Unknown Candidate" },
    });
    const app = await createApplication(job.id, candidate.id, "UPLOADED");
    appId = app.id;
  });

  afterEach(async () => {
    await resetDb();
    vi.restoreAllMocks();
  });

  async function attach(buffer: Buffer, fileType: string, fileName: string) {
    const saved = await fileStorage.save({ fileName, buffer, mimeType: fileType });
    await prisma.resumeFile.create({
      data: {
        applicationId: appId,
        fileName,
        storageKey: saved.key,
        fileType,
        fileSize: buffer.length,
        uploadedById: recruiterId,
        parseStatus: "PENDING",
      },
    });
  }

  it("CV anh -> transcribeDocument -> SUCCESS + warning AI_TRANSCRIBED + fill candidate", async () => {
    mockedGetProvider.mockResolvedValue(
      new FakeAiProvider({
        transcription:
          "NGUYEN VISION\nEmail: vision@test.dev\nPhone: 0987 654 321\nKinh nghiem 5 nam React.",
      }),
    );
    await attach(PNG_HEAD, "image/png", "CV_Nguyen_Vision_FE.png");

    const result = await parseResumeInternal(appId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toContain("AI_TRANSCRIBED");

    const saved = await prisma.application.findUnique({
      where: { id: appId },
      include: { candidate: true, resumeFile: true },
    });
    expect(saved!.status).toBe("PARSED");
    expect(saved!.resumeFile!.parseStatus).toBe("SUCCESS");
    expect(saved!.resumeFile!.parsedText).toContain("NGUYEN VISION");
    expect(saved!.candidate.email).toBe("vision@test.dev");
  });

  it("provider khong ho tro vision -> FAILED voi thong bao than thien", async () => {
    mockedGetProvider.mockResolvedValue(
      new FakeAiProvider({ failTranscribe: "AI_VISION_UNSUPPORTED" }),
    );
    await attach(JPEG_HEAD, "image/jpeg", "cv.jpg");

    const result = await parseResumeInternal(appId);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("không hỗ trợ đọc CV ảnh");
    const saved = await prisma.resumeFile.findFirstOrThrow();
    expect(saved.parseStatus).toBe("FAILED");
  });

  it("PDF scan (rong text layer) -> AI transcription cuu duoc noi dung", async () => {
    mockedGetProvider.mockResolvedValue(
      new FakeAiProvider({ transcription: "SCANNED CONTENT\nEmail: scan@test.dev" }),
    );
    await attach(makeEmptyPdf(), "application/pdf", "scan.pdf");

    const result = await parseResumeInternal(appId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toContain("AI_TRANSCRIBED");
  });

  it("PDF scan + AI chua cau hinh -> giu hanh vi cu (PARSE_EMPTY, lop van ban)", async () => {
    mockedGetProvider.mockRejectedValue(
      new AiProviderError("AI_PROVIDER_UNAVAILABLE", "not configured", false),
    );
    await attach(makeEmptyPdf(), "application/pdf", "scan.pdf");

    const result = await parseResumeInternal(appId);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("PARSE_EMPTY");
    expect(result.message).toContain("lớp văn bản");
  });

  it("CV anh ma AI tra ve text rong -> PARSE_EMPTY than thien", async () => {
    mockedGetProvider.mockResolvedValue(new FakeAiProvider({ transcription: "" }));
    await attach(PNG_HEAD, "image/png", "blank.png");

    const result = await parseResumeInternal(appId);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("PARSE_EMPTY");
    expect(result.message).toContain("ảnh");
  });
});

describe("provider transcription behavior", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("FakeAiProvider: tra transcription option, loi qua failTranscribe", async () => {
    const fake = new FakeAiProvider({ transcription: "hello" });
    await expect(
      fake.transcribeDocument({ mimeType: "image/png", dataBase64: "abc" }),
    ).resolves.toBe("hello");

    const failing = new FakeAiProvider({ failTranscribe: "AI_RATE_LIMITED" });
    await expect(
      failing.transcribeDocument({ mimeType: "image/png", dataBase64: "abc" }),
    ).rejects.toMatchObject({ code: "AI_RATE_LIMITED" });
  });

  it("OpenCodeZenProvider: tu choi voi AI_VISION_UNSUPPORTED", async () => {
    const zen = new OpenCodeZenProvider({
      baseUrl: "https://example.test/v1",
      model: "m",
      apiKey: "k",
      timeoutMs: 1000,
      maxRetries: 0,
      temperature: 0,
      maxTokens: 100,
      demoOnly: true,
    });
    await expect(
      zen.transcribeDocument({ mimeType: "image/png", dataBase64: "abc" }),
    ).rejects.toMatchObject({ code: "AI_VISION_UNSUPPORTED" });
  });

  it("GeminiProvider: gui inline_data dung dinh dang va tra ve text", async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        contents?: Array<{ parts?: Array<Record<string, unknown>> }>;
      };
      const parts = body.contents?.[0]?.parts ?? [];
      expect(parts[0]).toMatchObject({
        inline_data: { mime_type: "image/png", data: "abc123" },
      });
      return Response.json({
        candidates: [{ content: { parts: [{ text: "TRANSCRIBED TEXT" }] } }],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const gemini = new GeminiProvider({
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-test",
      apiKey: "k",
      timeoutMs: 5000,
      maxRetries: 0,
      temperature: 0,
      maxOutputTokens: 1024,
      maxInputTokens: 100000,
      thinkingLevel: "low",
      demoOnly: false,
      quota: { requestsPerMinute: 60, tokensPerMinute: 100000, requestsPerDay: 1000 },
    });
    const text = await gemini.transcribeDocument({
      mimeType: "image/png",
      dataBase64: "abc123",
      fileName: "cv.png",
    });
    expect(text).toBe("TRANSCRIBED TEXT");
  });

  it("GeminiProvider: [NO_TEXT] hoac text rong -> tra chuoi rong", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ candidates: [{ content: { parts: [{ text: "[NO_TEXT]" }] } }] }),
      ),
    );
    const gemini = new GeminiProvider({
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-test",
      apiKey: "k",
      timeoutMs: 5000,
      maxRetries: 0,
      temperature: 0,
      maxOutputTokens: 1024,
      maxInputTokens: 100000,
      thinkingLevel: "low",
      demoOnly: false,
      quota: { requestsPerMinute: 60, tokensPerMinute: 100000, requestsPerDay: 1000 },
    });
    await expect(
      gemini.transcribeDocument({ mimeType: "image/png", dataBase64: "abc" }),
    ).resolves.toBe("");
  });
});
