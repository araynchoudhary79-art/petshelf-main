# PetShelf Mumbai (`ap-south-1`) Backups, 30-Day PITR & Uptime Monitoring

## 1. Automated PostgreSQL 16 Backups & 30-Day PITR

| Setting                     | Production Target                                                                     | Staging Target                               |
| :-------------------------- | :------------------------------------------------------------------------------------ | :------------------------------------------- |
| **Region**                  | Mumbai (`ap-south-1`)                                                                 | Mumbai (`ap-south-1`)                        |
| **Engine**                  | Managed PostgreSQL 16                                                                 | Managed PostgreSQL 16                        |
| **Daily Snapshot**          | Automated daily at `02:30 IST` (`21:00 UTC`)                                          | Automated daily at `03:00 IST` (`21:30 UTC`) |
| **WAL Archiving / PITR**    | Continuous WAL archiving (**30-day retention**)                                       | **7-day retention**                          |
| **Encryption at Rest**      | AWS KMS / provider-managed AES-256 CMK                                                | AES-256 managed key                          |
| **Encryption in Transit**   | TLS 1.3 (`sslmode=require`)                                                           | TLS 1.3 (`sslmode=require`)                  |
| **Off-host Logical Export** | Weekly `pg_dump --format=custom` to encrypted R2/S3 archive bucket (90-day lifecycle) | On-demand via `docker/RESTORE_DRILL.sh`      |
| **RPO Target**              | **`<= 5 minutes`** (WAL archiving)                                                    | `<= 1 hour`                                  |
| **RTO Target**              | **`<= 30 minutes`** (full restore + integrity check)                                  | `<= 30 minutes`                              |

### Retention Lifecycle

1. **0–30 days:** Hot PITR window via continuous WAL archiving (restore to any 1-second timestamp).
2. **30–90 days:** Weekly compressed `pg_dump` archives moved to Infrequent Access / encrypted archive tier with SHA-256 checksum sidecar files.
3. **> 90 days:** Automatic lifecycle expiration (except compliance-locked annual financial snapshots if required by GST/tax retention policy).

### Mandatory Verification Cadence

- **Monthly:** Run `docker/RESTORE_DRILL.sh` from a Staging/Production snapshot into an isolated scratch DB and record RTO/RPO + ledger invariant (`SUM(DEBIT) == SUM(CREDIT)`) in `docker/RESTORE_DRILL_RUNBOOK.md`.
- **Pre-Launch / Exit Gate:** Mandatory full restore drill before Phase 4 sign-off and Public Launch.

---

## 2. Uptime Monitoring (UptimeRobot / BetterStack)

Configure external HTTPS monitors from at least **2 regions including India (`ap-south-1` / Mumbai)** with **60-second check intervals**, **2-failure confirmation** before paging, and **30s request timeout**.

| Monitor Name                   | Method & URL                                                                     | Interval | Expected Status | Keyword / Assertion | Escalation                                      |
| :----------------------------- | :------------------------------------------------------------------------------- | :------- | :-------------- | :------------------ | :---------------------------------------------- |
| **Staging Web Home**           | `GET https://staging.petshelf.in`                                                | `60s`    | `200`           | `PetShelf`          | Slack `#petshelf-alerts`                        |
| **Staging API Health**         | `GET https://api.staging.petshelf.in/api/v1/health`                              | `60s`    | `200`           | `"status":"ok"`     | Slack `#petshelf-alerts` + PagerDuty (after 3m) |
| **Staging Jaipur Catalog**     | `GET https://api.staging.petshelf.in/api/v1/products?pincode=302001`             | `60s`    | `200`           | `"success":true`    | Slack `#petshelf-alerts`                        |
| **Staging PIN Serviceability** | `GET https://api.staging.petshelf.in/api/v1/serviceability/check?pincode=302001` | `60s`    | `200`           | `"success":true`    | Slack `#petshelf-alerts`                        |

### Escalation Policy

- **SEV-1 (API `/health` down > 3 min):** Immediate PagerDuty / phone escalation + Slack `#petshelf-incidents` with rollback runbook link.
- **SEV-2 (Catalog or Serviceability degraded > 5 min or p95 > 1.5s):** Slack `#petshelf-alerts` + on-call check of Postgres connection pool & Redis memory.
- **SEV-3 (Single transient timeout recovered within 2 checks):** Logged only, no wake-up page.

### Local / CI Probe

Run the executable probe script against Staging or local stack:

```bash
WEB_BASE_URL=https://staging.petshelf.in \
API_BASE_URL=https://api.staging.petshelf.in/api/v1 \
bash docker/VERIFY_UPTIME_ENDPOINTS.sh
```
