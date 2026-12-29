# Week 5 — Integration Milestone Checklist

## 1. FE/BE Contract Alignment

- **Seller Products:** `products-api.ts` targets `GET/POST /api/v1/seller/products`, `PATCH /api/v1/seller/products/:id`, `POST /api/v1/seller/products/:id/variants`, and `PATCH /api/v1/seller/variants/:id` with integer paise fields, `breedSize`, `gstPercent`, `isConsumable`, and `credentials: "include"`.
- **Seller Inventory:** `inventory-api.ts` targets `PATCH /api/v1/seller/variants/:id/inventory` with optimistic updates and automatic rollback on failure.
- **Media Pipeline:** `product-image-upload.ts` calls `POST /api/v1/media/presign` (`purpose: "PRODUCT_IMAGE"`) → direct `PUT` → `POST /api/v1/media/optimize` (BullMQ `sharp` WebP queue).
- **Admin Moderation:** `moderation-api.ts` targets `PATCH /api/v1/admin/products/:id/moderate` (`APPROVED` / `REJECTED` with required `reason`).

## 2. Smoke Script (`VERIFY_WEEK5_CATALOG.sh`)

```bash
WEB_BASE_URL="https://staging.petshelf.in" \
API_BASE_URL="https://api-staging.petshelf.in/api/v1" \
CUSTOMER_AUTH_HEADER="Authorization: Bearer <CUSTOMER_TOKEN>" \
SELLER_AUTH_HEADER="Authorization: Bearer <SELLER_TOKEN>" \
ADMIN_AUTH_HEADER="Authorization: Bearer <ADMIN_TOKEN>" \
./docker/VERIFY_WEEK5_CATALOG.sh
```

## 3. Friday Integration Sync Sign-Off

- [ ] **Seller Product CRUD:** `/seller/products`, `/seller/products/new`, and `/seller/products/[id]` create, edit, and display delist reasons cleanly.
- [ ] **Multi-Variant Validation:** `sellingPrice <= MRP` (integer paise), unique SKUs, and Indian GST slabs (`0/5/12/18/28%`) enforced.
- [ ] **Direct-to-R2 + WebP Optimization:** Upload → `POST /api/v1/media/optimize` → WebP ready + HTML5 drag-and-drop `sortOrder` persistence.
- [ ] **Seller Low-Stock Inventory (`/seller/inventory`):** Low-stock alert banner + inline editor with optimistic update and rollback on API failure.
- [ ] **Admin Product Moderation (`/admin/moderation`):** Consumable compliance check + Approve/Delist/Relist via `PATCH /api/v1/admin/products/:id/moderate`.
- [ ] **Monorepo Checks:** `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, and `pnpm build` are 100% green on `aditya`.
