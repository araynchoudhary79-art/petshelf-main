# PetShelf API (`@petshelf/api`)

NestJS modular monolith powering the PetShelf hyperlocal multi-vendor pet commerce marketplace (launching in Jaipur, Rajasthan).

## Prerequisites

- **Node.js 22 LTS** (`>= 22.0.0`)
- **pnpm 12.x** (`pnpm@12.30.1` pinned in root `package.json`)
- **PostgreSQL 16** and **Redis 7** (via Docker Compose or local/cloud instances)

## Local Setup

1. **Install workspace dependencies** (from repo root):

   ```bash
   pnpm install --frozen-lockfile
   ```

2. **Configure environment variables**:

   ```powershell
   Copy-Item .env.example .env
   ```

   Ensure `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `ENCRYPTION_KEY_HEX` are set in `.env`.

3. **Generate Prisma Client, apply migrations, and seed Jaipur demo data**:
   ```bash
   pnpm --filter @petshelf/api exec prisma generate
   pnpm --filter @petshelf/api exec prisma migrate deploy
   pnpm --filter @petshelf/api exec prisma db seed
   ```

## Running the API & Docs

- **Start dev server** (`http://localhost:4000`):
  ```bash
  pnpm --filter @petshelf/api dev
  ```
- **Interactive Swagger UI:** `http://localhost:4000/api/docs`
- **Regenerate OpenAPI 3.1 contract (`apps/api/openapi.json`):** (works offline without Postgres/Redis)
  ```bash
  pnpm --filter @petshelf/api openapi:generate
  ```

## Verification & Tests

```bash
pnpm --filter @petshelf/api lint
pnpm --filter @petshelf/api typecheck
pnpm --filter @petshelf/api test:unit
```

- **OpenAPI 3.1 Contract Parity Test:** `apps/api/test/openapi-parity.spec.ts`
- **Seed Idempotency E2E Test:** `apps/api/test/seed-idempotency.e2e-spec.ts` (auto-skips cleanly if PostgreSQL is unreachable locally; runs full verification in CI).

## Seeded Jaipur Demo Accounts

Password defaults to `PetShelf@Demo2026` in non-production environments and can be overridden via `SEED_DEMO_PASSWORD`.

| Role       | Email                        | Notes                                                                                |
| :--------- | :--------------------------- | :----------------------------------------------------------------------------------- |
| `ADMIN`    | `admin@petshelf.in`          | Full platform admin access                                                           |
| `SELLER`   | `jaipurpetworld@petshelf.in` | _Jaipur Pet World — Vaishali Nagar_ (`APPROVED`, 10% commission, all 26 Jaipur PINs) |
| `SELLER`   | `pinkcitypaws@petshelf.in`   | _Pink City Paws — Malviya Nagar_ (`APPROVED`, 12% commission, 5 South/Central PINs)  |
| `SELLER`   | `newseller@petshelf.in`      | _Royal Paws Mansarovar_ (`PENDING` KYC)                                              |
| `CUSTOMER` | `buyer@petshelf.in`          | 2 saved Jaipur addresses (`302021` default, `302017`)                                |

## Response & Error Contracts

- **Success envelope:** `{ "success": true, "data": <payload>, "meta"?: { "page", "limit", "total", "totalPages" } }`
- **Error envelope (RFC 7807):** `{ "success": false, "error": { "code", "message", "details"?: [{ "field", "issue" }], "requestId" } }`
- All JSON keys use `camelCase`, timestamps are ISO-8601 UTC, and all monetary amounts (`*Paise`) are integer `int64` paise.
