-- DropIndex
DROP INDEX "AiEvaluation_applicationId_promptVersion_inputHash_key";

-- CreateIndex
CREATE INDEX "AiEvaluation_applicationId_promptVersion_inputHash_idx" ON "AiEvaluation"("applicationId", "promptVersion", "inputHash");
