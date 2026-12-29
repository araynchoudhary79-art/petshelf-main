import { captureSentryException, loadSentryConfig, scrubSensitiveData } from "./sentry.js";

export type CommerceAlertType =
  "PAYMENT_FAILURE" | "WEBHOOK_SIGNATURE_FAILURE" | "CHECKOUT_STOCK_CONFLICT" | "REFUND_FAILURE";

export type CommerceAlertSeverity = "warning" | "error" | "critical";

export interface CommerceAlertInput {
  type: CommerceAlertType;
  requestId?: string | undefined;
  orderId?: string | undefined;
  subOrderId?: string | undefined;
  variantId?: string | undefined;
  paymentId?: string | undefined;
  reason?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
  error?: unknown;
}

export interface CommerceAlertLogEntry {
  event: "COMMERCE_ALERT";
  alertType: CommerceAlertType;
  severity: CommerceAlertSeverity;
  environment: string;
  requestId?: string | undefined;
  orderId?: string | undefined;
  subOrderId?: string | undefined;
  variantId?: string | undefined;
  paymentId?: string | undefined;
  reason?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
  timestamp: string;
}

const DEFAULT_SEVERITY_BY_TYPE: Record<CommerceAlertType, CommerceAlertSeverity> = {
  PAYMENT_FAILURE: "error",
  WEBHOOK_SIGNATURE_FAILURE: "critical",
  CHECKOUT_STOCK_CONFLICT: "warning",
  REFUND_FAILURE: "critical",
};

export interface CommerceAlertLogger {
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

export function buildCommerceAlertLog(
  input: CommerceAlertInput,
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date(),
): CommerceAlertLogEntry {
  const { environment } = loadSentryConfig(env);
  const severity = DEFAULT_SEVERITY_BY_TYPE[input.type];
  const scrubbedMeta = input.metadata
    ? (scrubSensitiveData(input.metadata) as Record<string, unknown>)
    : undefined;

  return {
    event: "COMMERCE_ALERT",
    alertType: input.type,
    severity,
    environment,
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.orderId ? { orderId: input.orderId } : {}),
    ...(input.subOrderId ? { subOrderId: input.subOrderId } : {}),
    ...(input.variantId ? { variantId: input.variantId } : {}),
    ...(input.paymentId ? { paymentId: input.paymentId } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
    ...(scrubbedMeta ? { metadata: scrubbedMeta } : {}),
    timestamp: now.toISOString(),
  };
}

export function emitCommerceAlert(
  input: CommerceAlertInput,
  logger?: CommerceAlertLogger | undefined,
  env: NodeJS.ProcessEnv = process.env,
): CommerceAlertLogEntry {
  const entry = buildCommerceAlertLog(input, env);

  if (logger) {
    const logMessage = `[${entry.alertType}] ${entry.reason ?? "Commerce alert triggered"}`;
    const payload = entry as unknown as Record<string, unknown>;
    if (entry.severity === "warning") {
      logger.warn(payload, logMessage);
    } else {
      logger.error(payload, logMessage);
    }
  }

  const tags: Record<string, string> = {
    alertType: entry.alertType,
    severity: entry.severity,
    environment: entry.environment,
    ...(entry.requestId ? { requestId: entry.requestId } : {}),
  };

  const extra = scrubSensitiveData({
    orderId: entry.orderId,
    subOrderId: entry.subOrderId,
    variantId: entry.variantId,
    paymentId: entry.paymentId,
    reason: entry.reason,
    metadata: entry.metadata,
  }) as Record<string, unknown>;

  const sentryError =
    input.error ?? new Error(`${entry.alertType}: ${entry.reason ?? "Alert emitted"}`);

  captureSentryException(sentryError, { tags, extra });

  return entry;
}
