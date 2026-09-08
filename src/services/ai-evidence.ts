// ============================================================================
// Evidence validation (pure, khong DB). Kiem tra moi EvidenceRef:
//   1. sourceIds ton tai trong evidence map cua DUNG ResumeFile.
//   2. excerpt (sau Unicode/whitespace normalization) nam trong noi dung source.
//   3. Loai punctuation-only / empty / cross-application references.
// Source: .docs/PHASE_4_DEEPSEEK_DESIGN.md Sec 11.
// ============================================================================
import { normalizeEvidenceText, type EvidenceRef } from "@/domain/ai-evaluation";

// id -> normalized text cua evidence unit (build tu artifact blocks / docx lines).
export type EvidenceMap = Map<string, string>;

export function buildEvidenceMap(
  units: Array<{ id: string; text: string }>,
): EvidenceMap {
  const map = new Map<string, string>();
  for (const u of units) map.set(u.id, normalizeEvidenceText(u.text));
  return map;
}

export interface EvidenceValidationResult {
  ok: boolean;
  errors: string[];
}

const PUNCT_ONLY = /^[\s:;,.!?\-–—()\[\]'"“”]*$/;

export function validateEvidence(
  evidence: EvidenceRef[],
  map: EvidenceMap,
): EvidenceValidationResult {
  const errors: string[] = [];
  for (const ref of evidence) {
    if (!ref.sourceIds || ref.sourceIds.length === 0) {
      errors.push("EMPTY_SOURCE_IDS");
      continue;
    }
    const excerpt = normalizeEvidenceText(ref.excerpt);
    if (!excerpt || PUNCT_ONLY.test(excerpt)) {
      errors.push(`EMPTY_EXCERPT:${ref.sourceIds.join(",")}`);
      continue;
    }
    let found = false;
    const knownSources: string[] = [];
    for (const id of ref.sourceIds) {
      const source = map.get(id);
      if (!source) {
        errors.push(`UNKNOWN_SOURCE:${id}`);
        continue;
      }
      knownSources.push(source);
      if (source.includes(excerpt)) found = true;
    }
    if (
      !found &&
      knownSources.length === ref.sourceIds.length &&
      areContiguous(ref.sourceIds, map)
    ) {
      found = knownSources.join(" ").includes(excerpt);
    }
    if (!found && knownSources.length === ref.sourceIds.length) {
      found =
        areInDocumentOrder(ref.sourceIds, map) &&
        matchesOrderedExcerptSegments(excerpt, knownSources);
    }
    if (!found) errors.push(`EXCERPT_MISMATCH:${ref.sourceIds.join(",")}`);
  }
  return { ok: errors.length === 0, errors };
}

function matchesOrderedExcerptSegments(
  excerpt: string,
  sources: string[],
): boolean {
  const segments = excerpt
    .split(/\.{3,}|…/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  if (segments.length < 2 || segments.some((s) => PUNCT_ONLY.test(s))) {
    return false;
  }
  let sourceIndex = 0;
  for (const segment of segments) {
    while (
      sourceIndex < sources.length &&
      !sources[sourceIndex].includes(segment)
    ) {
      sourceIndex += 1;
    }
    if (sourceIndex >= sources.length) return false;
    sourceIndex += 1;
  }
  return true;
}

function areInDocumentOrder(sourceIds: string[], map: EvidenceMap): boolean {
  const order = new Map([...map.keys()].map((id, index) => [id, index]));
  let previous = -1;
  for (const id of sourceIds) {
    const current = order.get(id);
    if (current === undefined || current <= previous) return false;
    previous = current;
  }
  return true;
}

function areContiguous(sourceIds: string[], map: EvidenceMap): boolean {
  if (sourceIds.length < 2) return false;
  const order = new Map([...map.keys()].map((id, index) => [id, index]));
  const first = order.get(sourceIds[0]);
  if (first === undefined) return false;
  return sourceIds.every((id, offset) => order.get(id) === first + offset);
}
