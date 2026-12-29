import { Injectable, OnModuleDestroy, OnModuleInit, Optional } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { EnvConfigService } from "../config/env-config.service.js";

export interface PingResult {
  ok: boolean;
  latencyMs: number;
}

export interface DatabasePoolDefaults {
  connectionLimit?: number | undefined;
  poolTimeoutSeconds: number;
  connectTimeoutSeconds: number;
  statementTimeoutMs: number;
}

export const HEALTH_PING_TIMEOUT_MS = 2000;
export const DEFAULT_DB_POOL_TIMEOUT_SECONDS = 10;
export const DEFAULT_DB_CONNECT_TIMEOUT_SECONDS = 5;
export const DEFAULT_DB_STATEMENT_TIMEOUT_MS = 15000;

/**
 * Adds bounded connection-pool and statement-timeout defaults to a PostgreSQL
 * connection URL only when the parameter is not already explicitly specified.
 */
export function buildHardenedDatabaseUrl(
  rawUrl: string,
  defaults: Partial<DatabasePoolDefaults> = {},
): string {
  if (!rawUrl.startsWith("postgres://") && !rawUrl.startsWith("postgresql://")) {
    return rawUrl;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  const poolTimeout = defaults.poolTimeoutSeconds ?? DEFAULT_DB_POOL_TIMEOUT_SECONDS;
  const connectTimeout = defaults.connectTimeoutSeconds ?? DEFAULT_DB_CONNECT_TIMEOUT_SECONDS;
  const statementTimeoutMs = defaults.statementTimeoutMs ?? DEFAULT_DB_STATEMENT_TIMEOUT_MS;

  if (defaults.connectionLimit !== undefined && !parsed.searchParams.has("connection_limit")) {
    parsed.searchParams.set("connection_limit", String(defaults.connectionLimit));
  }
  if (!parsed.searchParams.has("pool_timeout")) {
    parsed.searchParams.set("pool_timeout", String(poolTimeout));
  }
  if (!parsed.searchParams.has("connect_timeout")) {
    parsed.searchParams.set("connect_timeout", String(connectTimeout));
  }
  if (statementTimeoutMs > 0) {
    const existingOptions = parsed.searchParams.get("options");
    if (!existingOptions) {
      parsed.searchParams.set("options", `-c statement_timeout=${statementTimeoutMs}`);
    } else if (!existingOptions.includes("statement_timeout")) {
      parsed.searchParams.set(
        "options",
        `${existingOptions.trim()} -c statement_timeout=${statementTimeoutMs}`,
      );
    }
  }

  return parsed.toString();
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Health check timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(@Optional() envConfig?: EnvConfigService) {
    const rawUrl = envConfig?.databaseUrl ?? process.env.DATABASE_URL;
    if (rawUrl) {
      const datasourceUrl = buildHardenedDatabaseUrl(rawUrl, {
        connectionLimit: envConfig?.dbConnectionLimit,
        poolTimeoutSeconds: envConfig?.dbPoolTimeoutSeconds ?? DEFAULT_DB_POOL_TIMEOUT_SECONDS,
        connectTimeoutSeconds:
          envConfig?.dbConnectTimeoutSeconds ?? DEFAULT_DB_CONNECT_TIMEOUT_SECONDS,
        statementTimeoutMs: envConfig?.dbStatementTimeoutMs ?? DEFAULT_DB_STATEMENT_TIMEOUT_MS,
      });
      super({ datasourceUrl });
    } else {
      super();
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async ping(timeoutMs: number = HEALTH_PING_TIMEOUT_MS): Promise<PingResult> {
    const start = Date.now();
    try {
      await withTimeout(this.$queryRaw`SELECT 1`, timeoutMs);
      return { ok: true, latencyMs: Date.now() - start };
    } catch {
      return { ok: false, latencyMs: Date.now() - start };
    }
  }
}
