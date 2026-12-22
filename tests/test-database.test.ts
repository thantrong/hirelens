import { describe, expect, it } from "vitest";
import { DEFAULT_TEST_DATABASE_URL, planTestDatabase } from "./test-database";

const suffix = "a".repeat(32);
describe("integration database isolation", () => {
  it("provisions a fresh database on the selected local server", () => {
    const plan = planTestDatabase(DEFAULT_TEST_DATABASE_URL, suffix);
    expect(plan.databaseName).toBe(`hirelens_test_${suffix}`);
    expect(new URL(plan.maintenanceUrl).pathname).toBe("/postgres");
    expect(new URL(plan.databaseUrl).pathname).toBe(`/${plan.databaseName}`);
    expect(new URL(plan.databaseUrl).port).toBe("5433");
    expect(new URL(plan.databaseUrl).searchParams.get("schema")).toBe("public");
  });
  it.each([
    "postgresql://user:pass@localhost:5433/hirelens",
    "postgresql://user:pass@example.com:5433/hirelens_test",
    "postgresql://user:pass@localhost:5433/hirelens_test?host=example.com",
    "postgresql://user:pass@localhost:5433/hirelens_test?schema=production",
    "postgresql://user:pass@localhost:5433/hirelens_test?dbname=hirelens",
  ])("rejects unsafe target %s", (url) => {
    expect(() => planTestDatabase(url, suffix)).toThrow("TEST_DATABASE_URL");
  });
  it("rejects unsafe SQL identifier suffixes", () => {
    expect(() => planTestDatabase(DEFAULT_TEST_DATABASE_URL, 'other"; DROP DATABASE x')).toThrow();
  });
});
