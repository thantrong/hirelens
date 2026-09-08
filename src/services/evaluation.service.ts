// ============================================================================
// Phase 4 AI Screening - orchestration (application layer).
// Source: .docs/PHASE_4_DEEPSEEK_DESIGN.md Sec 15-16.
//
// Lifecycle: PENDING -> SUCCESS | FAILED tren CUNG mot row (khong tao row moi).
// Idempotency: inputHash = job + resume + versions; PENDING -> dang chay,
// SUCCESS (khong force) -> tra ket qua cu, nguoc lai tao PENDING moi.
// Service so huu: score, recommendation, Candidate writes (patch policy).
// Transaction: set current, update Application snapshot, PARSED->SCREENED (chi
// khi parse SUCCESS), apply patch con hop le + field con trong.
// ============================================================================
import { prisma } from "@/lib/prisma";
import { getAiProvider, AiProviderError } from "@/infrastructure/ai";
import {
  ResumeUnderstandingSchema,
  ModelEvaluationSchema,
  computeTotalScore,
  computeRecommendation,
  validateCriteriaKeys,
  validateCandidateFieldValue,
  RUBRIC_VERSION,
  type ResumeParseArtifact,
  type CandidatePatch,
  type CandidatePatchStatus,
  type EvidenceRef,
  type ResumeUnderstanding,
  type ModelEvaluation,
} from "@/domain/ai-evaluation";
import {
  buildEvidenceMap,
  validateEvidence,
  type EvidenceMap,
} from "@/services/ai-evidence";
import {
  buildResumeUnderstandingInput,
  buildJobEvaluationInput,
  buildJobSnapshot,
  computeInputHash,
} from "@/services/ai-input.service";
import type { AuthContext } from "@/services/job.service";
import { DEFAULT_LOCK_TIMEOUT_MS } from "@/domain/jobs";

const PROMPT_VERSION = "resume-screening-v6-vi";
const SCHEMA_VERSION = "ai-screening-v1";
const PATCH_MIN_CONFIDENCE = 0.9;

export type EvaluateOutcome =
  | {
      ok: true;
      status: "SUCCESS";
      evaluationId: string;
      score: number;
      recommendation: string;
      warnings: string[];
    }
  | { ok: true; status: "RUNNING"; evaluationId: string; message: string }
  | {
      ok: true;
      status: "EXISTING";
      evaluationId: string;
      score: number | null;
      recommendation: string;
      message: string;
    }
  | { ok: false; error: string; message: string };

function safeMessage(code: string): string {
  switch (code) {
    case "AI_PROVIDER_TIMEOUT":
      return "Nhà cung cấp AI phản hồi quá chậm. Vui lòng thử lại.";
    case "AI_INVALID_JSON":
      return "AI trả về dữ liệu không hợp lệ. Vui lòng thử lại.";
    case "AI_SCHEMA_INVALID":
      return "Kết quả AI không đúng định dạng. Vui lòng thử lại.";
    case "AI_EVIDENCE_INVALID":
      return "Kết quả AI không khớp bằng chứng trong CV. Vui lòng thử lại.";
    case "AI_PROVIDER_UNAVAILABLE":
      return "Dịch vụ AI chưa được cấu hình hoặc không khả dụng. Vui lòng kiểm tra khóa API trong trang Cấu hình.";
    case "AI_RATE_LIMITED":
      return "Đã đạt giới hạn AI demo. Vui lòng thử lại sau.";
    case "AI_INPUT_TOO_LARGE":
      return "CV vượt quá giới hạn đầu vào AI của bản demo.";
    default:
      return "Đánh giá thất bại. Vui lòng thử lại.";
  }
}

// ---------------------------------------------------------------------------
// Evidence collection + validation (sau moi stage)
// ---------------------------------------------------------------------------
function collectUnderstandingEvidence(u: ResumeUnderstanding): EvidenceRef[] {
  const refs: EvidenceRef[] = [];
  for (const p of u.candidatePatches) refs.push(...p.evidence);
  for (const s of u.skills) refs.push(...s.evidence);
  for (const e of u.education) refs.push(...e.evidence);
  for (const e of u.experience) refs.push(...e.evidence);
  for (const p of u.projects) refs.push(...p.evidence);
  for (const l of u.languages) refs.push(...l.evidence);
  return refs;
}

