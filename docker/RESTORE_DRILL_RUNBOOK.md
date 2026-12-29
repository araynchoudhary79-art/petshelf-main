# Database Backup-to-Staging Restore Drill Runbook

## 1. Prerequisites

- `pg_dump`, `pg_restore`, `psql`, and `sha256sum` installed locally or on the bastion host.
- Dedicated, isolated scratch/staging database created (never target production).
- Read-only credentials for `SOURCE_DATABASE_URL` when dumping from Staging/Production.

## 2. Step-by-Step Staging Restore Drill

```bash
# 1. Create an isolated scratch database on the Staging/local server
psql "$ADMIN_POSTGRES_URL" -c "DROP DATABASE IF EXISTS petshelf_restore_drill;"
psql "$ADMIN_POSTGRES_URL" -c "CREATE DATABASE petshelf_restore_drill;"

# 2. Execute the automated drill script
chmod +x docker/RESTORE_DRILL.sh
SOURCE_DATABASE_URL="postgresql://petshelf:petshelf@localhost:5433/petshelf" \
TARGET_DATABASE_URL="postgresql://petshelf:petshelf@localhost:5433/petshelf_restore_drill" \
bash docker/RESTORE_DRILL.sh

# 3. Clean up the scratch database after recording results
psql "$ADMIN_POSTGRES_URL" -c "DROP DATABASE IF EXISTS petshelf_restore_drill;"
```

### Safety Guards Built Into `RESTORE_DRILL.sh`

- Refuses to execute if `TARGET_DATABASE_URL == SOURCE_DATABASE_URL`.
- Refuses to execute if `TARGET_DATABASE_URL` contains `prod` / `production`.
- Computes and prints SHA-256 checksum of every dump before restoring.
- Validates row counts across `users`, `sellers`, `products`, `product_variants`, `orders`, `sub_orders`, `audit_logs`, and `ledger_entries`.
- Validates the double-entry financial invariant: `SUM(DEBIT) == SUM(CREDIT)` on `ledger_entries`.

## 3. Managed PostgreSQL PITR Recovery Commands (Mumbai `ap-south-1`)

When recovering from an accidental delete/corruption to a specific UTC timestamp (within the 30-day WAL retention window):

1. **AWS RDS example:**
   ```bash
   aws rds restore-db-instance-to-point-in-time \
     --region ap-south-1 \
     --source-db-instance-identifier petshelf-prod-pg16 \
     --target-db-instance-identifier petshelf-pitr-verify-$(date +%Y%m%d%H%M) \
     --restore-time "2026-12-27T10:00:00Z" \
     --db-instance-class db.t4g.medium \
     --no-publicly-accessible
   ```
2. **Verify integrity on the restored instance** using the row-count and ledger invariant queries from `docker/RESTORE_DRILL.sh`.
3. **Cutover or cherry-pick recovery** only after verifying `SUM(DEBIT) == SUM(CREDIT)` and recent `audit_logs` entries.

## 4. RTO / RPO Drill Sign-Off Log

| Date (IST) | Operator | Source Env        | Target DB                | Backup Size | SHA-256 (prefix) | Backup Time | Restore Time (RTO) | Ledger Balanced? | Result      |
| :--------- | :------- | :---------------- | :----------------------- | :---------- | :--------------- | :---------- | :----------------- | :--------------- | :---------- |
| 2026-12-27 | Aditya   | Local Docker PG16 | `petshelf_restore_drill` | 80K         | `7cf4605e`       | 0s          | 0s                 | YES (0 == 0)     | PASS (9/9)  |
| YYYY-MM-DD | _Name_   | Staging PG16      | `petshelf_restore_drill` | _MB_        | _8 chars_        | _s_         | _s (<= 1800s)_     | YES / NO         | PASS / FAIL |
