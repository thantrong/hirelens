DROP INDEX IF EXISTS "Candidate_email_key";

CREATE INDEX "Candidate_email_idx" ON "Candidate"("email");
