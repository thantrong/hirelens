// P4: Pure tests cho ai-input.service (evidence units + inputHash stability).
import { describe, it, expect } from "vitest";
import {
  buildEvidenceUnits,
  buildCandidateFieldStates,
  buildJobSnapshot,
  computeInputHash,
} from "@/services/ai-input.service";
import type { ResumeParseArtifact } from "@/domain/ai-evaluation";

const artifact = (
  over: Partial<ResumeParseArtifact> = {},
): ResumeParseArtifact => ({
  schemaVersion: "resume-parse-v1",
  parserVersion: "test-parser",
  rawText: "raw",
  displayText: "line1\nline2",
  blocks: [
    { id: "b0", page: 1, text: "Python", regionId: "p1l" },
    { id: "b1", page: 1, text: "SQL", regionId: "p1r" },
    { id: "b2", page: 2, text: "React", regionId: "p2l" },
  ],
  regionOrderCandidates: [],
  deterministicFields: [],
  warnings: [],
  ...over,
});

const job = {
  title: "Data Engineer",
  department: "Engineering",
  level: "MIDDLE",
  minYearsExperience: 2,
  requiredSkills: ["Python"],
  niceToHaveSkills: ["Spark"],
  description: null,
};

describe("ai-input.service", () => {
  it("buildEvidenceUnits: PDF blocks -> b-p{page}-{seq} theo page", () => {
    const units = buildEvidenceUnits(artifact());
    expect(units).toEqual([
      { id: "b-p1-0001", page: 1, region: "p1l", text: "Python" },
      { id: "b-p1-0002", page: 1, region: "p1r", text: "SQL" },
      { id: "b-p2-0001", page: 2, region: "p2l", text: "React" },
    ]);
  });

  it("buildEvidenceUnits: khong co blocks -> docx-l{seq} tu displayText lines", () => {
    const units = buildEvidenceUnits(artifact({ blocks: [] }));
    expect(units).toEqual([
      { id: "docx-l0001", page: 1, text: "line1" },
      { id: "docx-l0002", page: 1, text: "line2" },
    ]);
  });

  it("buildEvidenceUnits: compacts glyph-heavy PDFs using reconstructed display lines", () => {
    const blocks = Array.from({ length: 100 }, (_, index) => ({
      id: `glyph-${index}`,
      page: index < 80 ? 1 : 2,
      text: "x",
      regionId: index < 80 ? "p1" : "p2",
    }));
    const units = buildEvidenceUnits(
      artifact({
        displayText: "Data Engineer\nPython SQL Spark\nKafka pipeline",
        blocks,
      }),
    );
    expect(units).toHaveLength(3);
    expect(units.map((unit) => unit.id)).toEqual([
      "text-l0001",
      "text-l0002",
      "text-l0003",
    ]);
    expect(units.map((unit) => unit.text)).toEqual([
      "Data Engineer",
      "Python SQL Spark",
      "Kafka pipeline",
    ]);
    expect(units.every((unit) => unit.page === 1 || unit.page === 2)).toBe(
      true,
    );
  });

  it("buildCandidateFieldStates: liet ke 6 field, null khi trong", () => {
    const states = buildCandidateFieldStates({
      email: "a@b.dev",
      location: "HCM",
    });
    const byField = Object.fromEntries(states.map((s) => [s.field, s.value]));
    expect(byField.email).toBe("a@b.dev");
    expect(byField.location).toBe("HCM");
    expect(byField.phone).toBeNull();
    expect(byField.linkedinUrl).toBeNull();
    expect(byField.githubUrl).toBeNull();
    expect(byField.portfolioUrl).toBeNull();
  });

  it("buildJobSnapshot: gom required/niceToHave, null description -> null", () => {
    const snap = buildJobSnapshot(job);
    expect(snap.title).toBe("Data Engineer");
    expect(snap.requiredSkills).toEqual(["Python"]);
    expect(snap.niceToHaveSkills).toEqual(["Spark"]);
    expect(snap.description).toBeNull();
  });

  it("computeInputHash: deterministic - cung input -> cung hash", () => {
    const base = {
      job: buildJobSnapshot(job),
      artifact: artifact(),
      provider: "opencode-zen",
      model: "nemotron-3-ultra-free",
      promptVersion: "resume-screening-v1",
      schemaVersion: "ai-screening-v1",
      rubricVersion: "screening-rubric-v1",
    };
    expect(computeInputHash(base)).toBe(computeInputHash(base));
  });

  it("computeInputHash: doi model hoac displayText -> hash khac", () => {
    const base = {
      job: buildJobSnapshot(job),
      artifact: artifact(),
      provider: "opencode-zen",
      model: "nemotron-3-ultra-free",
      promptVersion: "resume-screening-v1",
      schemaVersion: "ai-screening-v1",
      rubricVersion: "screening-rubric-v1",
    };
    const h1 = computeInputHash(base);
    expect(computeInputHash({ ...base, model: "other-model" })).not.toBe(h1);
    expect(
      computeInputHash({
        ...base,
        artifact: artifact({ displayText: "changed" }),
      }),
    ).not.toBe(h1);
  });
});
