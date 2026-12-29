#!/usr/bin/env bash
set -euo pipefail

# Week 6 Integration Smoke Script: Admin Governance Consoles & Seller Inventory
# Parameterized for local Docker or Staging (staging.petshelf.in).

WEB_BASE_URL="${WEB_BASE_URL:-http://localhost:3000}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
ADMIN_AUTH_HEADER="${ADMIN_AUTH_HEADER:-}"
ADMIN_COOKIE="${ADMIN_COOKIE:-}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"
SELLER_COOKIE="${SELLER_COOKIE:-}"

PASS_COUNT=0
FAIL_COUNT=0

pass() {
  echo "[PASS] $1"
  PASS_COUNT=$((PASS_COUNT + 1))
}

fail() {
  echo "[FAIL] $1" >&2
  FAIL_COUNT=$((FAIL_COUNT + 1))
}

assert_http_status() {
  local label="$1"
  local expected="$2"
  local method="$3"
  local url="$4"
  local auth_header="${5:-}"
  local cookie="${6:-}"
  local body="${7:-}"

  local curl_args=(-s -o /dev/null -w "%{http_code}" -X "$method")
  if [[ -n "$auth_header" ]]; then
    curl_args+=(-H "Authorization: $auth_header")
  fi
  if [[ -n "$cookie" ]]; then
    curl_args+=(-H "Cookie: $cookie")
  fi
  if [[ -n "$body" ]]; then
    curl_args+=(-H "Content-Type: application/json" -d "$body")
  fi

  local status
  status=$(curl "${curl_args[@]}" "$url" || echo "000")

  if [[ "$status" == "$expected" ]]; then
    pass "$label (HTTP $status)"
  else
    fail "$label (expected HTTP $expected, got HTTP $status)"
  fi
}

echo "=== Week 6 Smoke Verification ==="
echo "WEB_BASE_URL=$WEB_BASE_URL"
echo "API_BASE_URL=$API_BASE_URL"

# 1. Web Portal Routes (HTTP 200)
for route in \
  "/admin/moderation" \
  "/admin/categories" \
  "/admin/brands" \
  "/admin/cities" \
  "/seller/inventory"
do
  assert_http_status "Web route $route" "200" "GET" "${WEB_BASE_URL%/}${route}"
done

# 2. Public Catalog & Serviceability Endpoints (HTTP 200)
assert_http_status "GET /categories" "200" "GET" "${API_BASE_URL%/}/categories"
assert_http_status "GET /brands" "200" "GET" "${API_BASE_URL%/}/brands"
assert_http_status "GET /cities" "200" "GET" "${API_BASE_URL%/}/cities"
assert_http_status "GET /serviceability/check?pincode=302001" "200" "GET" "${API_BASE_URL%/}/serviceability/check?pincode=302001"

# 3. Unauthenticated RBAC Enforcement (HTTP 401)
assert_http_status "Unauth POST /admin/categories -> 401" "401" "POST" "${API_BASE_URL%/}/admin/categories" "" "" '{"name":"Test","species":"DOG"}'
assert_http_status "Unauth POST /admin/brands -> 401" "401" "POST" "${API_BASE_URL%/}/admin/brands" "" "" '{"name":"Test"}'
assert_http_status "Unauth POST /admin/cities -> 401" "401" "POST" "${API_BASE_URL%/}/admin/cities" "" "" '{"name":"Jaipur","state":"Rajasthan","slug":"jaipur","isActive":true}'
assert_http_status "Unauth POST /admin/pincodes -> 401" "401" "POST" "${API_BASE_URL%/}/admin/pincodes" "" "" '{"pincode":"302015","cityId":"10000000-0000-4000-8000-000000000001","zoneName":"Tonk Road","isActive":true,"codEnabled":true}'

# 4. SELLER Cross-Role RBAC Enforcement (HTTP 403) when SELLER creds are provided
if [[ -n "$SELLER_AUTH_HEADER" || -n "$SELLER_COOKIE" ]]; then
  assert_http_status "SELLER POST /admin/categories -> 403" "403" "POST" "${API_BASE_URL%/}/admin/categories" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"name":"Test","species":"DOG"}'
  assert_http_status "SELLER POST /admin/brands -> 403" "403" "POST" "${API_BASE_URL%/}/admin/brands" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"name":"Test"}'
  assert_http_status "SELLER POST /admin/cities -> 403" "403" "POST" "${API_BASE_URL%/}/admin/cities" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"name":"Jaipur","state":"Rajasthan","slug":"jaipur","isActive":true}'
  assert_http_status "SELLER POST /admin/pincodes -> 403" "403" "POST" "${API_BASE_URL%/}/admin/pincodes" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"pincode":"302015","cityId":"10000000-0000-4000-8000-000000000001","zoneName":"Tonk Road","isActive":true,"codEnabled":true}'
else
  echo "[SKIP] SELLER_AUTH_HEADER / SELLER_COOKIE not set; skipping 403 cross-role checks."
fi

# 5. Optional ADMIN Smoke Read Check
if [[ -n "$ADMIN_AUTH_HEADER" || -n "$ADMIN_COOKIE" ]]; then
  assert_http_status "ADMIN GET /admin/sellers -> 200" "200" "GET" "${API_BASE_URL%/}/admin/sellers" "$ADMIN_AUTH_HEADER" "$ADMIN_COOKIE"
else
  echo "[SKIP] ADMIN_AUTH_HEADER / ADMIN_COOKIE not set; skipping authenticated ADMIN read check."
fi

echo "=== Summary: ${PASS_COUNT} passed, ${FAIL_COUNT} failed ==="
if [[ "$FAIL_COUNT" -gt 0 ]]; then
  exit 1
fi
