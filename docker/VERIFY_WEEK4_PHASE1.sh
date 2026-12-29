#!/usr/bin/env bash
set -euo pipefail

WEB_BASE_URL="${WEB_BASE_URL:-http://localhost:3000}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"
ADMIN_AUTH_HEADER="${ADMIN_AUTH_HEADER:-}"

pass() { echo "[PASS] $1"; }
fail() { echo "[FAIL] $1" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || fail "Missing required command: curl"

echo "=== 1. Web Portal Routes (${WEB_BASE_URL}) ==="
PORTAL_ROUTES=(
  "/seller"
  "/seller/onboarding"
  "/seller/settings"
  "/admin"
  "/admin/sellers/kyc"
  "/admin/sellers"
  "/admin/users"
)

for route in "${PORTAL_ROUTES[@]}"; do
  STATUS="$(curl -s -o /dev/null -w "%{http_code}" "${WEB_BASE_URL%/}${route}")"
  [ "$STATUS" = "200" ] || fail "Route ${route} returned HTTP ${STATUS} (expected 200)"
  pass "GET ${route} -> HTTP 200"
done

echo "=== 2. API Health & RBAC Enforcement (${API_BASE_URL}) ==="
HEALTH_URL="${API_BASE_URL%/}/health"
HEALTH_STATUS="$(curl -s -o /dev/null -w "%{http_code}" "$HEALTH_URL")"
if [ "$HEALTH_STATUS" != "200" ]; then
  # Fallback to root /health if API excludes global prefix on /health
  ROOT_HEALTH_URL="${API_BASE_URL%/api/v1}/health"
  HEALTH_STATUS="$(curl -s -o /dev/null -w "%{http_code}" "$ROOT_HEALTH_URL")"
  [ "$HEALTH_STATUS" = "200" ] || fail "API health check failed (HTTP ${HEALTH_STATUS})"
  pass "GET ${ROOT_HEALTH_URL} -> HTTP 200"
else
  pass "GET ${HEALTH_URL} -> HTTP 200"
fi

UNAUTH_KYC_STATUS="$(curl -s -o /dev/null -w "%{http_code}" -X POST "${API_BASE_URL%/}/media/kyc/presign-view" \
  -H "Content-Type: application/json" \
  -d '{"key":"kyc/smoke/test.pdf"}')"
[ "$UNAUTH_KYC_STATUS" = "401" ] || fail "Expected 401 unauthenticated on presign-view, got HTTP ${UNAUTH_KYC_STATUS}"
pass "Unauthenticated POST /media/kyc/presign-view -> HTTP 401"

if [ -n "$SELLER_AUTH_HEADER" ]; then
  SELLER_KYC_STATUS="$(curl -s -o /dev/null -w "%{http_code}" -X POST "${API_BASE_URL%/}/media/kyc/presign-view" \
    -H "Content-Type: application/json" \
    -H "$SELLER_AUTH_HEADER" \
    -d '{"key":"kyc/smoke/test.pdf"}')"
  [ "$SELLER_KYC_STATUS" = "403" ] || fail "Expected 403 for SELLER on presign-view, got HTTP ${SELLER_KYC_STATUS}"
  pass "SELLER POST /media/kyc/presign-view -> HTTP 403"
else
  echo "[SKIP] SELLER_AUTH_HEADER not set — skipping SELLER 403 check"
fi

if [ -n "$ADMIN_AUTH_HEADER" ]; then
  ADMIN_CUSTOMERS_STATUS="$(curl -s -o /dev/null -w "%{http_code}" "${API_BASE_URL%/}/admin/users?page=1&limit=1" \
    -H "$ADMIN_AUTH_HEADER")"
  if [ "$ADMIN_CUSTOMERS_STATUS" = "401" ] || [ "$ADMIN_CUSTOMERS_STATUS" = "403" ]; then
    fail "ADMIN GET /admin/users rejected (HTTP ${ADMIN_CUSTOMERS_STATUS})"
  fi
  pass "ADMIN GET /admin/users authorized (HTTP ${ADMIN_CUSTOMERS_STATUS})"
else
  echo "[SKIP] ADMIN_AUTH_HEADER not set — skipping ADMIN session check"
fi

echo "Phase 1 smoke verification passed."
