// Must run before app modules (in particular the Prisma singleton) are imported.
import { inject } from "vitest";
import { sanitizeProviderEnv } from "./sanitized-env";

sanitizeProviderEnv();
process.env.DATABASE_URL = inject("integrationDatabaseUrl");
process.env.STORAGE_DIR = inject("integrationStorageDir");
if (!process.env.DATABASE_URL || !process.env.STORAGE_DIR) {
  throw new Error("Integration test context was not provisioned");
}
