// Set env TRUOC khi bat ky module nao (ke ca prisma singleton) duoc import.
import path from "node:path";
import os from "node:os";

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://hirelens:hirelens@localhost:5433/hirelens_test?schema=public";
process.env.STORAGE_DIR = path.join(process.env.TMPDIR ?? os.tmpdir(), "hirelens-test-storage");
process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "test-secret-not-real";
