# Week 6 Integration Milestone — Staging Demo & Sign-Off Checklist

## 1. End-to-End Staging Demo Flow

### Step 1: Admin Taxonomy Setup (`/admin/categories` & `/admin/brands`)

1. Sign in as `ADMIN` and open `/admin/categories`.
2. Create a consumable pet food category (e.g., **Dog Dry Food**, species `DOG`, `isConsumable = true`, `returnWindowDays = 0`).
3. Open `/admin/brands` and create a brand (e.g., **Himalaya Pet**, slug `himalaya-pet`).
4. Verify `GET /api/v1/categories` and `GET /api/v1/brands` reflect the new taxonomy entries.

### Step 2: Admin City & Jaipur PIN Coverage (`/admin/cities`)

1. Open `/admin/cities` and confirm **Jaipur** (`Launch City #1`) is selected.
2. Add a single Jaipur PIN (`302015` — `Tonk Road / Lalkothi`) or bulk-paste `302001, 302018, 302021` with deduplication preview.
3. Run the **Live Serviceability Tester** for `302021` and confirm `Serviceable • Jaipur, Rajasthan • COD: Enabled`.

### Step 3: Seller Product Creation & Low-Stock Inventory (`/seller/products/new` & `/seller/inventory`)

1. Sign in as an approved `SELLER` and open `/seller/products/new`.
2. Create a consumable dog food product under the new category & brand with variant stock set to `3` (low stock) and upload a product image via presigned R2 + WebP optimization.
3. Open `/seller/inventory`, verify the **Low-Stock Alert** banner highlights the `3`-unit SKU, and test an inline stock update (confirming optimistic update + rollback on failure).

### Step 4: Admin Moderation & Consumable Compliance (`/admin/moderation`)

1. Return to `/admin/moderation` as `ADMIN` and filter by `PENDING_REVIEW` or `Consumable Only`.
2. Inspect the seller's product drawer, verify **Consumable Compliance** notes (shelf-life/expiry/ingredients) and variant MRP vs. selling price.
3. Test **Delist** with a structured reason (e.g., `Missing consumable expiry/ingredients`), verify status transitions to `DELISTED`, then **Approve/Relist** to `ACTIVE`.

---

## 2. Contract & Navigation Audit Sign-Off

- [x] `admin-shell.tsx` exposes `/admin`, `/admin/sellers/kyc`, `/admin/sellers`, `/admin/users`, `/admin/moderation`, `/admin/categories`, `/admin/brands`, `/admin/cities` with exact-match guards on `/admin` and `/admin/sellers` (no prefix-overlap highlighting).
- [x] `moderation-api.ts` aligns with `PATCH /api/v1/admin/products/:id/moderate` (`APPROVED` / `REJECTED` + `reason`).
- [x] `taxonomy-api.ts` aligns with `GET/POST/PATCH` `/categories` & `/brands` (`credentials: "include"`, envelope unwrap).
- [x] `cities-api.ts` aligns with `GET /cities`, `POST /admin/cities`, `POST /admin/pincodes`, and `GET /serviceability/check`.
- [x] `inventory-api.ts` aligns with `GET /seller/products` and `PATCH /seller/variants/:id/inventory`.
- [x] `docker/VERIFY_WEEK6_ADMIN_CATALOG.sh` validated with `bash -n` and executable (`chmod +x`).
