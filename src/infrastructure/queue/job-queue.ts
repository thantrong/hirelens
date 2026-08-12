// ADR-008: Queue abstraction. MVP: inline (no-op / chay truc tiep).
// Phase AI/scale: doi sang BullMQ + Redis, API khong doi.
export async function enqueueResumeParse(applicationId: string): Promise<void> {
  // MVP: placeholder. Phase 3 se parse PDF/DOCX tai day.
  console.log(`[queue] enqueueResumeParse(${applicationId}) - inline (MVP)`);
}

export async function enqueueAiEvaluation(applicationId: string): Promise<void> {
  // MVP: placeholder. Phase 4 se goi AiProvider tai day.
  console.log(`[queue] enqueueAiEvaluation(${applicationId}) - inline (MVP)`);
}
