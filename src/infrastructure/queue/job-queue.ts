// ADR-008: Queue abstraction. MVP: inline (chay truc tiep).
// Phase AI/scale: doi sang BullMQ + Redis, API khong doi.
import {
  parseResumeInternal,
  type ParseResult,
} from "@/services/parse.service";

// Parse la best-effort: khong bao gio rethrow len API (upload phai luon thanh cong).
// Tra ve ParseResult de upload route surface warnings (vd CANDIDATE_EMAIL_CONFLICT).
// Loi khong mong doi -> log + de ResumeFile o FAILED (P2.1), tra null.
export async function enqueueResumeParse(applicationId: string): Promise<ParseResult | null> {
  try {
    const result = await parseResumeInternal(applicationId);
    if (!result.ok) {
      console.error(
        `[queue] enqueueResumeParse(${applicationId}) FAILED: ${result.message}`,
      );
      return result;
    }
    console.log(
      `[queue] enqueueResumeParse(${applicationId}) OK (${result.charCount} chars)`,
    );
    return result;
  } catch (e) {
    console.error(
      `[queue] enqueueResumeParse(${applicationId}) UNEXPECTED:`,
      e instanceof Error ? e.message : e,
    );
    return null;
  }
}

export async function enqueueAiEvaluation(applicationId: string): Promise<void> {
  // Phase 4 se goi AiProvider tai day.
  console.log(`[queue] enqueueAiEvaluation(${applicationId}) - Phase 4 placeholder`);
}
