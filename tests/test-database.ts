// Pure planning helper: never use DATABASE_URL (which may be production).
// Only a loopback PostgreSQL server and an explicit test namespace are allowed.
export const DEFAULT_TEST_DATABASE_URL =
  "postgresql://hirelens:hirelens@127.0.0.1:5433/hirelens_test?schema=public";

export function planTestDatabase(baseUrl: string, suffix: string) {
  const url = new URL(baseUrl);
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.pathname !== "/hirelens_test" ||
    url.hash ||
    [...url.searchParams].some(([key, value]) => key !== "schema" || value !== "public")
  ) {
    throw new Error("TEST_DATABASE_URL must target a local PostgreSQL /hirelens_test database (schema=public)");
  }
  if (!/^[a-f0-9]{32}$/.test(suffix)) {
    throw new Error("Invalid test database suffix");
  }
  const databaseName = `hirelens_test_${suffix}`;
  const maintenance = new URL(url);
  maintenance.pathname = "/postgres";
  maintenance.search = "";
  url.pathname = `/${databaseName}`;
  return {
    databaseName,
    maintenanceUrl: maintenance.toString(),
    databaseUrl: url.toString(),
  };
}
