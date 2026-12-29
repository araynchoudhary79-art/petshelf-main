import type { Request } from "express";

export interface SentryConfig {
  dsn?: string | undefined;
  environment: string;
  tracesSampleRate: number;
}

const SENSITIVE_HEADERS = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "x-razorpay-signature",
]);

const SENSITIVE_KEY_PATTERN =
  /(^|[_-])(password|passwd|pwd|token|secret|authorization|cookie|signature|razorpay_signature|pan|bank|account_number|ifsc|card|cvv)($|[_-])/i;

const SENSITIVE_CAMEL_KEY_PATTERN =
  /(Password|Passwd|Token|Secret|Authorization|Cookie|Signature|Pan|Bank|AccountNumber|Ifsc|Card|Cvv)$/;

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key) || SENSITIVE_CAMEL_KEY_PATTERN.test(key);
}

export function scrubSensitiveHeaders(
  headers: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!headers) {
    return headers;
  }

  const scrubbed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(headers)) {
    scrubbed[key] = SENSITIVE_HEADERS.has(key.toLowerCase()) ? "[REDACTED]" : value;
  }
  return scrubbed;
}

export function scrubSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubSensitiveData(item, depth + 1));
  }
  if (typeof value !== "object") {
    return value;
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = isSensitiveKey(key) ? "[REDACTED]" : scrubSensitiveData(val, depth + 1);
  }
  return out;
}

export function loadSentryConfig(env: NodeJS.ProcessEnv = process.env): SentryConfig {
  const dsn = env.SENTRY_DSN?.trim() || undefined;
  const environment = env.SENTRY_ENVIRONMENT?.trim() || env.NODE_ENV?.trim() || "development";
  const rawRate = Number(
    env.SENTRY_TRACES_SAMPLE_RATE ?? (environment === "production" ? "0.1" : "1.0"),
  );
  const tracesSampleRate = Number.isFinite(rawRate) ? Math.min(1, Math.max(0, rawRate)) : 0;

  return { dsn, environment, tracesSampleRate };
}

export type SentryEventLike = {
  request?: {
    headers?: Record<string, unknown>;
    cookies?: unknown;
    data?: unknown;
  };
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
};

export type SentryLike = {
  init: (options: Record<string, unknown>) => void;
  getCurrentScope?: () => { setTag: (key: string, value: string) => void };
  captureException?: (
    error: unknown,
    context?: { tags?: Record<string, string>; extra?: Record<string, unknown> },
  ) => void;
};

let activeSentry: SentryLike | null = null;

export function scrubSentryEvent<T extends SentryEventLike>(event: T): T {
  if (event.request) {
    if (event.request.headers) {
      event.request.headers = scrubSensitiveHeaders(event.request.headers) ?? {};
    }
    delete event.request.cookies;
    if (event.request.data !== undefined) {
      event.request.data = scrubSensitiveData(event.request.data);
    }
  }
  if (event.extra) {
    event.extra = scrubSensitiveData(event.extra) as Record<string, unknown>;
  }
  if (event.contexts) {
    event.contexts = scrubSensitiveData(event.contexts) as Record<string, unknown>;
  }
  return event;
}

/**
 * Initializes @sentry/node when SENTRY_DSN is configured.
 * Cleanly no-ops in local development and tests when SENTRY_DSN is empty.
 */
export async function initSentry(
  env: NodeJS.ProcessEnv = process.env,
  loader: () => Promise<SentryLike> = async () =>
    (await import("@sentry/node")) as unknown as SentryLike,
): Promise<boolean> {
  const config = loadSentryConfig(env);
  if (!config.dsn) {
    activeSentry = null;
    return false;
  }

  const sentry = await loader();
  sentry.init({
    dsn: config.dsn,
    environment: config.environment,
    tracesSampleRate: config.tracesSampleRate,
    sendDefaultPii: false,
    beforeSend(event: SentryEventLike) {
      return scrubSentryEvent(event);
    },
  });

  activeSentry = sentry;
  return true;
}

export function setSentryRequestId(requestId: string): void {
  activeSentry?.getCurrentScope?.().setTag("requestId", requestId);
}

export function captureSentryException(
  error: unknown,
  context?: { tags?: Record<string, string>; extra?: Record<string, unknown> },
): void {
  activeSentry?.captureException?.(error, context);
}

export function extractRequestId(req: Pick<Request, "headers">): string | undefined {
  const value = req.headers["x-request-id"];
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim().length > 0) {
    return value[0].trim();
  }
  return undefined;
}
