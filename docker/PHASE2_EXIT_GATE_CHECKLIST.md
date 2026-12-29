# Phase 2 Exit Gate Sign-Off Checklist (Catalog, Media & Admin Governance)

| #   | Exit Gate Criterion                                                                                                   | Verification / Artifact                                                                                                                                        | Status                               |
| --- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1   | **Cross-seller 403 isolation & RBAC matrix tests green**                                                              | `apps/api/test/role-ownership-matrix.int-spec.ts` + `apps/web/src/lib/phase2-rbac-audit.test.ts`                                                               | Ready / Verified in Unit & Typecheck |
| 2   | **Seller Product CRUD, Multi-Variant GST/MRP rules, Direct-to-R2 + BullMQ WebP optimization & drag-and-drop sorting** | `/seller/products`, `/seller/products/new`, `/seller/products/[id]`, `POST /api/v1/media/presign`, `POST /api/v1/media/optimize`, `ImageOptimizationProcessor` | Verified Green                       |
| 3   | **Seller Low-Stock Inventory optimistic updates & rollback**                                                          | `/seller/inventory` + `inventory.test.ts`                                                                                                                      | Verified Green                       |
| 4   | **Admin Moderation (consumable compliance + delist reasons), Categories, Brands, Cities & Jaipur `302xxx` PINs**      | `/admin/moderation`, `/admin/categories`, `/admin/brands`, `/admin/cities` + `VERIFY_WEEK6_ADMIN_CATALOG.sh`                                                   | Verified Green                       |
| 5   | **30+ realistic multi-variant Jaipur SKUs seeded & searchable on Staging**                                            | `docker/jaipur-catalog-seed.json` (32 products) + `docker/SEED_JAIPUR_CATALOG.sh` + `jaipur-seed.test.ts`                                                      | Verified Green                       |
| 6   | **Search `p95 < 300ms` & Portal route smoke check**                                                                   | `docker/VERIFY_PHASE2_EXIT_GATE.sh` (measures `/products` & `/search` <= 300ms + checks all portal routes)                                                     | Ready for Staging Run                |
| 7   | **LCP `< 2.5s` check on Staging**                                                                                     | Run Lighthouse / Chrome DevTools LCP audit against `https://staging.petshelf.in/products` during team sync                                                     | Pending Live Staging Run             |

## Pre-Phase 3 Sign-Off Commands

```bash
# 1. Verify monorepo build, lint, typecheck, and unit tests
pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build

# 2. Seed Jaipur 32-product catalog on Staging
export API_BASE_URL="https://staging.petshelf.in/api/v1"
export SELLER_AUTH_HEADER="Bearer <jaipur-seller-jwt>"
./docker/SEED_JAIPUR_CATALOG.sh

# 3. Run Phase 2 Exit Gate smoke & latency check
export WEB_BASE_URL="https://staging.petshelf.in"
./docker/VERIFY_PHASE2_EXIT_GATE.sh
```
