# PetShelf `v1.0.0` Launch Health Report (Week 14, Day 70)

> Fill in every `<placeholder>` using live Production telemetry at T+24h (and update at T+7d). Do **not** paste secrets, raw tokens, or customer PII.

## 1. Release Metadata

| Field                        | Value                                                                 |
| ---------------------------- | --------------------------------------------------------------------- |
| Release Tag                  | `v1.0.0`                                                              |
| Commit SHA                   | `<commit-sha>`                                                        |
| Migration Head               | `0008_search_fts_pg_trgm` (verify via `prisma migrate status`)        |
| Environment / Region         | Production — Mumbai (`ap-south-1` / `<host>`)                         |
| Launch Timestamp (IST / UTC) | `<YYYY-MM-DD HH:MM IST>` / `<YYYY-MM-DD HH:MM UTC>`                   |
| Reporting Window             | `<start UTC>` → `<end UTC>`                                           |
| On-Call Owners               | Backend: Shahab · Search/Admin: Adarsh · Web: Pratham · Infra: Aditya |

---

## 2. Uptime & Availability

| Component               | Target      | Observed   | Incidents / Notes             |
| ----------------------- | ----------- | ---------- | ----------------------------- |
| API (`GET /health`)     | `>= 99.9%`  | `<xx.xx%>` | `<none / summary>`            |
| PostgreSQL 16           | `>= 99.95%` | `<xx.xx%>` | `<pool usage / slow queries>` |
| Redis 7                 | `>= 99.9%`  | `<xx.xx%>` | `<evictions / reconnects>`    |
| Storefront (`apps/web`) | `>= 99.9%`  | `<xx.xx%>` | `<none / summary>`            |

---

## 3. Latency SLIs (Mumbai Production)

| Flow                                      | Target         | Local Benchmark Baseline              | Observed `p50` | Observed `p95` | Status               |
| ----------------------------------------- | -------------- | ------------------------------------- | -------------- | -------------- | -------------------- |
| Search (`GET /api/v1/products?q=...`)     | `p95 < 300 ms` | `138.54 ms` (5k SKUs, Testcontainers) | `<ms>`         | `<ms>`         | `PASS / WARN / FAIL` |
| PDP (`GET /api/v1/products/:slug`)        | `p95 < 300 ms` | `8.40 ms` (5k SKUs, Testcontainers)   | `<ms>`         | `<ms>`         | `PASS / WARN / FAIL` |
| Checkout (`POST /api/v1/orders/checkout`) | `p95 < 600 ms` | `bench:checkout` baseline             | `<ms>`         | `<ms>`         | `PASS / WARN / FAIL` |

---

## 4. Razorpay Webhooks & Paise-Exact Ledger Reconciliation

| Metric                                               | Target                    | Observed                         |
| ---------------------------------------------------- | ------------------------- | -------------------------------- |
| `payment.captured` webhooks processed                | 100% of captured payments | `<count>`                        |
| `webhook_events` with `processing_error IS NOT NULL` | `0`                       | `<count>`                        |
| Duplicate/replayed webhooks safely deduplicated      | 100%                      | `<count>`                        |
| Invalid signature (`401`) rejections                 | Monitor for anomalies     | `<count>`                        |
| Pending-order expiry reconciliation errors           | `0`                       | `<count>`                        |
| Live ₹10 smoke payment + refund verified             | Complete                  | `<orderNumber / pay_* / rfnd_*>` |

### `LedgerReconciliationService.reconcile()` Output

```json
{
  "balanced": true,
  "totalDebitsPaise": "<string>",
  "totalCreditsPaise": "<string>",
  "discrepancyPaise": "0",
  "checkedPayments": 0,
  "checkedSettlements": 0,
  "anomalies": []
}
```

> **Escalation rule:** Any `balanced: false`, `discrepancyPaise !== "0"`, or non-empty `anomalies` array is a **Sev-1 financial incident** — freeze settlements immediately and investigate using compensating reversal entries (never mutate `ledger_entries`).

---

## 5. Errors, Queues & Security Signals

| Signal                                                            | Target                       | Observed  | Notes                        |
| ----------------------------------------------------------------- | ---------------------------- | --------- | ---------------------------- |
| Sentry unhandled errors (API)                                     | `0` Sev-1 / low noise        | `<count>` | `<top issue IDs>`            |
| Sentry unhandled errors (Web)                                     | `0` Sev-1 / low noise        | `<count>` | `<top issue IDs>`            |
| HTTP `5xx` error rate                                             | `< 0.5%`                     | `<x.xx%>` | `<routes>`                   |
| BullMQ failed jobs (`settlements` / `notifications` / `payments`) | `0` stuck                    | `<count>` | `<details>`                  |
| Rate-limit `429` spikes                                           | Expected baseline only       | `<count>` | `<auth / pincode / general>` |
| Account lockouts (`423 ACCOUNT_LOCKED`)                           | No credential-stuffing spike | `<count>` | `<details>`                  |

---

## 6. Jaipur Launch Sign-Off

| Owner   | Track                           | Decision    | Notes     |
| ------- | ------------------------------- | ----------- | --------- |
| Shahab  | Core Backend, Payments & Ledger | `GO / HOLD` | `<notes>` |
| Adarsh  | Catalog, Search & Seller/Admin  | `GO / HOLD` | `<notes>` |
| Pratham | Web Storefront & Dashboards     | `GO / HOLD` | `<notes>` |
| Aditya  | Infra, Backups & Observability  | `GO / HOLD` | `<notes>` |
