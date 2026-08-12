// Tao test DB rieng (hirelens_test) + chay migration truoc toan bo test.
import { execSync } from "node:child_process";
import { Client } from "pg";

const ADMIN_URL = "postgresql://hirelens:hirelens@localhost:5433/hirelens";
const TEST_URL =
  "postgresql://hirelens:hirelens@localhost:5433/hirelens_test?schema=public";

export default async function globalSetup() {
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS hirelens_test`);
  await admin.query(`CREATE DATABASE hirelens_test`);
  await admin.end();

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: TEST_URL },
    stdio: "inherit",
  });
}