function collectEvaluationEvidence(m: ModelEvaluation): EvidenceRef[] {
  const refs: EvidenceRef[] = [];
  for (const c of m.criteria) refs.push(...c.evidence);
  for (const r of m.matchedRequirements) refs.push(...r.evidence);
  for (const s of m.strengths) refs.push(...s.evidence);
  for (const c of m.concerns) refs.push(...c.evidence);
  return refs;
}

function assertEvidence(refs: EvidenceRef[], map: EvidenceMap): void {
  const r = validateEvidence(refs, map);
  if (!r.ok) {
    throw new AiProviderError(
      "AI_EVIDENCE_INVALID",
      r.errors.slice(0, 10).join(","),
      true,
    );
  }
}

// Goi provider + Zod parse + evidence check. Free/demo providers are not
// automatically retried here: a manual retry is clearer than another long,
// duplicate model call. Transport retry policy remains in the provider.
async function callStage<T>(
  call: (warnings: string[]) => Promise<unknown>,
  parse: (raw: unknown) => T,
  evidenceCheck: (t: T, map: EvidenceMap) => void,
  map: EvidenceMap,
): Promise<T> {
  const run = async (warnings: string[]) => {
    const raw = await call(warnings);
    let t: T;
    try {
      t = parse(raw);
    } catch {
      throw new AiProviderError("AI_SCHEMA_INVALID", "schema invalid", true);
    }
    evidenceCheck(t, map);
    return t;
  };
  return run([]);
}

// ---------------------------------------------------------------------------
// Candidate patch policy (design Sec 13)
// ---------------------------------------------------------------------------
type PatchDecision = CandidatePatch & { status: CandidatePatchStatus };

