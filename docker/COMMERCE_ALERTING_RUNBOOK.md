# Commerce Alerting Runbook (Sentry & Pino)

Structured alerts are emitted via `apps/api/src/observability/commerce-alerts.ts`, reusing `scrubSensitiveData()` and `captureSentryException()` from `apps/api/src/observability/sentry.ts` with `requestId` correlation.

## 1. Sentry Alert Rules

| Alert Type                  | Severity   | Threshold      | Sliding Window | Routing                                      |
| --------------------------- | ---------- | -------------- | -------------- | -------------------------------------------- |
| `WEBHOOK_SIGNATURE_FAILURE` | `critical` | `>= 3` events  | `5 minutes`    | Pager / `#petshelf-alerts` immediately       |
| `REFUND_FAILURE`            | `critical` | `>= 1` event   | `5 minutes`    | Pager / `#petshelf-alerts` immediately       |
| `PAYMENT_FAILURE`           | `error`    | `>= 5` events  | `10 minutes`   | `#petshelf-alerts` + on-call check           |
| `CHECKOUT_STOCK_CONFLICT`   | `warning`  | `>= 20` events | `5 minutes`    | `#petshelf-ops` (monitor hot-SKU contention) |

### Recommended Sentry Filter Queries

- `alertType:WEBHOOK_SIGNATURE_FAILURE environment:production`
- `alertType:REFUND_FAILURE environment:staging`
- `alertType:PAYMENT_FAILURE requestId:<uuid>`
- `alertType:CHECKOUT_STOCK_CONFLICT environment:production`

## 2. Copy-Paste Pino JSON Log Queries

Filter structured JSON logs (`jq` or log aggregator):

```bash
# All critical commerce alerts
jq 'select(.event == "COMMERCE_ALERT" and .severity == "critical")' api.log

# Trace a single failing request end-to-end by requestId
jq 'select(.requestId == "<REQUEST_ID>" or .req.id == "<REQUEST_ID>")' api.log

# Razorpay webhook signature failures (never contains raw signature)
jq 'select(.alertType == "WEBHOOK_SIGNATURE_FAILURE")' api.log

# Checkout 409 hot-SKU stock conflicts
jq 'select(.alertType == "CHECKOUT_STOCK_CONFLICT") | {time: .timestamp, variantId, requestId, reason}' api.log
```

## 3. Triage Checklist

1. **Webhook Signature Spike:** Verify `RAZORPAY_WEBHOOK_SECRET` matches the Razorpay Dashboard and inspect if a proxy mutated `req.rawBody`.
2. **Refund Failure:** Check Razorpay Test/Live Dashboard status for `subOrderId`, verify ledger remains balanced, and retry only with the **same `Idempotency-Key`**.
3. **Checkout `409` Spike:** Identify contested `variantId` in logs, check `/seller/inventory`, and alert the Jaipur seller if stock needs replenishment.
