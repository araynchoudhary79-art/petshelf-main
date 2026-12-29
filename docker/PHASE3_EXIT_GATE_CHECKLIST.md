# Phase 3 Exit Gate Sign-Off Checklist (Orders, Payments, Refunds & Returns)

## 1. Exit Gate Requirements

| #   | Requirement                                                      | Verification / Artifact                                                                                                                                                                         | Status                                      |
| --- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1   | **Release-blocker commerce & security integration suites green** | `payments-release-blockers.int-spec.ts`, `role-ownership-matrix.int-spec.ts`, `checkout-concurrency.int-spec.ts`                                                                                | Verified Green (17/17 suites in `test:int`) |
| 2   | **Checkout & order `p95 < 600ms` latency budget**                | `docker/VERIFY_PHASE3_EXIT_GATE.sh` (`MAX_COMMERCE_MS=600`)                                                                                                                                     | Ready for Staging Run                       |
| 3   | **E2E Staging commerce flow**                                    | `cart -> Razorpay Test payment -> HMAC webhook -> Seller Pack/Ship AWB -> Admin Refund -> Double-entry ledger reversal` (`docker/VERIFY_WEEK9_COMMERCE.sh`, `docker/RAZORPAY_STAGING_SETUP.md`) | Ready for Staging Run                       |
| 4   | **Seller Earnings & authoritative Payout CSV export**            | `/seller/earnings` + `payout-csv.ts` (`escapeCsvCell`, ISO-8601 `.datetime()` dates, BigInt paise math)                                                                                         | Verified Green                              |
| 5   | **Admin Returns/Dispute queue & consumable policy indicator**    | `/admin/returns` + `isSafeEvidenceUrl()` XSS/protocol guard + `returns.test.ts`                                                                                                                 | Verified Green                              |
| 6   | **Sentry alert capture & Pino `requestId` commerce log audit**   | `apps/api/src/observability/commerce-alerts.ts` + `commerce-alerts.spec.ts` + `docker/COMMERCE_ALERTING_RUNBOOK.md`                                                                             | Verified Green                              |
| 7   | **GHCR Staging Docker tag lowercase fix**                        | `.github/workflows/deploy-staging.yml` (`tr '[:upper:]' '[:lower:]'`)                                                                                                                           | Fixed & Verified YAML                       |

---

## 2. Consolidated Backend Handoff Table (for Shahab / Adarsh)

Eight unmounted read endpoints/fields discovered across Phases 1–3, all handled gracefully by the frontend today:

| #   | Missing Endpoint / Field                | Current Portal Consumer                      | Current FE Fallback Behavior                                            |
| --- | --------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | `GET /api/v1/admin/users`               | `/admin/users` (`admin-directory-api.ts`)    | Returns empty list on `404`                                             |
| 2   | `GET /api/v1/admin/moderation/products` | `/admin/moderation` (`moderation-api.ts`)    | Returns empty list on `404`                                             |
| 3   | `GET /api/v1/admin/pincodes?cityId=...` | `/admin/cities` (`cities-api.ts`)            | Returns `[]` on `404`; shows PINs created in session                    |
| 4   | `GET /api/v1/seller/products/:id`       | `/seller/products/[id]` (`products-api.ts`)  | Scans paginated `GET /api/v1/seller/products` across all pages          |
| 5   | `isConsumable` on `SellerOrderItemDto`  | `/seller/orders` (`pack-ship-modal.tsx`)     | Defaults `hasConsumableItems` to `false` on live API until returned     |
| 6   | `GET /api/v1/admin/orders/:id`          | `/admin/orders/[id]` (`order-detail-api.ts`) | Scans paginated `GET /api/v1/admin/orders` and displays fallback notice |
| 7   | `GET /api/v1/admin/orders/:id/ledger`   | `/admin/orders/[id]` (`order-detail-api.ts`) | Displays "Ledger read endpoint not yet mounted" notice on `404`         |
| 8   | `GET /api/v1/admin/returns`             | `/admin/returns` (`returns-api.ts`)          | Displays "Backend Endpoint Pending" banner on `404`                     |
