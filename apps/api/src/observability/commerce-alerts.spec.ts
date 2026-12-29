import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCommerceAlertLog,
  emitCommerceAlert,
  type CommerceAlertLogger,
} from "./commerce-alerts.js";

describe("commerce-alerts", () => {
  it("builds structured Pino alert entries with severity mapping and PII scrubbing", () => {
    const entry = buildCommerceAlertLog(
      {
        type: "WEBHOOK_SIGNATURE_FAILURE",
        requestId: "req-abc-123",
        reason: "HMAC mismatch on Razorpay webhook",
        metadata: {
          razorpay_signature: "secret-sig-value",
          eventId: "evt_001",
          nested: { token: "super-secret-token" },
        },
      },
      { SENTRY_ENVIRONMENT: "staging" },
      new Date("2026-12-27T12:00:00.000Z"),
    );

    assert.equal(entry.event, "COMMERCE_ALERT");
    assert.equal(entry.alertType, "WEBHOOK_SIGNATURE_FAILURE");
    assert.equal(entry.severity, "critical");
    assert.equal(entry.environment, "staging");
    assert.equal(entry.requestId, "req-abc-123");
    assert.equal(entry.timestamp, "2026-12-27T12:00:00.000Z");
    assert.equal(entry.metadata?.razorpay_signature, "[REDACTED]");
    assert.equal(entry.metadata?.eventId, "evt_001");
    assert.equal((entry.metadata?.nested as Record<string, unknown>)?.token, "[REDACTED]");
  });

  it("routes CHECKOUT_STOCK_CONFLICT to logger.warn and REFUND_FAILURE/PAYMENT_FAILURE to logger.error", () => {
    const warns: Array<{ obj: Record<string, unknown>; msg: string }> = [];
    const errors: Array<{ obj: Record<string, unknown>; msg: string }> = [];
    const logger: CommerceAlertLogger = {
      warn: (obj, msg) => warns.push({ obj, msg }),
      error: (obj, msg) => errors.push({ obj, msg }),
    };

    emitCommerceAlert(
      {
        type: "CHECKOUT_STOCK_CONFLICT",
        requestId: "req-stock-1",
        variantId: "var-hot-sku",
        reason: "409 Conflict during concurrent checkout",
      },
      logger,
    );

    emitCommerceAlert(
      {
        type: "PAYMENT_FAILURE",
        requestId: "req-pay-1",
        orderId: "ord-1",
        reason: "Razorpay capture failed",
      },
      logger,
    );

    emitCommerceAlert(
      {
        type: "REFUND_FAILURE",
        requestId: "req-ref-1",
        subOrderId: "sub-1",
        reason: "Gateway timeout during refund",
      },
      logger,
    );

    assert.equal(warns.length, 1);
    assert.equal(warns[0]?.obj.alertType, "CHECKOUT_STOCK_CONFLICT");
    assert.equal(errors.length, 2);
    assert.equal(errors[0]?.obj.alertType, "PAYMENT_FAILURE");
    assert.equal(errors[1]?.obj.alertType, "REFUND_FAILURE");
  });
});
