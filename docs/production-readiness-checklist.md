# PetShelf Production-Readiness Checklist (`v1.0.0-rc1` → `v1.0.0`)

**Owner (Core Backend, Payments, Ledger & Migrations):** Shahab  
**Launch Market:** Jaipur (multi-city ready)  
**Legend:** `[x]` Verified locally by Shahab (exact evidence noted) · `[ ]` Pending Staging / Production / Live-key / Teammate execution

---

## 1. Week 12 — `v1.0.0-rc1` Backend Security & Code-Freeze Sign-Off

- [x] **Fail-fast production config (`env.schema.ts`)** — Blocks wildcard/non-HTTPS/`localhost` `CORS_ALLOWED_ORIGINS`, `rzp_test_*` keys, placeholder secrets, identical JWT access/refresh secrets, and trivial/repeating `ENCRYPTION_KEY_HEX` in `NODE_ENV=production` (`apps/api/src/config/env.schema.spec.ts`).
- [x] **Full-API RBAC & ownership matrix** — `role-ownership-matrix.int-spec.ts` covers all **75** `/api/v1/*` routes (incl. `/api/v1/media/presign` and `/api/v1/media/kyc/presign-view`) across 5 actors (`unauth`, `customer`, `sellerA`, `sellerB`, `admin`) with zero uncovered routes.
- [x] **Private R2 Media & 60s Admin KYC viewer** — `apps/api/src/modules/media/` ported & hardened (`POST /api/v1/media/presign` purpose-based RBAC + `@ZodBody` + UUID userId-scoped keys; `POST /api/v1/media/kyc/presign-view` ADMIN-only 60s private GET + mandatory `ADMIN_VIEW_KYC_DOCUMENT` audit log; `sharp` WebP worker gated on `ENABLE_QUEUE_WORKERS === "true"`).
- [x] **Admin DB-backed ops & GIN trigram search** — All 7 previously stubbed `/api/v1/admin/*` routes (`overview`, `analytics`, `orders`, `audit-logs`, `fraud-alerts`, audited `POST /cities` & `POST /pincodes`) and `GET /api/v1/search` are DB-backed; `postgres-search.service.ts` uses the GIN-indexable `p.title % q` operator; `SellerServiceAreasService` writes immutable audit logs; verified in `admin-and-search.int-spec.ts`.
- [x] **Docker stack, CI `test:int`, `main`-targeted Staging workflow & k6 load suite** — `docker-compose.yml` (Postgres 16, Redis 7, MinIO w/ aligned buckets), `docker/api.Dockerfile` (`PORT=4000`), `.github/workflows/ci.yml` (`integration-test` job), `.github/workflows/deploy-staging.yml` (`main` branch trigger), and `tests/load/catalog-and-checkout.js` validated locally (`docker compose config --quiet` exit `0`).
- [x] **Sentry backend wiring** — `@sentry/node` initialized in `main.ts` (clean no-op when `SENTRY_DSN` unset), 5xx reporting in `GlobalExceptionFilter` / `GlobalHttpExceptionFilter`, and strict `beforeSend` scrubbing (`sentry.spec.ts`).
- [x] **Frontend port, `Idempotency-Key`, MSW & typecheck alignment** — Removed stale `apps/web/.next/`, aligned `.env.example`/`api-client.ts`/`handlers.ts` defaults to `http://localhost:4000`, added `createIdempotencyKey()` + `idempotencyKey` option, aligned MSW mocks (`orders`, `checkout`, `wishlist`, `reviews`, string paise), and updated `docs/api-contract-alignment.md`.
- [x] **Cross-seller `403` IDOR suite** — `cross-seller-idor.int-spec.ts` verifies 9 cross-seller isolation cases across products, variants, and sub-orders.
- [x] **HTTP security & abuse controls** — `security-matrix.int-spec.ts` verifies `401`/`403` RBAC, CSRF `X-Requested-With` + Origin enforcement, refresh-token rotation + reuse family revocation, and 5-attempt / 15-min `423 ACCOUNT_LOCKED` lockout.
- [x] **Immutable DB audit & ledger triggers** — `0002_audit_logs_immutable` and `0006_ledger_entries_immutable` block `UPDATE`, `DELETE`, and `TRUNCATE` (SQLSTATE `55000`); verified in `audit-log.int-spec.ts` and `payments-release-blockers.int-spec.ts`.
- [x] **Expand-and-Contract migration safety** — `0001`–`0008` audited and guarded by `apps/api/src/infra/migration-safety.spec.ts`; runbook documented in `docs/migration-rollback-runbook.md`.
- [x] **DB/Redis runtime hardening** — Configurable pool/connect/statement timeouts (`DB_*`, `REDIS_*`) with bounded health-check timeouts and graceful shutdown hooks in `PrismaService` and `RedisService`.
- [x] **Automated backend launch dress rehearsal** — `apps/api/test/launch-dress-rehearsal.int-spec.ts` verifies Jaipur multi-vendor checkout, idempotency, webhook replay protection, mixed settlement + refund cancellation, verified reviews, and `LedgerReconciliationService` balance on PostgreSQL 16.
- [ ] **Merge `petshelf#7` and uncommitted Weeks 12–14 + Steps 1–4 work into `main`, tag `v1.0.0-rc1`** _(Pending PR review & release cut)_.
- [ ] **Full Storefront / Seller / Admin UI screens & Playwright E2E** — Build customer storefront (`/products/[slug]`, `/cart`, `/checkout` w/ Razorpay modal, `/account/*`, compliance footer), Seller/Admin operational screens, and 6 Playwright journeys in `tests/e2e/` _(Pending Pratham / Aditya)_.

