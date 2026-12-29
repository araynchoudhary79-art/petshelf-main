import { z } from "zod";

const DEV_SECRET_PLACEHOLDERS = [
  "change_me",
  "changeme",
  "dev_secret",
  "replace-with",
  "secret_placeholder",
  "example_secret",
  "local_razorpay",
  "placeholder",
  "dummy",
  "sample",
];

const TRIVIAL_REPEATING_HEX_REGEX = /^([0-9a-f]{1,16})\1+$/i;

function isPlaceholderSecret(value: string): boolean {
  const lower = value.toLowerCase();
  return DEV_SECRET_PLACEHOLDERS.some((placeholder) => lower.includes(placeholder));
}

function isWeakProdSecret(value: string, minUniqueChars: number): boolean {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "test" || lower === "secret" || isPlaceholderSecret(trimmed)) {
    return true;
  }
  return new Set(lower).size < minUniqueChars;
}

function isTrivialHexKey(hex: string): boolean {
  return TRIVIAL_REPEATING_HEX_REGEX.test(hex) || new Set(hex.toLowerCase()).size < 8;
}

function isLocalhostHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "[::1]" ||
    lower.endsWith(".localhost")
  );
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z
      .string()
      .min(1, "DATABASE_URL is required")
      .refine(
        (val) => val.startsWith("postgres://") || val.startsWith("postgresql://"),
        "DATABASE_URL must be a PostgreSQL connection URL",
      ),
    REDIS_URL: z
      .string()
      .min(1, "REDIS_URL is required")
      .refine(
        (val) => val.startsWith("redis://") || val.startsWith("rediss://"),
        "REDIS_URL must be a Redis connection URL",
      ),
    CORS_ALLOWED_ORIGINS: z
      .string()
      .default("")
      .transform((val) =>
        val
          .split(",")
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      ),
    TRUST_PROXY: z.string().default("false"),
    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
    ENCRYPTION_KEY_HEX: z
      .string()
      .regex(
        /^[0-9a-fA-F]{64}$/,
        "ENCRYPTION_KEY_HEX must be a 64-character hex string (32 bytes)",
      ),
    RAZORPAY_KEY_ID: z.string().default("rzp_test_local_placeholder"),
    RAZORPAY_KEY_SECRET: z.string().default("local_razorpay_key_secret_placeholder"),
    RAZORPAY_WEBHOOK_SECRET: z.string().default("local_razorpay_webhook_secret_placeholder"),
    RAZORPAY_MODE: z.enum(["test", "live"]).default("test"),
    R2_ENDPOINT: z.string().default("http://localhost:9000"),
    R2_REGION: z.string().default("auto"),
    R2_ACCESS_KEY_ID: z.string().default("local_r2_access_key"),
    R2_SECRET_ACCESS_KEY: z.string().default("local_r2_secret_key"),
    R2_BUCKET_PUBLIC: z.string().default("petshelf-public-dev"),
    R2_BUCKET_PRIVATE: z.string().default("petshelf-private-dev"),
    R2_PUBLIC_BASE_URL: z.string().optional(),
    R2_FORCE_PATH_STYLE: z.string().default("false"),
    SENTRY_DSN: z.string().optional(),
    SENTRY_ENVIRONMENT: z.string().optional(),
    SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).optional(),
    DB_CONNECTION_LIMIT: z.coerce.number().int().positive().optional(),
    DB_POOL_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(10),
    DB_CONNECT_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(5),
    DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(0).default(15000),
    REDIS_CONNECT_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
    REDIS_COMMAND_TIMEOUT_MS: z.coerce.number().int().positive().default(2000),
  })
  .superRefine((env, ctx) => {
    const isRestrictedEnv = env.NODE_ENV === "production" || env.NODE_ENV === "staging";
    if (!isRestrictedEnv) {
      return;
    }

    if (env.CORS_ALLOWED_ORIGINS.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ALLOWED_ORIGINS"],
        message: "CORS_ALLOWED_ORIGINS must be non-empty in staging/production",
      });
    }

    if (env.CORS_ALLOWED_ORIGINS.includes("*")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ALLOWED_ORIGINS"],
        message: "CORS_ALLOWED_ORIGINS must not contain '*' in staging/production",
      });
    }

    if (isPlaceholderSecret(env.JWT_ACCESS_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_ACCESS_SECRET"],
        message: "JWT_ACCESS_SECRET cannot use a dev placeholder in staging/production",
      });
    }

    if (isPlaceholderSecret(env.JWT_REFRESH_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_REFRESH_SECRET"],
        message: "JWT_REFRESH_SECRET cannot use a dev placeholder in staging/production",
      });
    }

    if (isPlaceholderSecret(env.ENCRYPTION_KEY_HEX)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ENCRYPTION_KEY_HEX"],
        message: "ENCRYPTION_KEY_HEX cannot use a dev placeholder in staging/production",
      });
    }

    if (env.NODE_ENV === "production") {
      for (const origin of env.CORS_ALLOWED_ORIGINS) {
        if (origin.includes("*")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["CORS_ALLOWED_ORIGINS"],
            message: `CORS_ALLOWED_ORIGINS must not contain wildcard patterns in production (got "${origin}")`,
          });
          continue;
        }
        let parsed: URL;
        try {
          parsed = new URL(origin);
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["CORS_ALLOWED_ORIGINS"],
            message: `CORS_ALLOWED_ORIGINS contains invalid URL "${origin}"`,
          });
          continue;
        }
        if (parsed.protocol !== "https:") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["CORS_ALLOWED_ORIGINS"],
            message: `CORS_ALLOWED_ORIGINS must use https:// in production (got "${origin}")`,
          });
        }
        if (isLocalhostHostname(parsed.hostname)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["CORS_ALLOWED_ORIGINS"],
            message: `CORS_ALLOWED_ORIGINS must not allow localhost or 127.0.0.1 in production (got "${origin}")`,
          });
        }
      }

      if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message: "JWT_REFRESH_SECRET must be distinct from JWT_ACCESS_SECRET in production",
        });
      }

      if (isWeakProdSecret(env.JWT_ACCESS_SECRET, 12)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_ACCESS_SECRET"],
          message: "JWT_ACCESS_SECRET has insufficient entropy or uses a placeholder in production",
        });
      }

      if (isWeakProdSecret(env.JWT_REFRESH_SECRET, 12)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message:
            "JWT_REFRESH_SECRET has insufficient entropy or uses a placeholder in production",
        });
      }

      if (isTrivialHexKey(env.ENCRYPTION_KEY_HEX)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ENCRYPTION_KEY_HEX"],
          message: "ENCRYPTION_KEY_HEX must not be a trivial or repeating test key in production",
        });
      }

      const keyId = env.RAZORPAY_KEY_ID.trim();
      if (
        keyId.length === 0 ||
        keyId.startsWith("rzp_test_") ||
        !keyId.startsWith("rzp_live_") ||
        isWeakProdSecret(keyId, 8) ||
        keyId.toLowerCase().includes("test")
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["RAZORPAY_KEY_ID"],
          message: "RAZORPAY_KEY_ID must be a live key (rzp_live_...) in production",
        });
      }

      if (
        env.RAZORPAY_KEY_SECRET.trim().length < 16 ||
        isWeakProdSecret(env.RAZORPAY_KEY_SECRET, 8)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["RAZORPAY_KEY_SECRET"],
          message:
            "RAZORPAY_KEY_SECRET must be a strong non-placeholder secret (>= 16 chars) in production",
        });
      }

      if (
        env.RAZORPAY_WEBHOOK_SECRET.trim().length < 16 ||
        isWeakProdSecret(env.RAZORPAY_WEBHOOK_SECRET, 8)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["RAZORPAY_WEBHOOK_SECRET"],
          message:
            "RAZORPAY_WEBHOOK_SECRET must be a strong non-placeholder secret (>= 16 chars) in production",
        });
      }

      const r2Configured =
        env.R2_ENDPOINT !== "http://localhost:9000" ||
        env.R2_ACCESS_KEY_ID !== "local_r2_access_key" ||
        env.R2_SECRET_ACCESS_KEY !== "local_r2_secret_key" ||
        env.R2_BUCKET_PUBLIC !== "petshelf-public-dev" ||
        env.R2_BUCKET_PRIVATE !== "petshelf-private-dev" ||
        Boolean(env.R2_PUBLIC_BASE_URL?.trim());

      if (r2Configured) {
        let parsedEndpoint: URL | null = null;
        try {
          parsedEndpoint = new URL(env.R2_ENDPOINT);
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["R2_ENDPOINT"],
            message: `R2_ENDPOINT must be a valid https:// URL in production (got "${env.R2_ENDPOINT}")`,
          });
        }
        if (parsedEndpoint) {
          if (parsedEndpoint.protocol !== "https:") {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["R2_ENDPOINT"],
              message: `R2_ENDPOINT must use https:// in production (got "${env.R2_ENDPOINT}")`,
            });
          }
          if (isLocalhostHostname(parsedEndpoint.hostname)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["R2_ENDPOINT"],
              message: "R2_ENDPOINT must not point to localhost or 127.0.0.1 in production",
            });
          }
        }
        if (
          env.R2_ACCESS_KEY_ID === "local_r2_access_key" ||
          isWeakProdSecret(env.R2_ACCESS_KEY_ID, 6)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["R2_ACCESS_KEY_ID"],
            message: "R2_ACCESS_KEY_ID must be a non-placeholder credential when R2 is configured",
          });
        }
        if (
          env.R2_SECRET_ACCESS_KEY === "local_r2_secret_key" ||
          env.R2_SECRET_ACCESS_KEY.trim().length < 16 ||
          isWeakProdSecret(env.R2_SECRET_ACCESS_KEY, 8)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["R2_SECRET_ACCESS_KEY"],
            message:
              "R2_SECRET_ACCESS_KEY must be a strong non-placeholder credential (>= 16 chars) when R2 is configured",
          });
        }
        if (env.R2_BUCKET_PUBLIC.trim().length === 0 || env.R2_BUCKET_PRIVATE.trim().length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["R2_BUCKET_PRIVATE"],
            message:
              "R2_BUCKET_PUBLIC and R2_BUCKET_PRIVATE must be non-empty when R2 is configured",
          });
        }
        if (env.R2_BUCKET_PUBLIC.trim() === env.R2_BUCKET_PRIVATE.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["R2_BUCKET_PRIVATE"],
            message: "R2_BUCKET_PRIVATE must be distinct from R2_BUCKET_PUBLIC",
          });
        }
      }
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}
