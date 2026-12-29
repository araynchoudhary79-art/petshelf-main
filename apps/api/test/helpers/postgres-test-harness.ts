import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

function findApiRootDir(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    if (existsSync(resolve(dir, "prisma/schema.prisma"))) {
      return dir;
    }
    dir = resolve(dir, "..");
  }
  return process.cwd();
}

const API_ROOT_DIR = findApiRootDir();

export interface PostgresTestHarness {
  prisma: PrismaClient;
  databaseUrl: string;
  teardown: () => Promise<void>;
}

function runPrismaMigrateDeploy(databaseUrl: string): void {
  const localPrisma = resolve(API_ROOT_DIR, "node_modules/.bin/prisma");
  const rootPrisma = resolve(API_ROOT_DIR, "../../node_modules/.bin/prisma");
  const prismaBin = existsSync(localPrisma)
    ? localPrisma
    : existsSync(rootPrisma)
      ? rootPrisma
      : "prisma";

  execSync(`"${prismaBin}" migrate deploy`, {
    cwd: API_ROOT_DIR,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "pipe",
  });
}

export async function setupPostgresTestHarness(): Promise<PostgresTestHarness> {
  // Mode A: Use externally supplied TEST_DATABASE_URL
  const externalUrl = process.env.TEST_DATABASE_URL;
  if (externalUrl && externalUrl.trim().length > 0) {
    process.env.DATABASE_URL = externalUrl;
    runPrismaMigrateDeploy(externalUrl);
    const prisma = new PrismaClient({
      datasources: { db: { url: externalUrl } },
    });
    await prisma.$connect();
    return {
      prisma,
      databaseUrl: externalUrl,
      teardown: async () => {
        await prisma.$disconnect();
      },
    };
  }

  // Mode B: Spin up isolated PostgreSQL 16 via Testcontainers (fail loudly if unavailable)
  const { PostgreSqlContainer } = await import("@testcontainers/postgresql");
  const container = await new PostgreSqlContainer("postgres:16-alpine")
    .withDatabase("petshelf_test")
    .withUsername("postgres")
    .withPassword("postgres")
    .start();

  const databaseUrl = container.getConnectionUri();
  process.env.DATABASE_URL = databaseUrl;

  runPrismaMigrateDeploy(databaseUrl);

  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });
  await prisma.$connect();

  return {
    prisma,
    databaseUrl,
    teardown: async () => {
      await prisma.$disconnect();
      await container.stop();
    },
  };
}
