import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Runs in pnpm test/ci, not just as an optional manual script. No application
// credentials are passed to the isolated PostgreSQL process.
const root = fileURLToPath(new URL("../../../../", import.meta.url));
describe.sequential("paid activation against both reveal wallet contracts", () => {
  it.each([
    { schema: "published-legacy", args: ["--legacy"] },
    { schema: "explicit-extra-metadata", args: [] },
  ])("validates $schema with real isolated SQL", ({ schema, args }) => {
    const output = execFileSync(process.execPath, ["scripts/src/testPaidRevealActivationSql.mjs", ...args], {
      cwd: root, timeout: 60_000, encoding: "utf8",
      env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: "C.UTF-8" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const result = JSON.parse(output.trim());
    expect(result).toMatchObject({ passed: true, schema, isolatedDatabase: true, realAccountsOrPurchases: 0 });
    expect(result.assertions).toBeGreaterThanOrEqual(29);
  }, 65_000);
});
