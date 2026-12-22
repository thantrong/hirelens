import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { sanitizeProviderEnv } from "./sanitized-env";

// An accidental query fails quickly rather than targeting a real database.
sanitizeProviderEnv();
process.env.DATABASE_URL = "postgresql://unit:unit@127.0.0.1:1/hirelens_unit";
const storageDir = mkdtempSync(path.join(tmpdir(), "hirelens-unit-"));
process.env.STORAGE_DIR = storageDir;
afterAll(() => rmSync(storageDir, { recursive: true, force: true }));
