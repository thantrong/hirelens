-- A force rerun may keep multiple completed rows for the same input, but only
-- one request may actively evaluate that input at a time.
CREATE UNIQUE INDEX "AiEvaluation_one_pending_input_key"
ON "AiEvaluation"("applicationId", "promptVersion", "inputHash")
WHERE "status" = 'PENDING';
