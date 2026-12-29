import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "./env.schema.js";

@Injectable()
export class EnvConfigService {
  constructor(private readonly configService: ConfigService<EnvConfig, true>) {}

  get nodeEnv(): EnvConfig["NODE_ENV"] {
    return this.configService.get("NODE_ENV", { infer: true });
  }

  get isProduction(): boolean {
    return this.nodeEnv === "production";
  }

  get port(): number {
    return this.configService.get("PORT", { infer: true });
  }

  get databaseUrl(): string {
    return this.configService.get("DATABASE_URL", { infer: true });
  }

  get redisUrl(): string {
    return this.configService.get("REDIS_URL", { infer: true });
  }

  get corsAllowedOrigins(): string[] {
    return this.configService.get("CORS_ALLOWED_ORIGINS", { infer: true });
  }

  get trustProxy(): boolean | number | string {
    const raw = this.configService.get("TRUST_PROXY", { infer: true }).trim();
    const lower = raw.toLowerCase();
    if (lower === "" || lower === "false" || lower === "0") {
      return false;
    }
    if (lower === "true") {
      return true;
    }
    if (/^\d+$/.test(raw)) {
      return Number(raw);
    }
    return raw;
  }

  get jwtAccessSecret(): string {
    return this.configService.get("JWT_ACCESS_SECRET", { infer: true });
  }

  get jwtRefreshSecret(): string {
    return this.configService.get("JWT_REFRESH_SECRET", { infer: true });
  }

  get encryptionKeyHex(): string {
    return this.configService.get("ENCRYPTION_KEY_HEX", { infer: true });
  }

  get razorpayKeyId(): string {
    return this.configService.get("RAZORPAY_KEY_ID", { infer: true });
  }

  get razorpayKeySecret(): string {
    return this.configService.get("RAZORPAY_KEY_SECRET", { infer: true });
  }

  get razorpayWebhookSecret(): string {
    return this.configService.get("RAZORPAY_WEBHOOK_SECRET", { infer: true });
  }

  get razorpayMode(): EnvConfig["RAZORPAY_MODE"] {
    return this.configService.get("RAZORPAY_MODE", { infer: true });
  }

  get r2Endpoint(): string {
    return this.configService.get("R2_ENDPOINT", { infer: true });
  }

  get r2Region(): string {
    return this.configService.get("R2_REGION", { infer: true });
  }

  get r2AccessKeyId(): string {
    return this.configService.get("R2_ACCESS_KEY_ID", { infer: true });
  }

  get r2SecretAccessKey(): string {
    return this.configService.get("R2_SECRET_ACCESS_KEY", { infer: true });
  }

  get r2BucketPublic(): string {
    return this.configService.get("R2_BUCKET_PUBLIC", { infer: true });
  }

  get r2BucketPrivate(): string {
    return this.configService.get("R2_BUCKET_PRIVATE", { infer: true });
  }

  get r2PublicBaseUrl(): string | undefined {
    const raw = this.configService.get("R2_PUBLIC_BASE_URL", { infer: true })?.trim();
    return raw ? raw.replace(/\/+$/, "") : undefined;
  }

  get r2ForcePathStyle(): boolean {
    return (
      this.configService.get("R2_FORCE_PATH_STYLE", { infer: true }).trim().toLowerCase() === "true"
    );
  }

  get sentryDsn(): string | undefined {
    const raw = this.configService.get("SENTRY_DSN", { infer: true })?.trim();
    return raw || undefined;
  }

  get sentryEnvironment(): string | undefined {
    const raw = this.configService.get("SENTRY_ENVIRONMENT", { infer: true })?.trim();
    return raw || undefined;
  }

  get sentryTracesSampleRate(): number | undefined {
    return this.configService.get("SENTRY_TRACES_SAMPLE_RATE", { infer: true });
  }

  get dbConnectionLimit(): number | undefined {
    return this.configService.get("DB_CONNECTION_LIMIT", { infer: true });
  }

  get dbPoolTimeoutSeconds(): number {
    return this.configService.get("DB_POOL_TIMEOUT_SECONDS", { infer: true });
  }

  get dbConnectTimeoutSeconds(): number {
    return this.configService.get("DB_CONNECT_TIMEOUT_SECONDS", { infer: true });
  }

  get dbStatementTimeoutMs(): number {
    return this.configService.get("DB_STATEMENT_TIMEOUT_MS", { infer: true });
  }

  get redisConnectTimeoutMs(): number {
    return this.configService.get("REDIS_CONNECT_TIMEOUT_MS", { infer: true });
  }

  get redisCommandTimeoutMs(): number {
    return this.configService.get("REDIS_COMMAND_TIMEOUT_MS", { infer: true });
  }
}
