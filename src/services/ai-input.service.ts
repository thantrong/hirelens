// ============================================================================
// Build safe model input + inputHash tu Job/Candidate/ResumeParseArtifact.
// Source: .docs/PHASE_4_DEEPSEEK_DESIGN.md Sec 6, 15.
// Evidence unit: ID on dinh (b-p{page}-{seq} cho PDF block, docx-l{seq} cho
// DOCX line). Khong gui coordinates; giu trong DB de UI truy vet.
// ============================================================================
import { createHash } from "node:crypto";
import type {
  CandidateFieldState,
  EvidenceUnit,
  JobEvaluationInput,
  JobSnapshot,
  ResumeUnderstandingInput,
} from "@/infrastructure/ai/ai-provider";
import type { ResumeParseArtifact } from "@/domain/ai-evaluation";

// PDF blocks -> b-p{page}-{seq} (seq 1-based, zero-padded 4).
// DOCX khong co block -> docx-l{seq} tu displayText lines.
export function buildEvidenceUnits(
  artifact: ResumeParseArtifact,
): EvidenceUnit[] {
  const blocks = artifact.blocks ?? [];
  if (blocks.length > 0) {
    const displayLines = displayTextLines(artifact.displayText ?? "");
    // Some PDFs expose every glyph/word as a separate block. Sending hundreds
    // of tiny JSON objects adds large prompt overhead without adding evidence.
    // The parser's displayText has already reconstructed their reading order.
    if (blocks.length > 80 && displayLines.length * 2 < blocks.length) {
      return buildCompactDisplayUnits(displayLines, blocks);
    }
    const byPage = new Map<
      number,
      Array<{ id: string; page: number; text: string; regionId?: string }>
    >();
    for (const b of blocks) {
      const arr = byPage.get(b.page) ?? [];
      arr.push(b);
      byPage.set(b.page, arr);
    }
    const units: EvidenceUnit[] = [];
    for (const [page, arr] of [...byPage.entries()].sort(
      (a, b) => a[0] - b[0],
    )) {
      arr.forEach((b, i) => {
        units.push({
          id: `b-p${page}-${String(i + 1).padStart(4, "0")}`,
          page,
          region: b.regionId,
          text: b.text,
        });
      });
    }
    return units;
  }
  const lines = displayTextLines(artifact.displayText ?? "");
  return lines.map((text, i) => ({
    id: `docx-l${String(i + 1).padStart(4, "0")}`,
    page: 1,
    text,
  }));
}

function displayTextLines(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function buildCompactDisplayUnits(
  lines: string[],
  blocks: ResumeParseArtifact["blocks"],
): EvidenceUnit[] {
  const charsByPage = new Map<number, number>();
  for (const block of blocks) {
    charsByPage.set(
      block.page,
      (charsByPage.get(block.page) ?? 0) + block.text.length,
    );
  }
  const pageBounds: Array<{ page: number; end: number }> = [];
  let pageCursor = 0;
  for (const [page, chars] of [...charsByPage.entries()].sort(
    (a, b) => a[0] - b[0],
  )) {
    pageCursor += chars;
    pageBounds.push({ page, end: pageCursor });
  }
  const totalDisplayChars = Math.max(
    lines.reduce((sum, line) => sum + line.length, 0),
    1,
  );
  const totalBlockChars = Math.max(pageCursor, 1);
  let displayCursor = 0;
  return lines.map((text, index) => {
    const midpoint = displayCursor + text.length / 2;
    const projected = (midpoint / totalDisplayChars) * totalBlockChars;
    const page = pageBounds.find((bound) => projected <= bound.end)?.page ?? 1;
    displayCursor += text.length;
    return {
      id: `text-l${String(index + 1).padStart(4, "0")}`,
      page,
      text,
    };
  });
}

const CANDIDATE_FIELDS = [
  "email",
  "phone",
  "location",
  "linkedinUrl",
  "githubUrl",
  "portfolioUrl",
] as const;

export function buildCandidateFieldStates(candidate: {
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
}): CandidateFieldState[] {
  return CANDIDATE_FIELDS.map((field) => ({
    field,
    value: candidate[field] ?? null,
  }));
}

export function buildResumeUnderstandingInput(
  artifact: ResumeParseArtifact,
  candidate: Parameters<typeof buildCandidateFieldStates>[0],
): ResumeUnderstandingInput {
  return {
    evidenceUnits: buildEvidenceUnits(artifact),
    candidateFields: buildCandidateFieldStates(candidate),
    warnings: artifact.warnings ?? [],
  };
}

export function buildJobSnapshot(job: {
  title: string;
  department?: string | null;
  level: string;
  minYearsExperience: number;
  requiredSkills?: unknown;
  niceToHaveSkills?: unknown;
  description?: string | null;
  responsibilities?: unknown;
  requirements?: unknown;
  benefits?: unknown;
  location?: unknown;
  workType?: unknown;
  salaryMin?: unknown;
  salaryMax?: unknown;
  applicationDeadline?: unknown;
}): JobSnapshot {
  const textOrNull = (v: unknown): string | null =>
    typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
  return {
    title: job.title,
    department: job.department ?? null,
    level: job.level,
    minYearsExperience: job.minYearsExperience,
    requiredSkills: Array.isArray(job.requiredSkills)
      ? (job.requiredSkills as string[])
      : [],
    niceToHaveSkills: Array.isArray(job.niceToHaveSkills)
      ? (job.niceToHaveSkills as string[])
      : [],
    description: job.description ?? null,
    responsibilities: textOrNull(job.responsibilities),
    requirements: textOrNull(job.requirements),
    benefits: textOrNull(job.benefits),
    location: textOrNull(job.location),
    workType: textOrNull(job.workType),
    salaryMin: typeof job.salaryMin === "number" ? job.salaryMin : null,
    salaryMax: typeof job.salaryMax === "number" ? job.salaryMax : null,
    applicationDeadline:
      job.applicationDeadline instanceof Date
        ? job.applicationDeadline.toISOString()
        : textOrNull(job.applicationDeadline),
  };
}

export function buildJobEvaluationInput(
  job: Parameters<typeof buildJobSnapshot>[0],
  understanding: JobEvaluationInput["resumeUnderstanding"],
  units: EvidenceUnit[],
): JobEvaluationInput {
  return {
    job: buildJobSnapshot(job),
    resumeUnderstanding: understanding,
    evidenceUnits: units,
  };
}

// inputHash: job + resume content/artifact hash + parserVersion + provider +
// model + promptVersion + schemaVersion + rubricVersion. Cung input -> cung hash.
export function computeInputHash(input: {
  job: JobSnapshot;
  artifact: ResumeParseArtifact;
  provider: string;
  model: string;
  promptVersion: string;
  schemaVersion: string;
  rubricVersion: string;
}): string {
  const canonical = JSON.stringify({
    job: input.job,
    artifact: {
      parserVersion: input.artifact.parserVersion,
      schemaVersion: input.artifact.schemaVersion,
      displayText: input.artifact.displayText,
      blocks: (input.artifact.blocks ?? []).map((b) => ({
        id: b.id,
        page: b.page,
        text: b.text,
      })),
      warnings: input.artifact.warnings,
    },
    provider: input.provider,
    model: input.model,
    promptVersion: input.promptVersion,
    schemaVersion: input.schemaVersion,
    rubricVersion: input.rubricVersion,
  });
  return createHash("sha256").update(canonical).digest("hex");
}
