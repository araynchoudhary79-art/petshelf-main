# PetShelf Migration & Rollback Runbook

**Migration Gatekeeper:** Shahab (sole owner of `apps/api/prisma/` and `apps/api/prisma/migrations/`).  
**Database:** PostgreSQL 16 (Prisma Migrate).

---

## 1. Expand-and-Contract Rules

Every schema change MUST be backward-compatible with the currently running API container during rolling deploys:

1. **Expand (Deploy 1):** Add new tables, enums, nullable columns, defaulted columns, or `IF NOT EXISTS` indexes. Never break queries issued by the previous release.
2. **Migrate / Dual-Write:** Backfill data and update application code to write/read the new shape.
3. **Contract (Later Deploy, Only After Verification):** Remove obsolete columns/tables in a dedicated migration explicitly annotated with:
   ```sql
   -- expand-contract:contract-approved
   ```
   Without this marker, `apps/api/src/infra/migration-safety.spec.ts` fails `pnpm test:unit` on any `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, or `ALTER COLUMN ... TYPE`.
4. **Never edit applied migrations.** Fix forward with a new sequential migration (`NNNN_description`).
5. **Immutable tables (`audit_logs`, `ledger_entries`):** Never disable or drop immutability triggers (`55000`) during routine releases or rollbacks. Ledger corrections use compensating reversal entries only.

---

## 2. Forward-Compatibility & Rollback Matrix (`0001`–`0008`)

| Migration                       | Change Summary                                                                                           | Destructive DDL | Instant App Rollback Safe?          | Notes / Integrity Guards                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `0001_initial_migration`        | Core 23 tables, enums, FKs, indexes, `CHECK` constraints                                                 | None            | N/A (baseline)                      | Includes `chk_stock_non_negative` (`stock_quantity >= 0`) and `chk_price_lte_mrp` (`price_paise <= mrp_paise`).                                                                                                                                                                                                                                                                                                    |
| `0002_audit_logs_immutable`     | Trigger function + `BEFORE UPDATE/DELETE/TRUNCATE` triggers on `audit_logs`                              | None            | **Yes** (if prior app only inserts) | Raises SQLSTATE `55000`.                                                                                                                                                                                                                                                                                                                                                                                           |
| `0003_password_reset_tokens`    | Additive table `password_reset_tokens` + FK (`CASCADE` on `users`)                                       | None            | **Yes**                             | Previous app ignores new table.                                                                                                                                                                                                                                                                                                                                                                                    |
| `0004_wishlist_items`           | Additive table `wishlist_items` + unique `(user_id, product_id)`                                         | None            | **Yes**                             | Previous app ignores new table.                                                                                                                                                                                                                                                                                                                                                                                    |
| `0005_coupons`                  | Additive enum `coupon_discount_type` + table `coupons`                                                   | None            | **Yes**                             | Previous app ignores new table.                                                                                                                                                                                                                                                                                                                                                                                    |
| `0006_ledger_entries_immutable` | Trigger function + `BEFORE UPDATE/DELETE/TRUNCATE` triggers on `ledger_entries`                          | None            | **Yes**                             | Raises SQLSTATE `55000`; all outgoing FKs use `ON DELETE RESTRICT`.                                                                                                                                                                                                                                                                                                                                                |
| `0007_settlements`              | Additive enum `settlement_status` + `settlements` + `settlement_items` (`UNIQUE(sub_order_id)`)          | None            | **Yes**                             | Prevents double settlement at the PostgreSQL layer.                                                                                                                                                                                                                                                                                                                                                                |
| `0008_search_fts_pg_trgm`       | `CREATE EXTENSION IF NOT EXISTS pg_trgm` + GIN FTS & trigram indexes + idempotent composite filter index | None            | **Yes**                             | **Production note:** `CREATE INDEX` runs inside a Prisma transaction (no `CONCURRENTLY`). On large live `products` tables (>100k rows), pre-create both GIN indexes `CONCURRENTLY` outside Prisma before running `prisma migrate deploy` so `IF NOT EXISTS` is a non-blocking no-op. `prisma migrate diff` reports `[-] Removed index on columns (title)` solely because Prisma DSL cannot express `gin_trgm_ops`. |

---

## 3. Staging / Production `prisma migrate deploy` Procedure

### Pre-Flight Checklist

1. Confirm `pnpm --filter @petshelf/api test` (includes `migration-safety.spec.ts`) and `pnpm --filter @petshelf/api test:int` are green.
2. Verify zero unintended drift against a clean disposable PostgreSQL 16 database:
   ```bash
   npx prisma migrate deploy
   npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
   ```
   _(Only the expected `gin_trgm_ops` `products.title` diff from `0008` is permitted.)_
3. Confirm a fresh automated PostgreSQL backup / PITR snapshot is available before touching production.
4. For large existing tables requiring new indexes, pre-create them manually using `CREATE INDEX CONCURRENTLY IF NOT EXISTS ...` to avoid write locks.

### Execution

```bash
# Run once before rolling out the new API container
pnpm --filter @petshelf/api exec prisma migrate deploy
pnpm --filter @petshelf/api exec prisma migrate status
```

Confirm `GET /health` returns HTTP `200` (`checks.postgres.ok === true`, `checks.redis.ok === true`) after the new container boots.

---

## 4. Rollback Playbook

### Case A — Application Regression (Additive Migration `0002`–`0008`)

1. Roll back the API container image tag to the previous known-good release.
2. **Do not** run destructive SQL against the database; previous code safely ignores additive tables/indexes/triggers.
3. Verify `GET /health` returns `200` and smoke-check checkout/auth/search.

### Case B — Failed Migration (`_prisma_migrations` Left Dirty)

1. Inspect the failed migration row:
   ```sql
   SELECT migration_name, started_at, finished_at, rolled_back_at, logs
   FROM _prisma_migrations
   WHERE finished_at IS NULL;
   ```
2. Fix the cause (or drop partial uncommitted DDL if non-transactional), mark it resolved only after confirming DB state matches:
   ```bash
   npx prisma migrate resolve --rolled-back "<migration_name>"
   ```
3. Ship a corrected forward migration and re-run `prisma migrate deploy`.

### Case C — Destructive Failure / Data Corruption (PITR Fallback)

1. Immediately pause traffic / put API in maintenance mode and stop background BullMQ workers (`payment-reconciliation`, `weekly-settlement-calculation`).
2. Restore PostgreSQL to a new instance at the Point-In-Time Recovery timestamp immediately preceding the incident.
3. Verify `audit_logs` and `ledger_entries` immutability triggers (`pg_trigger`), `CHECK` constraints (`chk_stock_non_negative`, `chk_price_lte_mrp`), and double-entry invariant (`SUM(DEBIT) = SUM(CREDIT)`).
4. Repoint `DATABASE_URL`, restart API + workers, run `GET /health` + payment reconciliation to capture any missed webhooks during the outage window.

### Case D — Financial Error on `ledger_entries`

- Never `UPDATE`, `DELETE`, or `TRUNCATE` `ledger_entries`.
- Post a balanced compensating entry pair (`DEBIT`/`CREDIT` summing equally) via `LedgerService` with an audit-logged justification and `transaction_group_id`.
