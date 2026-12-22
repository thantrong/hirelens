import { defineConfig } from "vitest/config";
import path from "node:path";

// Explicit unit allowlist: new suites default to integration until reviewed.
// Keep existing filenames/imports intact; projects run in isolation.
const unitSpecs = [
  "ai-evaluation", "ai-evidence", "ai-input", "gemini-key-pool",
  "gemini-provider", "gemini-rate-limiter", "gmail-inbox.provider",
  "gmail-send.provider", "job-query", "jobs", "operational-dashboard",
  "resume-layout", "resume-parsing", "resume-service", "transitions",
  "queue-lease", "test-database",
].map((name) => `tests/${name}.test.ts`);

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    fileParallelism: false,
    hookTimeout: 120000,
    testTimeout: 30000,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: unitSpecs,
          setupFiles: ["./tests/setup-unit-env.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/**/*.test.ts"],
          exclude: unitSpecs,
          globalSetup: ["./tests/global-setup.ts"],
          setupFiles: ["./tests/setup-env.ts"],
        },
      },
    ],
  },
});
