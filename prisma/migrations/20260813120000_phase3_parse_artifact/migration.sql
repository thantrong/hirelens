-- Phase 3 output contract (PHASE_3_TO_4_DESIGN.md Section 3): rename column
-- tu `structuredResume` (section-model cu) sang `parseArtifact` (ResumeParseArtifact).
ALTER TABLE "ResumeFile" RENAME COLUMN "structuredResume" TO "parseArtifact";