---

## 2. Week 13 — Live ₹10 Razorpay Payment & Full Refund Runbook

> **Pre-condition:** Execute only on Production (Mumbai region) with live `rzp_live_*` credentials and an approved internal Jaipur test seller + SKU priced at **₹10.00 (`1000` paise)**. Never store or paste live secrets into Git or tickets.

1. [ ] **Verify live boot config** — Confirm container started with `NODE_ENV=production`, `RAZORPAY_KEY_ID=rzp_live_*`, `RAZORPAY_MODE=live`, HTTPS-only `CORS_ALLOWED_ORIGINS`, and `GET /health` returns HTTP `200`.
2. [ ] **Place ₹10 live order** — Using an internal customer account and Jaipur serviceable PIN (`302017`), checkout a single ₹10.00 SKU (`totalPaise === 1000`). Record `orderId`, `subOrderId`, `orderNumber`, and `razorpayOrderId`.
3. [ ] **Complete live payment** — Pay ₹10.00 via UPI/Card in Razorpay Checkout. Confirm webhook `payment.captured` lands with HTTP `200`, `webhook_events` stores the event once, and `order.status` + `subOrder.status` transition to `CONFIRMED`.
4. [ ] **Verify double-entry capture** — Run `LedgerReconciliationService.reconcile()` (or read-only SQL check) and confirm `balanced === true`, `discrepancyPaise === "0"`, and `PLATFORM_COMMISSION + SELLER_PAYABLE === 1000`.
5. [ ] **Trigger full ₹10 refund** — Cancel/refund the `SubOrder` via the authenticated admin/customer refund flow. Record `gatewayRefundId` and confirm Razorpay Dashboard shows the ₹10.00 refund initiated/processed.
6. [ ] **Verify refund reversal & stock restore** — Confirm `payment.status === "REFUNDED"`, `subOrder.status` updated, variant stock incremented back by `1`, and `REFUND_OUTFLOW` ledger credit equals `1000` paise with `discrepancyPaise === "0"`.
7. [ ] **Archive evidence** — Attach redacted screenshots (`orderNumber`, Razorpay `pay_*` and `rfnd_*` IDs, reconciliation JSON output) to the `v1.0.0` release record.

---

## 3. Week 14 — Six-Gate Production-Readiness Checklist

### Gate 1: Security

- [x] Fail-fast production env validation (`CORS_ALLOWED_ORIGINS`, live Razorpay keys, distinct high-entropy JWT & AES-256-GCM secrets) (`env.schema.spec.ts`).
- [x] Argon2id password hashing, 15m JWTs, 7d rotating HttpOnly refresh cookies with reuse revocation, CSRF guard, and account lockout (`auth.int-spec.ts`, `security-matrix.int-spec.ts`).
- [x] AES-256-GCM encryption for seller PAN/bank data with random IV & AAD (`encryption.service.spec.ts`).
- [x] 75-route RBAC/ownership matrix & 9-case cross-seller `403` IDOR suite green.
- [x] Private R2 KYC viewer (`POST /api/v1/media/kyc/presign-view`) enforces ADMIN-only 60s signed GET + immutable `ADMIN_VIEW_KYC_DOCUMENT` audit log.
- [ ] External/staging secrets manager populated (zero secrets in `.env` files or images) and `TRUST_PROXY` tuned to the exact ingress hop count _(Pending Infra/Aditya)_.
- [ ] Dependency vulnerability scan (`pnpm audit --prod`) and container image scan clean _(Pending CI/Aditya)_.

### Gate 2: Payments & Financial Integrity

