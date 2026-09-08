// Phase 4 domain: Zod schemas + rubric + pure score/recommendation.
import { describe, it, expect } from "vitest";
import {
  ResumeUnderstandingSchema,
  ModelEvaluationSchema,
  CandidatePatchSchema,
  computeTotalScore,
  computeRecommendation,
  validateCriteriaKeys,
  validateCandidateFieldValue,
  SCREENING_RUBRIC,
  RUBRIC_VERSION,
} from "@/domain/ai-evaluation";

const validEvidence = { sourceIds: ["b-p1-0001"], excerpt: "Python" };

describe("ResumeUnderstandingSchema", () => {
  it("chap nhan array rong (section khong bat buoc)", () => {
    const r = ResumeUnderstandingSchema.parse({
      candidatePatches: [],
      headline: null,
      skills: [],
      education: [],
      experience: [],
      projects: [],
      languages: [],
      warnings: [],
    });
    expect(r.skills).toEqual([]);
  });

  it("reject evidence thieu sourceIds", () => {
    expect(() =>
      ResumeUnderstandingSchema.parse({
        candidatePatches: [],
        headline: null,
        skills: [{ name: "Python", evidence: [{ sourceIds: [], excerpt: "x" }] }],
        education: [],
        experience: [],
        projects: [],
        languages: [],
        warnings: [],
      }),
    ).toThrow();
  });

  it("reject confidence ngoai 0..1", () => {
    expect(() =>
      CandidatePatchSchema.parse({
        field: "email",
        value: "a@b.com",
        confidence: 1.5,
        evidence: [validEvidence],
      }),
    ).toThrow();
  });
});

describe("ModelEvaluationSchema", () => {
  const base = {
    summary: "s",
    criteria: [
      { key: "requiredSkills", score: 80, explanation: "e", evidence: [] },
      { key: "experience", score: 80, explanation: "e", evidence: [] },
      { key: "projects", score: 80, explanation: "e", evidence: [] },
      { key: "education", score: 80, explanation: "e", evidence: [] },
      { key: "niceToHave", score: 80, explanation: "e", evidence: [] },
      { key: "evidenceQuality", score: 80, explanation: "e", evidence: [] },
    ],
    matchedRequirements: [],
    missingRequirements: [],
    strengths: [],
    concerns: [],
    interviewQuestions: [],
    warnings: [],
  };

  it("reject score ngoai 0..100", () => {
    expect(() =>
      ModelEvaluationSchema.parse({
        ...base,
        criteria: [{ key: "requiredSkills", score: 101, explanation: "e", evidence: [] }],
      }),
    ).toThrow();
  });

  it("reject criterion key khong hop le", () => {
    expect(() =>
      ModelEvaluationSchema.parse({
        ...base,
        criteria: [{ key: "bogus", score: 50, explanation: "e", evidence: [] }],
      }),
    ).toThrow();
  });

  it("reject interviewQuestions qua 10", () => {
    const qs = Array.from({ length: 11 }, () => ({ question: "q", purpose: "p" }));
    expect(() => ModelEvaluationSchema.parse({ ...base, interviewQuestions: qs })).toThrow();
  });
});

describe("rubric + scoring (service so huu)", () => {
  it("RUBRIC_VERSION va tong weight = 100", () => {
    expect(RUBRIC_VERSION).toBe("screening-rubric-v1");
    const total = Object.values(SCREENING_RUBRIC).reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
  });

  it("boundary total 0/59/60/79/80/100", () => {
    const mk = (score: number) =>
      Object.keys(SCREENING_RUBRIC).map((key) => ({ key, score }));
    expect(computeTotalScore(mk(0))).toBe(0);
    expect(computeTotalScore(mk(59))).toBe(59);
    expect(computeTotalScore(mk(60))).toBe(60);
    expect(computeTotalScore(mk(79))).toBe(79);
    expect(computeTotalScore(mk(80))).toBe(80);
    expect(computeTotalScore(mk(100))).toBe(100);
  });

  it("recommendation do service tinh (khong phai model)", () => {
    expect(computeRecommendation(80)).toBe("STRONG_FIT");
    expect(computeRecommendation(79)).toBe("POTENTIAL_FIT");
    expect(computeRecommendation(60)).toBe("POTENTIAL_FIT");
    expect(computeRecommendation(59)).toBe("NOT_FIT");
  });

  it("validateCriteriaKeys: duplicate/missing bi bat", () => {
    const keys = Object.keys(SCREENING_RUBRIC);
    const dup = keys.map((key) => ({ key }));
    dup.push({ key: "requiredSkills" });
    expect(validateCriteriaKeys(dup)).toContain("DUPLICATE_CRITERION:requiredSkills");
    expect(validateCriteriaKeys(keys.slice(1).map((key) => ({ key })))).toContain(
      "MISSING_CRITERION:requiredSkills",
    );
    expect(validateCriteriaKeys(keys.map((key) => ({ key })))).toEqual([]);
  });
});

describe("validateCandidateFieldValue", () => {
  it("email/phone/url hop le", () => {
    expect(validateCandidateFieldValue("email", "a@b.com")).toBe(true);
    expect(validateCandidateFieldValue("email", "not-an-email")).toBe(false);
    expect(validateCandidateFieldValue("phone", "0901234567")).toBe(true);
    expect(validateCandidateFieldValue("linkedinUrl", "https://www.linkedin.com/in/abc")).toBe(true);
    expect(validateCandidateFieldValue("githubUrl", "https://github.com/abc")).toBe(true);
    expect(validateCandidateFieldValue("portfolioUrl", "https://example.com")).toBe(true);
    expect(validateCandidateFieldValue("portfolioUrl", "javascript:alert(1)")).toBe(false);
  });
});