function preparePatches(patches: CandidatePatch[]): PatchDecision[] {
  return patches.map((p) => {
    if (p.confidence < PATCH_MIN_CONFIDENCE) {
      return { ...p, status: "REJECTED_INVALID" };
    }
    if (!validateCandidateFieldValue(p.field, p.value)) {
      return { ...p, status: "REJECTED_INVALID" };
    }
    return { ...p, status: "NEEDS_REVIEW" };
  });
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------
export async function runEvaluation(
  applicationId: string,
  opts: { force?: boolean; user: AuthContext },
): Promise<EvaluateOutcome> {
  const app = await prisma.application.findUnique({
    where: { id: applicationId },
    select: { job: { select: { createdById: true } } },
  });
  if (!app) throw new Error("APP_NOT_FOUND");
  if (opts.user.role !== "ADMIN" && app.job.createdById !== opts.user.id) {
    throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  }
  return runEvaluationInternal(applicationId, opts.force ?? false);
}

export async function runEvaluationInternal(
  applicationId: string,
  force = false,
): Promise<EvaluateOutcome> {
  const full = await prisma.application.findUnique({
    where: { id: applicationId },
    include: { job: true, candidate: true, resumeFile: true },
  });
  if (!full) throw new Error("APP_NOT_FOUND");
  // Khong cho phep reprocess HR decision DAn CHOT (REJECTED - khong co outgoing
  // transition). Cac trang thai HR khac (SHORTLISTED/INTERVIEW/HOLD) van cho
  // re-evaluate; service khong bao gio ghi de status HR.
  if (full.status === "REJECTED") {
    return {
      ok: false,
      error: "EVALUATION_ON_HR_DECISION",
      message: "Hồ sơ đã bị từ chối. Không thể đánh giá lại.",
    };
  }
  if (!full.resumeFile) {
    return {
      ok: false,
      error: "RESUME_NOT_FOUND",
      message: "Không có CV để đánh giá.",
    };
  }
  if (
    full.resumeFile.parseStatus !== "SUCCESS" ||
    !full.resumeFile.parseArtifact
  ) {
    return {
      ok: false,
      error: "PARSE_NOT_READY",
      message: "CV chưa được phân tích thành công. Hãy phân tích CV trước.",
    };
  }
  const artifact = full.resumeFile
    .parseArtifact as unknown as ResumeParseArtifact;

  let provider;
  try {
    provider = await getAiProvider();
  } catch (e) {
    const code =
      e instanceof AiProviderError ? e.code : "AI_PROVIDER_UNAVAILABLE";
    return { ok: false, error: code, message: safeMessage(code) };
  }
  const meta = provider.metadata();
  const jobSnapshot = buildJobSnapshot(full.job);
  const inputHash = computeInputHash({
    job: jobSnapshot,
    artifact,
    provider: meta.provider,
    model: meta.model,
    promptVersion: PROMPT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    rubricVersion: RUBRIC_VERSION,
  });

  // Idempotency (design Sec 15)
  let existing = await prisma.aiEvaluation.findFirst({
    where: { applicationId, promptVersion: PROMPT_VERSION, inputHash },
    orderBy: { createdAt: "desc" },
  });
  if (existing?.status === "PENDING") {
    const staleBefore = new Date(Date.now() - DEFAULT_LOCK_TIMEOUT_MS);
    if (existing.createdAt > staleBefore) {
      return {
        ok: true,
        status: "RUNNING",
        evaluationId: existing.id,
        message: "Đánh giá đang chạy.",
      };
    }
    // A worker may die after creating the PENDING row. Resolve that orphan so
    // the recovered durable job can create a fresh evaluation instead of
    // completing while the application remains stuck in PROCESSING forever.
    await prisma.aiEvaluation.updateMany({
      where: { id: existing.id, status: "PENDING" },
      data: {
        status: "FAILED",
        errorMessage: "EVALUATION_WORKER_INTERRUPTED",
        completedAt: new Date(),
      },
    });
    existing = null;
  }
  if (existing?.status === "SUCCESS" && !force) {
    return {
      ok: true,
      status: "EXISTING",
      evaluationId: existing.id,
      score: existing.score,
      recommendation: existing.recommendation ?? "UNKNOWN",
      message: "Kết quả hiện tại vẫn áp dụng cho CV và JD này.",
    };
  }

  let evaluation;
  try {
    evaluation = await prisma.aiEvaluation.create({
      data: {
        applicationId,
        status: "PENDING",
        model: meta.model,
        provider: meta.provider,
        promptVersion: PROMPT_VERSION,
        schemaVersion: SCHEMA_VERSION,
        inputHash,
      },
    });
  } catch (e) {
    if (isUniqueConstraintError(e)) {
      const pending = await prisma.aiEvaluation.findFirst({
        where: {
          applicationId,
          promptVersion: PROMPT_VERSION,
          inputHash,
          status: "PENDING",
        },
        orderBy: { createdAt: "desc" },
      });
      if (pending) {
        return {
          ok: true,
          status: "RUNNING",
          evaluationId: pending.id,
          message: "Đánh giá đang chạy.",
        };
      }
    }
    throw e;
  }

  try {
    // Stage 1: resume understanding (4A)
    const understandInput = buildResumeUnderstandingInput(
      artifact,
      full.candidate,
    );
    const evidenceMap = buildEvidenceMap(understandInput.evidenceUnits);
    const understanding = await callStage<ResumeUnderstanding>(
      (warnings) =>
        provider.understandResume({
          ...understandInput,
          warnings: [...understandInput.warnings, ...warnings],
        }),
      (raw) => ResumeUnderstandingSchema.parse(raw),
      (t, map) => assertEvidence(collectUnderstandingEvidence(t), map),
      evidenceMap,
    );

    // Stage 2: JD matching (4B) - chi nhan facts da verify, khong lap raw CV
    const evalInput = buildJobEvaluationInput(
      full.job,
      understanding,
      understandInput.evidenceUnits,
    );
    const modelEval = await callStage<ModelEvaluation>(
      (warnings) =>
        provider.evaluateAgainstJob({
          ...evalInput,
          resumeUnderstanding: {
            ...understanding,
            warnings: [...understanding.warnings, ...warnings],
          },
        }),
      (raw) => ModelEvaluationSchema.parse(raw),
      (t, map) => assertEvidence(collectEvaluationEvidence(t), map),
      evidenceMap,
    );

    // Criterion keys: moi key dung 1 lan (design Sec 8)
    const keyErrors = validateCriteriaKeys(modelEval.criteria);
    if (keyErrors.length > 0) {
      throw new AiProviderError("AI_SCHEMA_INVALID", keyErrors.join(","), true);
    }

    // Score/recommendation do SERVICE tinh (design Sec 12)
    const score = computeTotalScore(modelEval.criteria);
    const recommendation = computeRecommendation(score);

    // Candidate patch decisions (design Sec 13)
    const preparedPatches = preparePatches(understanding.candidatePatches);

    // Transaction (design Sec 16)
    await prisma.$transaction(async (tx) => {
      const cur = await tx.application.findUnique({
        where: { id: applicationId },
        include: { candidate: true, resumeFile: true },
      });
      if (!cur) throw new Error("APP_NOT_FOUND");
      const ev = await tx.aiEvaluation.findUnique({
        where: { id: evaluation.id },
      });
      if (!ev || ev.status !== "PENDING") throw new Error("EVALUATION_STALE");

      // Re-read Candidate and decide patches inside the same transaction that
      // persists their status. This keeps APPLIED aligned with actual writes.
      const candidate = await tx.candidate.findUnique({
        where: { id: cur.candidateId },
      });
      if (!candidate) throw new Error("CANDIDATE_NOT_FOUND");
      const candidateData: Record<string, string> = {};
      const patches: PatchDecision[] = [];
      for (const patch of preparedPatches) {
        if (patch.status === "REJECTED_INVALID") {
          patches.push(patch);
          continue;
        }
        if (candidate[patch.field]) {
          patches.push({ ...patch, status: "REJECTED_STALE" });
          continue;
        }
        if (patch.field === "location" || patch.field === "portfolioUrl") {
          patches.push({ ...patch, status: "NEEDS_REVIEW" });
          continue;
        }
        candidateData[patch.field] = patch.value;
        patches.push({ ...patch, status: "APPLIED" });
      }

      // Set cac ban current cu = false
      await tx.aiEvaluation.updateMany({
        where: { applicationId, isCurrent: true, id: { not: evaluation.id } },
        data: { isCurrent: false },
      });

      // Update current evaluation -> SUCCESS
      await tx.aiEvaluation.update({
        where: { id: evaluation.id },
        data: {
          status: "SUCCESS",
          isCurrent: true,
          completedAt: new Date(),
          errorMessage: null,
          score,
          recommendation,
          summary: modelEval.summary,
          resumeFacts: JSON.parse(JSON.stringify(understanding)),
          candidatePatches: JSON.parse(JSON.stringify(patches)),
          criteria: JSON.parse(JSON.stringify(modelEval.criteria)),
          warnings: JSON.parse(
            JSON.stringify([...modelEval.warnings, ...understanding.warnings]),
          ),
          matchedSkills: JSON.parse(
            JSON.stringify(modelEval.matchedRequirements),
          ),
          missingSkills: JSON.parse(
            JSON.stringify(modelEval.missingRequirements),
          ),
          strengths: JSON.parse(JSON.stringify(modelEval.strengths)),
          weaknesses: JSON.parse(JSON.stringify(modelEval.concerns)),
          interviewQuestions: JSON.parse(
            JSON.stringify(modelEval.interviewQuestions),
          ),
          reasoning: modelEval.summary.slice(0, 2000),
          rawResultJson: JSON.parse(
            JSON.stringify({
              resumeUnderstanding: understanding,
              evaluation: modelEval,
            }),
          ),
        },
      });

      // Application snapshot: chi auto SCREENED khi PARSED + parse SUCCESS.
      // Khong ghi de HR status (SHORTLISTED/INTERVIEW/REJECTED/HOLD).
      const autoScreen =
        cur.status === "PARSED" && cur.resumeFile?.parseStatus === "SUCCESS";
      await tx.application.update({
        where: { id: applicationId },
        data: {
          currentScore: score,
          currentRecommendation: recommendation,
          ...(autoScreen ? { status: "SCREENED" as const } : {}),
        },
      });

      if (Object.keys(candidateData).length > 0) {
        await tx.candidate.update({
          where: { id: cur.candidateId },
          data: candidateData,
        });
      }
    });

    return {
      ok: true,
      status: "SUCCESS",
      evaluationId: evaluation.id,
      score,
      recommendation,
      warnings: [...modelEval.warnings, ...understanding.warnings],
    };
  } catch (e) {
    // Failure: update CUNG row PENDING -> FAILED (khong tao row moi).
    const code =
      e instanceof AiProviderError ? e.code : "AI_PROVIDER_UNAVAILABLE";
    await prisma.aiEvaluation
      .update({
        where: { id: evaluation.id },
        data: {
          status: "FAILED",
          isCurrent: false,
          errorMessage: code,
          completedAt: new Date(),
        },
      })
      .catch(() => {});
    return { ok: false, error: code, message: safeMessage(code) };
  }
}

function isUniqueConstraintError(e: unknown): e is { code: string } {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code?: unknown }).code === "P2002"
  );
}
