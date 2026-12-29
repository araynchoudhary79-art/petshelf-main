#!/usr/bin/env bash
set -euo pipefail

# Week 11 Integration Smoke Verification Script (Admin Ops & Observability)
# Usage:
#   WEB_BASE_URL=http://localhost:3000 \
#   API_BASE_URL=http://localhost:4000/api/v1 \
#   bash docker/VERIFY_WEEK11_ADMIN_OPS.sh
# Optional RBAC auth headers:
#   ADMIN_AUTH_HEADER="Authorization: Bearer <admin-jwt>"
#   SELLER_AUTH_HEADER="Authorization: Bearer <seller-jwt>"

WEB_BASE_URL="${WEB_BASE_URL:-http://localhost:3000}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
WEB_BASE_URL="${WEB_BASE_URL%/}"
API_BASE_URL="${API_BASE_URL%/}"
ADMIN_AUTH_HEADER="${ADMIN_AUTH_HEADER:-}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"

PASS=0
FAIL=0

check_status() {
  local label="$1"
  local url="$2"
  local expected="$3"
  shift 3
  local actual
  actual="$(curl -s -o /dev/null -w "%{http_code}" "$@" "$url" || echo "000")"
  if [[ "$actual" == "$expected" ]]; then
    echo "PASS [$actual] $label"
    PASS=$((PASS + 1))
  else
    echo "FAIL [$actual != $expected] $label ($url)"
    FAIL=$((FAIL + 1))
  fi
}

echo "=== Week 11 Admin Ops Smoke Check ==="
echo "WEB_BASE_URL=$WEB_BASE_URL"
echo "API_BASE_URL=$API_BASE_URL"

echo "--- Web Portal Routes (expect 200) ---"
check_status "GET /admin" "${WEB_BASE_URL}/admin" "200"
check_status "GET /admin/audit-logs" "${WEB_BASE_URL}/admin/audit-logs" "200"
check_status "GET /admin/fraud" "${WEB_BASE_URL}/admin/fraud" "200"

echo "--- API Unauthenticated RBAC Checks (expect 401) ---"
check_status "GET /admin/overview (no auth)" "${API_BASE_URL}/admin/overview" "401"
check_status "GET /admin/analytics (no auth)" "${API_BASE_URL}/admin/analytics" "401"
check_status "GET /admin/audit-logs (no auth)" "${API_BASE_URL}/admin/audit-logs" "401"
check_status "GET /admin/fraud-alerts (no auth)" "${API_BASE_URL}/admin/fraud-alerts" "401"

if [[ -n "$SELLER_AUTH_HEADER" ]]; then
  echo "--- API Non-Admin RBAC Checks (expect 403) ---"
  check_status "GET /admin/overview (SELLER)" "${API_BASE_URL}/admin/overview" "403" -H "$SELLER_AUTH_HEADER"
  check_status "GET /admin/analytics (SELLER)" "${API_BASE_URL}/admin/analytics" "403" -H "$SELLER_AUTH_HEADER"
  check_status "GET /admin/audit-logs (SELLER)" "${API_BASE_URL}/admin/audit-logs" "403" -H "$SELLER_AUTH_HEADER"
  check_status "GET /admin/fraud-alerts (SELLER)" "${API_BASE_URL}/admin/fraud-alerts" "403" -H "$SELLER_AUTH_HEADER"
fi

if [[ -n "$ADMIN_AUTH_HEADER" ]]; then
  echo "--- API Admin Authenticated Checks (expect 200) ---"
  check_status "GET /admin/overview (ADMIN)" "${API_BASE_URL}/admin/overview" "200" -H "$ADMIN_AUTH_HEADER"
  check_status "GET /admin/analytics (ADMIN)" "${API_BASE_URL}/admin/analytics" "200" -H "$ADMIN_AUTH_HEADER"
  check_status "GET /admin/audit-logs (ADMIN)" "${API_BASE_URL}/admin/audit-logs" "200" -H "$ADMIN_AUTH_HEADER"
  check_status "GET /admin/fraud-alerts (ADMIN)" "${API_BASE_URL}/admin/fraud-alerts" "200" -H "$ADMIN_AUTH_HEADER"
fi

echo "=== Summary: PASS=$PASS FAIL=$FAIL ==="
if [[ "$FAIL" -gt 0 ]]; then
  exit 1
fi
