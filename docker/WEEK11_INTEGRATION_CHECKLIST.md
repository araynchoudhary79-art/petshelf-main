# Week 11 Integration Milestone & Demo Checklist

Covers **Admin Live Analytics (`/admin`)**, **Immutable Audit Logs (`/admin/audit-logs`)**, **Fraud & Risk Alerts (`/admin/fraud`)**, and **k6 Load Testing (`tests/load/`)**.

## 1. Staging Smoke Verification

```bash
chmod +x docker/VERIFY_WEEK11_ADMIN_OPS.sh
WEB_BASE_URL=http://localhost:3000 \
API_BASE_URL=http://localhost:4000/api/v1 \
ADMIN_AUTH_HEADER="Authorization: Bearer <admin-jwt>" \
SELLER_AUTH_HEADER="Authorization: Bearer <seller-jwt>" \
bash docker/VERIFY_WEEK11_ADMIN_OPS.sh
```

## 2. Live Staging Demo Walkthrough

- [ ] **`/admin` (Live Overview & Analytics):**
  - Verify all 6 KPI cards render live integer-paise formatted values (zero float drift).
  - Confirm **Jaipur** displays the `Launch City #1` badge in City-Wise Sales Breakdown.
  - Verify Order Status Breakdown and Top Categories tables populate (or render clean empty states).
  - Verify clicking **Refresh** disables while in flight and reloads live data.
- [ ] **`/admin/audit-logs` (Immutable Audit Trail):**
  - Verify `Immutable Audit Trail` badge is visible.
  - Filter by `actorRole`, `action`, `entityType`, and `from`/`to` date range (confirming `from <= to` validation and `page = 1` reset).
  - Expand **Inspect JSON** on an entry to confirm pretty-printed redacted metadata.
- [ ] **`/admin/fraud` (Fraud & Risk Alerts):**
  - Verify severity tabs (`ALL`, `HIGH`, `MEDIUM`, `LOW`) filter accurately with live counts.
  - Verify clickable entity links route to `/admin/orders/[id]`, `/admin/sellers`, or `/admin/users`.
  - Open **Inspect Evidence** panel and verify graceful fallback notice when `/admin/fraud-alerts/detailed` is unmounted.

## 3. k6 Load Test & Bottleneck Report

### Catalog-Only Run (200 concurrent Jaipur browsers)

```bash
mkdir -p tests/load/results
k6 run \
  -e API_BASE_URL=http://localhost:4000/api/v1 \
  tests/load/catalog-and-checkout.js
node tests/load/parse-k6-summary.mjs tests/load/results/k6-summary.json
```

### Full Run (200 browsers + 20 hot-SKU checkout contention)

```bash
mkdir -p tests/load/results
k6 run \
  -e API_BASE_URL=https://staging.petshelf.in/api/v1 \
  -e CHECKOUT_AUTH_TOKEN="<disposable-customer-jwt>" \
  -e HOT_VARIANT_ID="<low-stock-variant-uuid>" \
  -e ADDRESS_ID="<jaipur-address-uuid>" \
  tests/load/catalog-and-checkout.js
node tests/load/parse-k6-summary.mjs tests/load/results/k6-summary.json > tests/load/results/k6-report.md
```

### SLA Thresholds

| Metric                                 | Budget                                                     |
| :------------------------------------- | :--------------------------------------------------------- |
| `http_req_duration{group:catalog_pdp}` | `p(95) < 300ms`                                            |
| `http_req_duration{group:checkout}`    | `p(95) < 600ms`                                            |
| `server_5xx_rate`                      | `< 1%` (`409 Conflict` stock depletion tracked separately) |

## 4. Optional Backend Handoff Notes (Unmounted Endpoints)

- `GET /api/v1/admin/analytics/breakdown` — FE degrades gracefully on `404`.
- `GET /api/v1/admin/fraud-alerts/detailed` — FE degrades gracefully on `404` and displays core alert payload.
