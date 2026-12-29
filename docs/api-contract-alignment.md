# PetShelf API Contract Alignment

**Scope:** Single source of truth between `apps/api/src/` (post-PR #4/#5 + Week 6–7 hardening), `apps/api/openapi.json`, `packages/shared-types/`, and `apps/web/src/lib/api-client.ts` / `apps/web/src/mocks/`.

**Default Local Base URL (Aligned):**

- **Backend (`apps/api`):** `http://localhost:4000` (`PORT=4000` in `apps/api/src/config/env.schema.ts`, `apps/api/.env.example`, and root `.env.example`).
- **Frontend (`apps/web`):** `http://localhost:4000` default in `apps/web/src/lib/api-client.ts` and `apps/web/src/mocks/handlers.ts` (plus `Idempotency-Key` request option and `createIdempotencyKey()` helper).

---

## 1. Global Envelopes, Pagination & Required Headers

- **Success envelope (`ResponseEnvelopeInterceptor`):** `{ "success": true, "data": T, "meta"?: { "page", "limit", "total", "totalPages" } }`.
  - Exceptions (`@SkipResponseEnvelope()`): `GET /health` (top-level JSON `HealthResponse`) and `GET /api/v1/seller/payouts/export` (`text/csv`).
- **Error envelope (`GlobalExceptionFilter`, `application/problem+json`):** `{ "success": false, "error": { "code", "message", "details?", "requestId" } }`.
- **Pagination envelope split:**
  - `GET /api/v1/products`, `GET /api/v1/orders`, `GET /api/v1/seller/products`, `GET /api/v1/seller/sub-orders`, `GET /api/v1/admin/sellers` use `{ "success": true, "data": T[], "meta": { page, limit, total, totalPages } }`.
  - `GET /api/v1/products/:id/reviews` still returns `{ "success": true, "data": { items: T[], pagination: { page, limit, total, totalPages } } }` (update MSW/frontend or standardize in a follow-up PR).
- **Paise serialization split (flagged for unification):**
  - `Cart`, `POST /api/v1/orders/checkout`, `AdminRefundsService` (`POST /api/v1/admin/sub-orders/:id/refund`), and `LedgerService` emit **string** paise (e.g., `"164801"`).
  - `Catalog`, `CustomerOrdersService` (`GET /api/v1/orders`, `GET /api/v1/orders/:id`), `SellerPortal` (`products`, `variants`, `sub-orders`, `earnings`), and `SellerServiceAreas` currently emit **number** paise (e.g., `164801`).
- **Required headers:**
  - `X-Request-Id`: Optional incoming UUID, always echoed on response headers.
  - `Authorization: Bearer <accessToken>`: Required on all private routes (`15m` HS256 JWT).
  - `X-Requested-With: XMLHttpRequest` + `credentials: "include"` + allowed `Origin`/`Referer`: Required by `CsrfGuard` on `POST /api/v1/auth/refresh` and `POST /api/v1/auth/logout`.
  - `Idempotency-Key` (8–128 chars, UUID recommended): Required on `POST /api/v1/orders/checkout`.
  - `X-Razorpay-Signature` (HMAC-SHA256 hex digest of raw body) + optional `X-Razorpay-Event-Id`: Required on `POST /api/v1/webhooks/razorpay`.

---

## 2. Live Implemented Endpoints (75 `/api/v1/*` Routes + `/health`)

### Health & Public Storefront

| Endpoint                                      | Method | Auth / Rate Limit                         | Notes                                                                                                                                                                                                                      |
| --------------------------------------------- | ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/health`                                     | `GET`  | Public, `@RateLimit("none")`, no envelope | `200` (`ok`) or `503` (`degraded`) with `checks.postgres` and `checks.redis`.                                                                                                                                              |
| `/api/v1/cities`                              | `GET`  | Public, general (`100/min`)               | Active cities (`CityDto[]`).                                                                                                                                                                                               |
| `/api/v1/serviceability/check?pincode=XXXXXX` | `GET`  | Public, **`pincode` (`30/min`)**          | Returns `{ pincode, serviceable, cityId, cityName, state, areaName, codEnabled }` (Redis cached).                                                                                                                          |
| `/api/v1/categories`                          | `GET`  | Public, general                           | Hierarchical or flat categories (`species`, `flat`).                                                                                                                                                                       |
| `/api/v1/brands`                              | `GET`  | Public, general                           | Active pet brands (`species`).                                                                                                                                                                                             |
| `/api/v1/products`                            | `GET`  | Public, general                           | **Real PostgreSQL FTS + `pg_trgm` search & browse endpoint** (`q`, `cityId`, `pincode`, `species`, `categoryId`, `brandId`, `minPrice`, `maxPrice`, `inStock`, `sort`, `page`, `limit`). Uses `{ data, meta }` pagination. |
| `/api/v1/products/:slug`                      | `GET`  | Public, general                           | Full PDP (`pincode`, `cityId`). Unfiltered PDP is Redis cached (`300s`), invalidated on seller mutations.                                                                                                                  |
| `/api/v1/products/:id/reviews`                | `GET`  | Public, general                           | Paginated public reviews (`{ items, pagination }`, zero PII).                                                                                                                                                              |

### Auth & Customer Account

| Endpoint                                                          | Method            | Auth / Rate Limit            | Notes                                                                                                                |
| ----------------------------------------------------------------- | ----------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `/api/v1/auth/register`                                           | `POST`            | Public, `auth` (`5/min`)     | `RegisterSchema`. Sets `HttpOnly` refresh cookie; returns `201` `{ accessToken, expiresIn, user }`.                  |
| `/api/v1/auth/login`                                              | `POST`            | Public, `auth` (`5/min`)     | `LoginSchema`. Locks after 5 failed attempts (`423 ACCOUNT_LOCKED`). Sets refresh cookie; returns `200`.             |
| `/api/v1/auth/refresh`                                            | `POST`            | `CsrfGuard` + cookie, `auth` | Rotates refresh token family; reuse revokes entire family (`401 REFRESH_TOKEN_REUSED`).                              |
| `/api/v1/auth/logout`                                             | `POST`            | `CsrfGuard` + cookie, `auth` | Revokes refresh token, clears cookie, returns `{ loggedOut: true }`.                                                 |
| `/api/v1/auth/me`                                                 | `GET`             | `JwtAuthGuard`, `auth`       | Sanitized current user profile.                                                                                      |
| `/api/v1/auth/password-reset/request` (`alias: /forgot-password`) | `POST`            | Public, `auth`               | Anti-enumeration generic `200` message.                                                                              |
| `/api/v1/auth/password-reset/confirm` (`alias: /reset-password`)  | `POST`            | Public, `auth`               | Resets password and revokes active refresh tokens.                                                                   |
| `/api/v1/addresses`                                               | `GET`, `POST`     | `JwtAuthGuard`               | Scoped to `userId`; `POST` validates serviceable PIN (`422` if unserviceable).                                       |
| `/api/v1/addresses/:id`                                           | `PATCH`, `DELETE` | `JwtAuthGuard`               | Owner-only (`404` on cross-user IDOR).                                                                               |
| `/api/v1/wishlist`                                                | `GET`, `POST`     | `JwtAuthGuard`               | `POST` returns `201` full `WishlistItemView` (idempotent).                                                           |
| `/api/v1/wishlist/:productId`                                     | `DELETE`          | `JwtAuthGuard`               | Returns `{ deleted: true, productId }`.                                                                              |
| `/api/v1/products/:id/reviews`                                    | `POST`            | `JwtAuthGuard`               | Verified `DELIVERED` purchase required (`403 VERIFIED_PURCHASE_REQUIRED`), unique per `(userId, productId)` (`409`). |

### Cart, Checkout, Orders, Returns & Webhooks

| Endpoint                        | Method            | Auth / Headers                     | Notes                                                                                                                                                                                                                            |
| ------------------------------- | ----------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/v1/cart`                  | `GET`             | `JwtAuthGuard`                     | Server-computed `CartView` grouped by seller (`string` paise).                                                                                                                                                                   |
| `/api/v1/cart/items`            | `POST`            | `JwtAuthGuard`                     | `AddCartItemSchema` (`.strip()`), stock check (`409 INSUFFICIENT_STOCK`).                                                                                                                                                        |
| `/api/v1/cart/items/:itemId`    | `PATCH`, `DELETE` | `JwtAuthGuard`                     | Owner-only (`404` on cross-user IDOR).                                                                                                                                                                                           |
| `/api/v1/orders/checkout`       | `POST`            | `JwtAuthGuard` + `Idempotency-Key` | Returns `201` (or `200` replay) `{ ...OrderView, razorpay: { razorpayOrderId, amountPaise, currency, keyId } }`. Locks variants with `SELECT ... FOR UPDATE` and creates the Razorpay order strictly outside the DB transaction. |
| `/api/v1/orders`                | `GET`             | `JwtAuthGuard`                     | Paginated `{ data: CustomerOrderSummaryView[], meta }` (`number` paise, `shippingPaise`, `taxPaise: 0`).                                                                                                                         |
| `/api/v1/orders/:id`            | `GET`             | `JwtAuthGuard`                     | `CustomerOrderDetailView` (`403` on cross-user IDOR).                                                                                                                                                                            |
| `/api/v1/orders/:id/cancel`     | `POST`            | `JwtAuthGuard`                     | Locks order/sub-orders/variants (`FOR UPDATE`). Prepaid `CAPTURED`/`PARTIALLY_REFUNDED` orders route through `PaymentsService.refundSubOrder` (gateway refund + balanced ledger reversal).                                       |
| `/api/v1/sub-orders/:id/return` | `POST`            | `JwtAuthGuard`                     | Consumables: 48h window + photo proof; accessories: 7-day window.                                                                                                                                                                |
| `/api/v1/webhooks/razorpay`     | `POST`            | HMAC-SHA256 (`@RateLimit("none")`) | Server-to-server webhook (`payment.captured`, `payment.failed`, `refund.processed`), deduplicated via `webhook_events.external_event_id`.                                                                                        |

### Seller Portal (`/api/v1/seller/*`)

- **Onboarding (JWT-only):** `POST /api/v1/seller/onboarding` (AES-256-GCM PAN encryption with AAD `${userId}:pan`; `kycDocKeys` hardened against traversal and non-`kyc/` prefixes), `GET /api/v1/seller/onboarding/status`.
- **Seller operations (`JwtAuthGuard` + `RolesGuard("SELLER", "ADMIN")` + approved active seller ownership check in services):**
  - Profile: `GET/PATCH /api/v1/seller/profile`
  - Service areas: `GET/POST /api/v1/seller/service-areas`, `DELETE /api/v1/seller/service-areas/:id`
  - Products/variants/inventory: `GET/POST /api/v1/seller/products`, `PATCH/DELETE /api/v1/seller/products/:id`, `POST /api/v1/seller/products/:id/variants`, `PATCH /api/v1/seller/variants/:id`, `PATCH /api/v1/seller/variants/:id/inventory`
  - Fulfillment: `GET /api/v1/seller/sub-orders`, `GET /api/v1/seller/sub-orders/:id`, `PATCH /api/v1/seller/sub-orders/:id/status` (locked stock restore + refund delegation on prepaid `CANCELLED`)
  - Earnings & CSV export: `GET /api/v1/seller/earnings` (aligned with `SettlementsService` using `subtotal + deliveryFee` gross and `(subtotal - commission) + deliveryFee` net), `GET /api/v1/seller/payouts/export` (RFC 4180 CSV with formula-injection neutralization).

### Admin (`/api/v1/admin/*`, `JwtAuthGuard` + `RolesGuard("ADMIN")`)

- **Live (all 16 admin routes DB-backed):** `GET /overview`, `GET /analytics`, `GET /orders`, `GET /audit-logs`, `GET /fraud-alerts`, `POST /cities` (audited), `POST /pincodes` (audited), `GET /sellers`, `PATCH /sellers/:id/kyc`, `PATCH /users/:id/status`, `PATCH /products/:id/moderate`, `POST /categories`, `PATCH /categories/:id`, `POST /brands`, `POST /sub-orders/:id/refund` (lock-safe Razorpay refund + settlement check + balanced ledger reversal, `string` paise), `PATCH /returns/:id` (`REFUNDED` routes through `AdminRefundsService.refundSubOrder`; `@ZodBody` enforced).

### Media & Notifications

- `POST /api/v1/media/presign` (`JwtAuthGuard`, `RolesGuard`, purpose-based RBAC: `PRODUCT_IMAGE`/`KYC_DOCUMENT` for `SELLER`/`ADMIN`, `RETURN_PROOF` for `CUSTOMER`/`ADMIN`, UUID userId-scoped keys, `300s` PUT).
- `POST /api/v1/media/kyc/presign-view` (`ADMIN` only, `KycDocKeySchema`, `60s` private GET, mandatory `ADMIN_VIEW_KYC_DOCUMENT` audit log).
- `GET /api/v1/search` (live PostgreSQL FTS + GIN trigram `%` search matching `GET /api/v1/products`).
- `GET /api/v1/notifications` (`JwtAuthGuard`, clean empty paginated envelope — no notifications table in schema yet).

### Remaining Public Stubs

- `GET /api/v1/sellers` (public stub)
- `GET /api/v1/reviews` (public stub — use `GET /api/v1/products/:id/reviews`)

---

## 3. Shared Types & MSW Mock Alignment Status (`apps/web`)

1. **[x] Auth DTO consolidation (`@petshelf/shared-types`):** `RegisterRequestSchema`/`LoginRequestSchema` are deprecated aliases of `RegisterSchema`/`LoginSchema`.
2. **[x] Aligned `NEXT_PUBLIC_API_URL` default:** Updated `.env.example`, `apps/web/src/lib/api-client.ts`, `handlers.ts`, and tests from `3001` → `4000`, and added `idempotencyKey` / `createIdempotencyKey()`.
3. **[x] Aligned MSW `POST /api/v1/orders/checkout`:** Includes `razorpay: { razorpayOrderId, amountPaise, currency, keyId }` and string paise.
4. **[x] Aligned MSW `GET /api/v1/orders`:** Returns `{ success: true, data: [...], meta: { page, limit, total, totalPages } }` with string paise.
5. **[x] Aligned MSW `POST /api/v1/wishlist`:** Returns full `WishlistItemView`.
6. **[x] Aligned MSW `GET /api/v1/products/:id/reviews`:** Returns `{ success: true, data: { items: [], pagination: { page, limit, total, totalPages } } }`.
7. **[x] Aligned MSW `mockCartSummary` / `mockOrderSummary`:** Serialized paise totals as `string`.
