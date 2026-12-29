# Razorpay Test Mode — Staging Setup & Webhook Runbook

## 1. Environment Variables (Staging API)

Matches `apps/api/src/config/env.schema.ts` and `env-config.service.ts`:

| Variable                  | Staging Value            | Notes                                          |
| ------------------------- | ------------------------ | ---------------------------------------------- |
| `RAZORPAY_MODE`           | `test`                   | Must be `live` in Production                   |
| `RAZORPAY_KEY_ID`         | `rzp_test_<your_key_id>` | Test Mode API Key ID                           |
| `RAZORPAY_KEY_SECRET`     | `<test_key_secret>`      | >= 16 chars in Staging/Prod                    |
| `RAZORPAY_WEBHOOK_SECRET` | `<webhook_secret>`       | Shared secret configured in Razorpay Dashboard |

## 2. Dashboard Webhook Configuration

- **Webhook URL:** `https://api.staging.petshelf.in/api/v1/webhooks/razorpay`
- **Secret:** Same value as `RAZORPAY_WEBHOOK_SECRET`
- **Active Events:**
  - `payment.captured`
  - `payment.failed`
  - `refund.processed`
- **Controller:** `apps/api/src/modules/payments/webhooks.controller.ts` (`POST /api/v1/webhooks/razorpay`)
  - Bypasses `JwtAuthGuard`, `RolesGuard`, and `CsrfGuard`.
  - Verifies **raw-body** HMAC-SHA256 signature via header `x-razorpay-signature` against `req.rawBody`.
  - Deduplicates retries via `x-razorpay-event-id`.

## 3. Manual HMAC-SHA256 Verification & Replay Test

```bash
export API_BASE_URL="https://api.staging.petshelf.in/api/v1"
export RAZORPAY_WEBHOOK_SECRET="<staging-webhook-secret>"
./docker/VERIFY_WEEK9_COMMERCE.sh
```

The script verifies:

1. Missing `x-razorpay-signature` -> **HTTP 401**.
2. Tampered `x-razorpay-signature` -> **HTTP 401**.
3. Valid HMAC-SHA256 (`openssl dgst -sha256 -hmac`) with unique `x-razorpay-event-id` -> **HTTP 200**.
4. Exact replay of the same `x-razorpay-event-id` -> **HTTP 200** (idempotent, zero duplicate ledger entries).

## 4. Secret Rotation Runbook

1. Generate a new strong secret (`openssl rand -hex 32`) in your password manager.
2. Update `RAZORPAY_WEBHOOK_SECRET` in the Staging secret store and redeploy API replicas.
3. Update the webhook secret in the Razorpay Dashboard **Test Mode -> Webhooks** immediately after rollout.
4. Run `./docker/VERIFY_WEEK9_COMMERCE.sh` and confirm `200` on valid HMAC and `401` on invalid signatures.
5. Check Sentry & Pino logs for zero `x-razorpay-signature` verification failures (note: `x-razorpay-signature` is scrubbed in `apps/api/src/observability/sentry.ts`).
