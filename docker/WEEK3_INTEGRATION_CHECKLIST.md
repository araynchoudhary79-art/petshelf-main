# Week 3 Integration Milestone Checklist

## 1. FE/BE Media Contract Alignment

- `apps/web/src/app/(seller)/seller/onboarding/kyc-upload.ts` calls `POST /api/v1/media/presign` with `credentials: "include"`, `purpose: "KYC_DOCUMENT"`, `contentType`, and `sizeBytes`.
- `apps/api/src/modules/media/media-presign.dto.ts` validates `purpose`, `contentType`, and `sizeBytes` (5 MB product images, 10 MB KYC docs) and returns `{ uploadUrl, objectKey, bucket, expiresInSeconds, publicUrl }`.
- `media-presign.service.ts` generates `kyc/...` keys for `KYC_DOCUMENT`, matching the `kyc/` prefix enforced by `media-kyc-view.service.ts`.

## 2. Automated Verification (`VERIFY_WEEK3_MEDIA.sh`)

Run against local `docker-compose` (MinIO) or Staging (`staging.petshelf.in`):

```bash
API_BASE_URL="https://api-staging.petshelf.in/api/v1" \
PUBLIC_MEDIA_BASE_URL="https://media-staging.petshelf.in" \
SELLER_AUTH_HEADER="Authorization: Bearer <SELLER_TOKEN>" \
ADMIN_AUTH_HEADER="Authorization: Bearer <ADMIN_TOKEN>" \
./docker/VERIFY_WEEK3_MEDIA.sh
```

## 3. Friday Integration Sync Sign-Off

- [ ] **Private R2 KYC Upload:** Seller uploads PDF/JPG/PNG on `/seller/onboarding` directly to R2/MinIO via 5-min presigned PUT URL; only `objectKey` is stored in form state.
- [ ] **Private Bucket Isolation:** Direct unauthenticated GET to `petshelf-seller-kyc` returns `403`/`401` (never publicly readable).
- [ ] **Admin 60s Presign View & RBAC:** `POST /api/v1/media/kyc/presign-view` returns `401` when unauthenticated, `403` for `CUSTOMER`/`SELLER`, and `200` (`expiresInSeconds: 60`) + structured audit log for `ADMIN`.
- [ ] **BullMQ `sharp` WebP Worker:** Enqueued JPEG/PNG jobs convert to WebP, strip EXIF metadata, write to `optimized/.../*.webp` in `petshelf-product-media`, and capture exhausted failures in Sentry.
- [ ] **CI & Checks:** `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, and `pnpm build` are 100% green on `aditya`.
