# PetShelf API — Operations Runbook

## 1. OpenAPI 3.1 Contract & Swagger Verification

- Regenerate the OpenAPI 3.1 specification offline (no live PostgreSQL/Redis required):
  ```bash
  pnpm --filter @petshelf/api openapi:generate
  ```
- Verify contract parity (OpenAPI 3.1.0, zero broken `$ref`s, `/api/v1/` prefixes, monetary `*Paise` types, Prisma/shared-types enum alignment, and RFC 7807 error envelopes):
  ```bash
  pnpm --filter @petshelf/api exec tsc -p tsconfig.test.json
  node --test apps/api/dist-test/test/openapi-parity.spec.js
  ```
- Interactive Swagger UI is served at `GET /api/docs` when the API runs locally (`http://localhost:4000/api/docs`).

## 2. BullMQ Queues & Notification Operations

PetShelf registers 4 standardized BullMQ queues in `InfraModule`:

| Queue           | Purpose                                                      | Default Attempts | Backoff                | Retention                                                  |
| --------------- | ------------------------------------------------------------ | ---------------- | ---------------------- | ---------------------------------------------------------- |
| `notifications` | Transactional Email (Resend) & WhatsApp/SMS (MSG91/Interakt) | 5                | Exponential (`2000ms`) | `removeOnComplete: { count: 1000 }`, `removeOnFail: false` |
| `order-expiry`  | Unpaid order timeout & atomic stock restoration              | 3                | Exponential (`2000ms`) | `removeOnComplete: { count: 1000 }`, `removeOnFail: false` |
| `media-opt`     | `sharp` WebP conversion & EXIF stripping                     | 3                | Exponential (`2000ms`) | `removeOnComplete: { count: 1000 }`, `removeOnFail: false` |
| `settlements`   | Weekly seller payout aggregation                             | 3                | Exponential (`2000ms`) | `removeOnComplete: { count: 1000 }`, `removeOnFail: false` |

### Worker Startup & Dead-Letter Inspection

- Background queue workers only start when `ENABLE_QUEUE_WORKERS=true` (kept off in unit tests and offline OpenAPI generation).
- Failed jobs remain in Redis (`removeOnFail: false`) for operator inspection and manual retry after resolving downstream outages.
- `NotificationsWorker` intentionally rethrows `RetryableEmailError` (5xx / rate limit from Resend) and `RetryableWhatsAppError` (5xx from MSG91/Interakt) so BullMQ retries with exponential backoff without dropping notifications.
- Post-commit API enqueueing (`SellerOrdersService`, `CustomerOrdersService`, `AdminRefundsService`, `ReturnsService`, `SellerSlaMonitorService`) is **fail-open** — Redis outages never roll back committed database transactions.
- When `RESEND_API_KEY` or WhatsApp/SMS credentials are unset in non-production environments, delivery logs a structured dry-run skip and succeeds (`{ dryRun: true }`).

## 3. Jaipur Production Seeding & Seller Operations

### Production Reference Seed (Mumbai Production)

Run **only** the production reference seed on production databases:

```bash
pnpm --filter @petshelf/api seed:prod
```

- Upserts **1** city (`Jaipur`, slug `jaipur`), **26** serviceable `302xxx` PIN codes, **34** hierarchical 2-level categories across `DOG | CAT | BIRD | FISH | SMALL_PET`, and **15** pet brands.
- Never seeds demo users, demo passwords, demo sellers, addresses, or sample catalog products.
- Validates uniqueness and 6-digit PIN constraints via `validateAllSeedData()` before touching PostgreSQL.

### Day-to-Day Marketplace Operations

- **Seller KYC Approval:** `GET /api/v1/admin/sellers?kycStatus=PENDING` → `PATCH /api/v1/admin/sellers/:id/kyc`. Approvals promote the owner user to `SELLER`, write immutable `AuditLog`, and enqueue `SELLER_KYC_APPROVED`.
- **24h Packing SLA Monitoring:** `SellerSlaMonitorService.scanOverdueConfirmedSubOrders(24)` flags `CONFIRMED` sub-orders older than 24h for active approved sellers and enqueues deduplicated `SELLER_SLA_REMINDER` emails (`jobId: sla-24h:<subOrderId>`).
- **Product Moderation & PDP Cache Eviction:** `PATCH /api/v1/admin/products/:id/moderate` updates product status and evicts `catalog:pdp:<slug>` in Redis immediately.
- **Return Window Enforcement:** `POST /api/v1/sub-orders/:id/return` enforces **48 hours (2 days) + mandatory `photoUrls` proof** for consumable food/treat categories, and **7 days** for non-consumable accessories/toys/grooming items.
- **Admin Analytics Caching:** `AdminAnalyticsService` caches platform KPI breakdowns in Redis under `admin:analytics:<cityId>:<from>:<to>` (`TTL: 60s`) with fail-open fallback to PostgreSQL.

## 4. Recommended Database Composite Indexes (Handover Note for Shahab)

For final `rc1` schema review and migration sign-off, verify/add these composite indexes:

1. `SubOrder(sellerId, status, createdAt)` — speeds up Seller SubOrder inbox pagination, 24h SLA scans (`status = 'CONFIRMED'`), and Admin seller risk/fraud window queries.
2. `AuditLog(entityType, entityId, createdAt)` — accelerates entity history timelines and paginated `GET /api/v1/admin/audit-logs` filtering.
3. `Product(status, species, categoryId, minPricePaise)` — optimizes city-scoped catalog discovery, faceted filtering, and price-sorted browsing.
