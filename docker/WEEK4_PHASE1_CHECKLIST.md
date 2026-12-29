# Week 4 — Phase 1 Integration Sign-Off Checklist

## Phase 1 Scope Matrix

| Area                                | Route / Module                                                  | Verification                                                              | Status |
| ----------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------- | ------ |
| **Auth Session & RBAC Guards**      | `auth-session.ts`, `role-guard.ts`, `SellerShell`, `AdminShell` | `GET /auth/me` with `credentials: "include"`, `401`/`403` views, Sign Out | [ ]    |
| **Seller Overview & Readiness**     | `/seller`                                                       | KYC banner + 4-step Store Readiness Checklist                             | [ ]    |
| **Seller Onboarding + Private KYC** | `/seller/onboarding`, `POST /media/presign`                     | 10 MB PDF/JPG/PNG direct PUT to private R2, `objectKey` only              | [ ]    |
| **BullMQ `sharp` WebP Pipeline**    | `image-optimization.worker.ts`                                  | JPEG/PNG -> stripped WebP in public R2, Sentry DLQ capture                | [ ]    |
| **Admin KYC 60s Preview**           | `/admin/sellers/kyc`, `POST /media/kyc/presign-view`            | 60s countdown + mask at `0s`, `401`/`403` RBAC, Approve/Reject modal      | [ ]    |
| **Seller Settings & Jaipur PINs**   | `/seller/settings`                                              | Store profile, public logo upload (5 MB), bulk `302xxx` PINs              | [ ]    |
| **Admin Directories**               | `/admin/users`, `/admin/sellers`                                | Search, filters, pagination, `formatPaise`, Suspend/Reactivate modals     | [ ]    |
| **Smoke & CI**                      | `docker/VERIFY_WEEK4_PHASE1.sh`                                 | All 7 portal routes `200`, `/health` `200`, `401`/`403` RBAC verified     | [ ]    |

## Smoke Script Usage

```bash
WEB_BASE_URL="https://staging.petshelf.in" \
API_BASE_URL="https://api-staging.petshelf.in/api/v1" \
SELLER_AUTH_HEADER="Authorization: Bearer <SELLER_TOKEN>" \
ADMIN_AUTH_HEADER="Authorization: Bearer <ADMIN_TOKEN>" \
./docker/VERIFY_WEEK4_PHASE1.sh
```
