#!/usr/bin/env bash
set -euo pipefail

# Non-destructive PostgreSQL Backup-to-Scratch/Staging Restore Drill.
# Takes a compressed logical backup (`pg_dump --format=custom --no-owner`),
# records its SHA-256 checksum, restores it into TARGET_DATABASE_URL, verifies
# table row counts and the double-entry ledger invariant (SUM(DEBIT) == SUM(CREDIT)),
# and prints Backup Duration, Restore Duration (RTO), and a PASS/FAIL summary table.
#
# Usage:
#   SOURCE_DATABASE_URL="postgresql://user:pass@localhost:5433/petshelf" \
#   TARGET_DATABASE_URL="postgresql://user:pass@localhost:5433/petshelf_restore_drill" \
#   bash docker/RESTORE_DRILL.sh

SOURCE_DATABASE_URL="${SOURCE_DATABASE_URL:-}"
TARGET_DATABASE_URL="${TARGET_DATABASE_URL:-}"
KEEP_DUMP="${KEEP_DUMP:-false}"
ALLOW_PROD_TARGET="${ALLOW_PROD_TARGET:-false}"

if [[ -z "$SOURCE_DATABASE_URL" || -z "$TARGET_DATABASE_URL" ]]; then
  echo "ERROR: Both SOURCE_DATABASE_URL and TARGET_DATABASE_URL must be set." >&2
  exit 2
fi

if [[ "$SOURCE_DATABASE_URL" == "$TARGET_DATABASE_URL" ]]; then
  echo "REFUSING: TARGET_DATABASE_URL must not equal SOURCE_DATABASE_URL." >&2
  exit 2
fi

TARGET_LOWER="$(echo "$TARGET_DATABASE_URL" | tr '[:upper:]' '[:lower:]')"
if [[ "$ALLOW_PROD_TARGET" != "true" ]] && echo "$TARGET_LOWER" | grep -qE '(^|[/_.-])prod(uction)?([/_.-]|$|\?)'; then
  echo "REFUSING: TARGET_DATABASE_URL looks like a production database. Set an isolated scratch/staging DB." >&2
  exit 2
fi

for bin in pg_dump pg_restore psql sha256sum; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "ERROR: Required tool '$bin' not found in PATH." >&2
    exit 2
  fi
done

DUMP_FILE="$(mktemp -t petshelf-restore-drill-XXXXXX.dump)"
cleanup() {
  if [[ "$KEEP_DUMP" != "true" ]]; then
    rm -f "$DUMP_FILE"
  else
    echo "Backup file retained at: $DUMP_FILE"
  fi
}
trap cleanup EXIT

echo "=== PetShelf Database Restore Drill ==="
echo "Started at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"

# 1. Backup
BACKUP_START="$(date +%s)"
pg_dump --format=custom --no-owner --no-acl --file="$DUMP_FILE" "$SOURCE_DATABASE_URL"
BACKUP_END="$(date +%s)"
BACKUP_DURATION="$((BACKUP_END - BACKUP_START))"

DUMP_SIZE="$(du -h "$DUMP_FILE" | awk '{print $1}')"
CHECKSUM="$(sha256sum "$DUMP_FILE" | awk '{print $1}')"
echo "Backup complete: size=$DUMP_SIZE duration=${BACKUP_DURATION}s sha256=$CHECKSUM"

# 2. Restore into isolated target DB (strip PG17+ transaction_timeout GUC for PG16 compat)
RESTORE_START="$(date +%s)"
pg_restore --clean --if-exists --no-owner --no-acl -f - "$DUMP_FILE" \
  | sed '/^SET transaction_timeout = /d' \
  | psql -v ON_ERROR_STOP=1 --quiet "$TARGET_DATABASE_URL"
RESTORE_END="$(date +%s)"
RESTORE_DURATION="$((RESTORE_END - RESTORE_START))"
echo "Restore complete: duration=${RESTORE_DURATION}s"

# 3. Verify row counts across core tables
TABLES=(
  users
  sellers
  products
  product_variants
  orders
  sub_orders
  audit_logs
  ledger_entries
)

PASS=0
FAIL=0

echo ""
printf "%-20s %12s %12s %8s\n" "TABLE" "SOURCE_ROWS" "TARGET_ROWS" "STATUS"
printf "%-20s %12s %12s %8s\n" "--------------------" "------------" "------------" "--------"

for tbl in "${TABLES[@]}"; do
  src_count="$(psql "$SOURCE_DATABASE_URL" -Atc "SELECT COUNT(*) FROM \"${tbl}\";")"
  tgt_count="$(psql "$TARGET_DATABASE_URL" -Atc "SELECT COUNT(*) FROM \"${tbl}\";")"
  if [[ "$src_count" == "$tgt_count" ]]; then
    status="PASS"
    PASS=$((PASS + 1))
  else
    status="FAIL"
    FAIL=$((FAIL + 1))
  fi
  printf "%-20s %12s %12s %8s\n" "$tbl" "$src_count" "$tgt_count" "$status"
done

# 4. Double-entry ledger invariant check (SUM(DEBIT) == SUM(CREDIT))
LEDGER_SQL="SELECT COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount_paise ELSE 0 END), 0)::text || '|' || COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount_paise ELSE 0 END), 0)::text FROM ledger_entries;"
LEDGER_OUT="$(psql "$TARGET_DATABASE_URL" -Atc "$LEDGER_SQL")"
DEBIT_SUM="${LEDGER_OUT%%|*}"
CREDIT_SUM="${LEDGER_OUT##*|}"

echo ""
echo "=== Ledger Double-Entry Invariant (Target DB) ==="
echo "SUM(DEBIT)  = ${DEBIT_SUM} paise"
echo "SUM(CREDIT) = ${CREDIT_SUM} paise"
if [[ "$DEBIT_SUM" == "$CREDIT_SUM" ]]; then
  echo "LEDGER CHECK: PASS (balanced)"
  PASS=$((PASS + 1))
else
  echo "LEDGER CHECK: FAIL (unbalanced!)"
  FAIL=$((FAIL + 1))
fi

echo ""
echo "=== Drill Timing Summary ==="
echo "Backup Size:      $DUMP_SIZE"
echo "SHA-256 Checksum: $CHECKSUM"
echo "Backup Duration:  ${BACKUP_DURATION}s"
echo "Restore Duration: ${RESTORE_DURATION}s (RTO target: <= 1800s / 30 min)"
echo "Checks:           PASS=$PASS FAIL=$FAIL"

if [[ "$FAIL" -gt 0 ]]; then
  exit 1
fi
