import { z } from "zod";

export const InboundViewSchema = z.enum([
  "UNMATCHED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
]);
export type InboundView = z.infer<typeof InboundViewSchema>;

export interface MatchableJob {
  id: string;
  title: string;
}

export interface InboundMatchInput {
  subject: string | null;
  recipients: string[];
  fileNames: string[];
}

export type InboundMatchResult =
  | { status: "MATCHED"; jobId: string; method: string }
  | { status: "UNMATCHED"; jobId: null; method: null }
  | { status: "AMBIGUOUS"; jobId: null; method: string };

export function normalizeJobToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function decide(ids: string[], method: string): InboundMatchResult | null {
  const unique = [...new Set(ids)];
  if (unique.length === 1) return { status: "MATCHED", jobId: unique[0], method };
  if (unique.length > 1) return { status: "AMBIGUOUS", jobId: null, method };
  return null;
}

function jobsForToken(token: string, jobs: MatchableJob[]): string[] {
  const normalized = normalizeJobToken(token);
  return jobs
    .filter(
      (job) =>
        normalizeJobToken(job.title) === normalized ||
        normalizeJobToken(job.id) === normalized,
    )
    .map((job) => job.id);
}

export function matchInboundJob(
  input: InboundMatchInput,
  jobs: MatchableJob[],
  aliases: Record<string, string> = {},
): InboundMatchResult {
  const normalizedAliases = new Map(
    Object.entries(aliases).map(([alias, jobId]) => [normalizeJobToken(alias), jobId]),
  );
  const explicitTokens: string[] = [];
  for (const recipient of input.recipients) {
    const local = recipient.match(/<?[^@+\s]+\+([^@>\s]+)@/i)?.[1];
    if (local) explicitTokens.push(local);
  }
  for (const match of input.subject?.matchAll(/\[\s*alias\s*:\s*([^\]]+)\]/gi) ?? []) {
    explicitTokens.push(match[1]);
  }
  const aliasMatch = decide(
    explicitTokens
      .map((token) => normalizedAliases.get(normalizeJobToken(token)))
      .filter((id): id is string => Boolean(id && jobs.some((job) => job.id === id))),
    "CONFIGURED_ALIAS",
  );
  if (aliasMatch) return aliasMatch;

  const subjectTokens: string[] = [];
  for (const match of input.subject?.matchAll(/\[\s*(?:job|vi tri|position)\s*:\s*([^\]]+)\]/gi) ?? []) {
    subjectTokens.push(match[1]);
  }
  const subjectMatch = decide(
    subjectTokens.flatMap((token) => jobsForToken(token, jobs)),
    "SUBJECT_TOKEN",
  );
  if (subjectMatch) return subjectMatch;

  const fileTokens = input.fileNames.flatMap((fileName) => {
    const stem = fileName.replace(/\.[^.]+$/, "");
    const match = stem.match(/^(?:job[-_])?(.+?)(?:__|--).+$/i);
    return match ? [match[1]] : [];
  });
  const fileMatch = decide(
    fileTokens.flatMap((token) => [
      ...(normalizedAliases.has(normalizeJobToken(token))
        ? [normalizedAliases.get(normalizeJobToken(token))!]
        : []),
      ...jobsForToken(token, jobs),
    ]).filter((id) => jobs.some((job) => job.id === id)),
    "FILENAME_CONVENTION",
  );
  if (fileMatch) return fileMatch;

  const subject = normalizeJobToken(
    (input.subject ?? "").replace(/^(?:(?:re|fw|fwd)\s*:\s*)+/i, ""),
  );
  const exactTitle = decide(
    jobs
      .filter((job) => normalizeJobToken(job.title) === subject)
      .map((job) => job.id),
    "EXACT_JOB_TITLE",
  );
  return exactTitle ?? { status: "UNMATCHED", jobId: null, method: null };
}

export function parseJobAliases(value = process.env.GMAIL_JOB_ALIASES): Record<string, string> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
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
