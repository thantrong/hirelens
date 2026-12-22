// Prevent tests from inheriting real provider credentials or deployment tuning.
export function sanitizeProviderEnv() {
  for (const key of Object.keys(process.env)) {
    if (/^(AI_|GEMINI_|GMAIL_)/.test(key) || key === "COMPANY_NAME" || key === "SECRETS_KEY") {
      delete process.env[key];
    }
  }
  process.env.AUTH_SECRET = "test-secret-not-real";
  process.env.AI_DEMO_ONLY = "true";
}
