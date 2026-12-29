const SENSITIVE_HEADERS = new Set(["authorization", "cookie", "set-cookie", "x-api-key"]);

export function getWebSentryOptions() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;
  const environment =
    process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV || "development";

  if (!dsn) {
    return null;
  }

  return {
    dsn,
    environment,
    tracesSampleRate: environment === "production" ? 0.1 : 1.0,
    sendDefaultPii: false,
    beforeSend<T extends { request?: { headers?: Record<string, unknown>; cookies?: unknown } }>(
      event: T,
    ): T {
      if (event.request?.headers) {
        const cleaned: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(event.request.headers)) {
          cleaned[key] = SENSITIVE_HEADERS.has(key.toLowerCase()) ? "[REDACTED]" : value;
        }
        event.request.headers = cleaned;
      }
      if (event.request) {
        delete event.request.cookies;
      }
      return event;
    },
  };
}
