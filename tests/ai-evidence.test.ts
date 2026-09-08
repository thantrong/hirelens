// Evidence validator: unknown ID, mismatched excerpt, punctuation-only.
import { describe, it, expect } from "vitest";
import { buildEvidenceMap, validateEvidence } from "@/services/ai-evidence";

const units = [
  { id: "b-p1-0001", text: "Python, SQL, Data Analysis" },
  { id: "b-p1-0002", text: "Data Science Intern at ABC Corp" },
  { id: "b-p1-0003", text: "Built production data pipelines" },
];
const map = buildEvidenceMap(units);

describe("validateEvidence", () => {
  it("chap nhan evidence hop le (excerpt nam trong source)", () => {
    const r = validateEvidence(
      [{ sourceIds: ["b-p1-0001"], excerpt: "Python, SQL" }],
      map,
    );
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
  });

  it("reject unknown source ID", () => {
    const r = validateEvidence(
      [{ sourceIds: ["missing-id"], excerpt: "Python" }],
      map,
    );
    expect(r.ok).toBe(false);
    expect(r.errors).toContain("UNKNOWN_SOURCE:missing-id");
  });

  it("reject excerpt khong nam trong source", () => {
    const r = validateEvidence(
      [{ sourceIds: ["b-p1-0001"], excerpt: "Machine Learning" }],
      map,
    );
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.startsWith("EXCERPT_MISMATCH"))).toBe(true);
  });

  it("reject excerpt chi punctuation", () => {
    const r = validateEvidence(
      [{ sourceIds: ["b-p1-0001"], excerpt: "..." }],
      map,
    );
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.startsWith("EMPTY_EXCERPT"))).toBe(true);
  });

  it("reject empty sourceIds", () => {
    const r = validateEvidence([{ sourceIds: [], excerpt: "Python" }], map);
    expect(r.ok).toBe(false);
    expect(r.errors).toContain("EMPTY_SOURCE_IDS");
  });

  it("normalize Unicode/whitespace truoc khi so khop", () => {
    const r = validateEvidence(
      [{ sourceIds: ["b-p1-0001"], excerpt: "  python ,  sql " }],
      map,
    );
    expect(r.ok).toBe(true);
  });

  it("accept excerpt spanning contiguous evidence units", () => {
    const r = validateEvidence(
      [
        {
          sourceIds: ["b-p1-0001", "b-p1-0002"],
          excerpt: "Python, SQL, Data Analysis Data Science Intern",
        },
      ],
      map,
    );
    expect(r.ok).toBe(true);
  });

  it("reject excerpt stitched from non-contiguous evidence units", () => {
    const r = validateEvidence(
      [
        {
          sourceIds: ["b-p1-0001", "b-p1-0003"],
          excerpt: "Data Analysis Built production data pipelines",
        },
      ],
      map,
    );
    expect(r.ok).toBe(false);
    expect(r.errors).toContain(
      "EXCERPT_MISMATCH:b-p1-0001,b-p1-0003",
    );
  });

  it("accept aligned exact excerpts joined with an ellipsis", () => {
    const r = validateEvidence(
      [
        {
          sourceIds: ["b-p1-0001", "b-p1-0003"],
          excerpt: "Python, SQL...Built production data pipelines",
        },
      ],
      map,
    );
    expect(r.ok).toBe(true);
  });

  it("accept ellipsis after a source ending in a period", () => {
    const punctuationMap = buildEvidenceMap([
      { id: "e1", text: "First exact sentence." },
      { id: "e2", text: "Second exact sentence." },
    ]);
    const r = validateEvidence(
      [
        {
          sourceIds: ["e1", "e2"],
          excerpt: "First exact sentence.…Second exact sentence.",
        },
      ],
      punctuationMap,
    );
    expect(r.ok).toBe(true);
  });

  it("accept ordered exact excerpt segments with an unused source between", () => {
    const r = validateEvidence(
      [
        {
          sourceIds: ["b-p1-0001", "b-p1-0002", "b-p1-0003"],
          excerpt: "Python, SQL...Built production data pipelines",
        },
      ],
      map,
    );
    expect(r.ok).toBe(true);
  });

  it("reject ellipsis excerpts that paraphrase or reorder their sources", () => {
    const paraphrased = validateEvidence(
      [
        {
          sourceIds: ["b-p1-0001", "b-p1-0003"],
          excerpt: "Python expertise...Built production data pipelines",
        },
      ],
      map,
    );
    const reordered = validateEvidence(
      [
        {
          sourceIds: ["b-p1-0001", "b-p1-0003"],
          excerpt: "Built production data pipelines...Python, SQL",
        },
      ],
      map,
    );
    expect(paraphrased.ok).toBe(false);
    expect(reordered.ok).toBe(false);
  });
});
