// ADR-008: Queue abstraction. MVP: inline (chay truc tiep).
// Phase AI/scale: doi sang BullMQ + Redis, API khong doi.
import { parseResumeInternal } from "@/services/parse.service";

export async function enqueueResumeParse(applicationId: string): Promise<void> {
  // Parse la best-effort: khong bao gio rethrow len API (upload phai luon thanh cong).
  // Loi khong mong doi -> log + de ResumeFile o FAILED, nguoi dung bam "Phan tich lai".
  try {
    const result = await parseResumeInternal(applicationId);
    if (!result.ok) {
      console.error(
        `[queue] enqueueResumeParse(${applicationId}) FAILED: ${result.message}`,
      );
      return;
    }
    console.log(
      `[queue] enqueueResumeParse(${applicationId}) OK (${result.charCount} chars)`,
    );
  } catch (e) {
    console.error(
      `[queue] enqueueResumeParse(${applicationId}) UNEXPECTED:`,
      e instanceof Error ? e.message : e,
    );
  }
}

export async function enqueueAiEvaluation(applicationId: string): Promise<void> {
  // Phase 4 se goi AiProvider tai day.
  console.log(`[queue] enqueueAiEvaluation(${applicationId}) - Phase 4 placeholder`);
}
