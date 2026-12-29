import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { buildHardenedDatabaseUrl } from "./prisma.service.js";

const CONTRACT_ALLOW_MARKER = "-- expand-contract:contract-approved";

function resolveMigrationsDir(): string {
  const candidates = [
    resolve(process.cwd(), "prisma/migrations"),
    resolve(process.cwd(), "apps/api/prisma/migrations"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Could not locate prisma/migrations from cwd=${process.cwd()}`);
}

function stripSqlComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\r\n]*/g, "");
}

describe("Prisma migrations Expand-and-Contract safety", () => {
  const migrationsDir = resolveMigrationsDir();
  const folders = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  it("maintains strictly sequential migration folders with non-empty migration.sql", () => {
    assert.ok(folders.length >= 8, `Expected at least 8 migrations, found ${folders.length}`);
    for (let i = 0; i < folders.length; i++) {
      const name = folders[i]!;
      const match = /^(\d{4})_[a-z0-9_]+$/.exec(name);
      assert.ok(match, `Migration folder "${name}" must match NNNN_snake_case`);
      const expectedPrefix = String(i + 1).padStart(4, "0");
      assert.equal(match[1], expectedPrefix, `Migration order gap at "${name}"`);

      const sqlPath = resolve(migrationsDir, name, "migration.sql");
      assert.equal(existsSync(sqlPath), true, `Missing migration.sql in "${name}"`);
      const content = readFileSync(sqlPath, "utf8").trim();
      assert.ok(content.length > 0, `Empty migration.sql in "${name}"`);
    }
  });

  it("contains zero unguarded destructive DDL (DROP TABLE, DROP COLUMN, TRUNCATE, ALTER COLUMN TYPE)", () => {
    const destructivePatterns = [
      { label: "DROP TABLE", regex: /\bDROP\s+TABLE\b/i },
      { label: "DROP COLUMN", regex: /\bDROP\s+COLUMN\b/i },
      { label: "ALTER COLUMN ... TYPE", regex: /\bALTER\s+COLUMN\b[\s\S]{0,80}\bTYPE\b/i },
    ];

    for (const folder of folders) {
      const rawSql = readFileSync(resolve(migrationsDir, folder, "migration.sql"), "utf8");
      if (rawSql.includes(CONTRACT_ALLOW_MARKER)) {
        continue;
      }
      const stripped = stripSqlComments(rawSql);

      for (const { label, regex } of destructivePatterns) {
        assert.equal(
          regex.test(stripped),
          false,
          `Unguarded ${label} found in ${folder}/migration.sql (add "${CONTRACT_ALLOW_MARKER}" only in approved contract phase)`,
        );
      }

      // Allow `BEFORE TRUNCATE ON` trigger definitions, forbid standalone TRUNCATE statements
      const withoutTriggerTruncate = stripped.replace(/\bBEFORE\s+TRUNCATE\s+ON\b/gi, "");
      assert.equal(
        /\bTRUNCATE\b/i.test(withoutTriggerTruncate),
        false,
        `Unguarded TRUNCATE statement found in ${folder}/migration.sql`,
      );
    }
  });

  it("preserves required financial/stock CHECK constraints and immutability triggers", () => {
    const combinedSql = folders
      .map((folder) =>
        stripSqlComments(readFileSync(resolve(migrationsDir, folder, "migration.sql"), "utf8")),
      )
      .join("\n");

    const requiredSnippets = [
      "chk_stock_non_negative",
      'CHECK ("stock_quantity" >= 0)',
      "chk_price_lte_mrp",
      'CHECK ("price_paise" <= "mrp_paise")',
      "trg_audit_logs_no_update",
      "trg_audit_logs_no_delete",
      "trg_audit_logs_no_truncate",
      "trg_ledger_entries_no_update",
      "trg_ledger_entries_no_delete",
      "trg_ledger_entries_no_truncate",
    ];

    for (const snippet of requiredSnippets) {
      assert.equal(
        combinedSql.includes(snippet),
        true,
        `Missing required DB integrity guard: ${snippet}`,
      );
    }
  });
});

describe("buildHardenedDatabaseUrl", () => {
  it("appends safe pool and statement timeout defaults when absent", () => {
    const out = buildHardenedDatabaseUrl("postgresql://user:pass@localhost:5432/petshelf", {
      connectionLimit: 15,
      poolTimeoutSeconds: 10,
      connectTimeoutSeconds: 5,
      statementTimeoutMs: 15000,
    });
    const parsed = new URL(out);
    assert.equal(parsed.searchParams.get("connection_limit"), "15");
    assert.equal(parsed.searchParams.get("pool_timeout"), "10");
    assert.equal(parsed.searchParams.get("connect_timeout"), "5");
    assert.equal(parsed.searchParams.get("options"), "-c statement_timeout=15000");
  });

  it("preserves explicit URL parameters and appends statement_timeout to existing options", () => {
    const out = buildHardenedDatabaseUrl(
      "postgresql://user:pass@localhost:5432/petshelf?connection_limit=30&pool_timeout=20&connect_timeout=8&options=-c%20search_path%3Dpublic",
      {
        connectionLimit: 10,
        poolTimeoutSeconds: 10,
        connectTimeoutSeconds: 5,
        statementTimeoutMs: 15000,
      },
    );
    const parsed = new URL(out);
    assert.equal(parsed.searchParams.get("connection_limit"), "30");
    assert.equal(parsed.searchParams.get("pool_timeout"), "20");
    assert.equal(parsed.searchParams.get("connect_timeout"), "8");
    assert.equal(
      parsed.searchParams.get("options"),
      "-c search_path=public -c statement_timeout=15000",
    );
  });
});