- [x] Pure `BigInt` integer-paise math across checkout, commission-on-subtotal, refund reversals, and settlements.
- [x] HMAC-SHA256 raw-body webhook signature check (`401` on invalid/missing) and idempotent `webhook_events` replay guard (`payments-release-blockers.int-spec.ts`).
- [x] Lock-safe checkout & `refundSubOrder` (zero DB row locks held across Razorpay HTTP calls; double-refund & already-settled `409` guards).
- [x] Automated `LedgerReconciliationService` (`balanced`, `discrepancyPaise`, payment/settlement parity) verified on unit + PostgreSQL 16 integration suites.
- [ ] Live ₹10 payment + full refund test completed in Production (Section 2 above) _(Pending Prod launch window)_.
- [ ] Razorpay live webhook endpoint registered over HTTPS with `payment.captured`, `payment.failed`, and `refund.processed` enabled _(Pending Shahab/Aditya)_.

### Gate 3: Data & Recovery

- [x] Sequential Expand-and-Contract migrations `0001`–`0008` verified with zero unintended drift (only expected `0008` `gin_trgm_ops` `products.title` DSL diff).
- [x] `docs/migration-rollback-runbook.md` written and immutability triggers (`0002`, `0006`) + `CHECK` constraints (`0001`) verified.
- [x] Automated `apps/api/src/infra/migration-safety.spec.ts` passing in unit tests.
- [ ] Automated daily PostgreSQL backups + Point-in-Time Recovery (PITR) enabled and **restore drill executed** on a non-prod instance _(Pending Infra/Aditya)_.
- [ ] Pre-create `0008` GIN indexes with `CONCURRENTLY` if migrating a large live `products` table (>100k rows).

### Gate 4: Observability & Performance

- [x] `/health` checks Postgres & Redis with bounded 2s timeouts and returns HTTP `503` when degraded (envelope-bypassed JSON schema aligned with `openapi.json`).
- [x] Local benchmarks meet targets: Search `p95 = 138.54 ms` (`< 300 ms`), PDP `p95 = 8.40 ms` (`< 300 ms`), Checkout `p95 < 600 ms` bench script wired.
- [x] Sentry backend SDK (`@sentry/node`) wired with header/cookie/secret scrubbing (`sentry.spec.ts`); `tests/load/catalog-and-checkout.js` k6 script ready.
- [ ] Live Sentry DSN, uptime monitor on `/health`, structured log aggregation, and 5xx / webhook-failure / BullMQ-failure alerts configured on Mumbai Staging/Production _(Pending Infra/Aditya)_.
- [ ] Execute `tests/load/catalog-and-checkout.js` k6 load test against Mumbai Staging environment with `DB_CONNECTION_LIMIT` tuned _(Pending Staging)_.

### Gate 5: India Compliance

- [x] Monetary amounts stored strictly in integer INR paise (`BIGINT`) with server-side tax/commission/delivery calculation.
- [x] Sensitive seller KYC docs validated with safe key schema and PAN encrypted at rest; immutable audit logs record auth, admin, order, payment, and settlement actions.
- [ ] Terms of Service, Privacy Policy (DPDP Act alignment), Refund/Return Policy, and Grievance Officer contact published on storefront _(Pending Legal/Pratham)_.
- [ ] GST invoice format, seller TDS/TCS accounting export review, and Razorpay Route/Settlement KYC verified _(Pending Finance/Ops)_.

### Gate 6: Jaipur Operations

- [x] Serviceable Jaipur PIN validation enforced at address creation and checkout; multi-vendor order splitting and per-seller delivery fees verified in `launch-dress-rehearsal.int-spec.ts`.
- [x] Weekly settlement job (`SettlementsService`) excludes cancelled/unpaid orders and enforces 7-day post-delivery return window + `UNIQUE(sub_order_id)`.
- [ ] **Ops / Finance policy for `PARTIALLY_REFUNDED` multi-vendor orders** — `SettlementsService.calculateWeeklySettlements()` intentionally holds any parent order whose payment is `PARTIALLY_REFUNDED` (asserted in `settlements.int-spec.ts`). If Seller B cancels/refunds _before_ Monday's settlement run, Seller A's `DELIVERED` sub-order requires manual finance clearance or a future per-sub-order refund-tracking upgrade _(Pending Ops/Shahab decision post-`v1.0.0`)_.
- [ ] Production Jaipur PIN seed data, initial approved sellers (KYC complete + `seller_service_areas` configured), and curated launch catalog loaded _(Pending Ops/Adarsh)_.
- [ ] Seller onboarding SOP, customer support escalation matrix, and Day 70 Launch Health Report owner assigned _(Pending Ops/Shahab)_.
