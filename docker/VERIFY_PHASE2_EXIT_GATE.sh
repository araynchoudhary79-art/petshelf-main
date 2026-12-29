#!/usr/bin/env bash
set -euo pipefail

# Phase 2 Exit Gate Verification Script
# Parameterized for local Docker or Staging (staging.petshelf.in).

WEB_BASE_URL="${WEB_BASE_URL:-http://localhost:3000}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"
SELLER_COOKIE="${SELLER_COOKIE:-}"
ADMIN_AUTH_HEADER="${ADMIN_AUTH_HEADER:-}"
ADMIN_COOKIE="${ADMIN_COOKIE:-}"
JAIPUR_PINCODE="${JAIPUR_PINCODE:-302001}"
MAX_SEARCH_MS="${MAX_SEARCH_MS:-300}"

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

measure_latency_ms() {
  local label="$1"
  local url="$2"
  local result
  result=$(curl -s -o /dev/null -w "%{http_code}:%{time_total}" "$url" || echo "000:9.999")
  local code="${result%%:*}"
  local secs="${result##*:}"
  local ms
  ms=$(awk "BEGIN { printf \"%d\", $secs * 1000 }")

  if [[ "$code" != "200" ]]; then
    fail "$label returned HTTP $code (${ms}ms)"
  elif [[ "$ms" -le "$MAX_SEARCH_MS" ]]; then
    pass "$label -> HTTP 200 in ${ms}ms (budget <= ${MAX_SEARCH_MS}ms)"
  else
    fail "$label -> HTTP 200 in ${ms}ms (exceeded budget <= ${MAX_SEARCH_MS}ms)"
  fi
}

echo "=== Phase 2 Exit Gate Verification ==="
echo "WEB_BASE_URL=$WEB_BASE_URL"
echo "API_BASE_URL=$API_BASE_URL"

# 1. All Phase 1 & 2 Seller & Admin Portal Routes (HTTP 200)
for route in \
  "/seller" \
  "/seller/onboarding" \
  "/seller/settings" \
  "/seller/products" \
  "/seller/products/new" \
  "/seller/products/sample-id" \
  "/seller/inventory" \
  "/admin" \
  "/admin/sellers/kyc" \
  "/admin/sellers" \
  "/admin/users" \
  "/admin/moderation" \
  "/admin/categories" \
  "/admin/brands" \
  "/admin/cities"
do
  assert_http_status "Web route $route" "200" "GET" "${WEB_BASE_URL%/}${route}"
done

# 2. API Health & Public Catalog Endpoints
assert_http_status "API /health" "200" "GET" "${API_BASE_URL%/}/health"
assert_http_status "GET /categories" "200" "GET" "${API_BASE_URL%/}/categories"
assert_http_status "GET /brands" "200" "GET" "${API_BASE_URL%/}/brands"
assert_http_status "GET /cities" "200" "GET" "${API_BASE_URL%/}/cities"
assert_http_status "GET /serviceability/check" "200" "GET" "${API_BASE_URL%/}/serviceability/check?pincode=${JAIPUR_PINCODE}"

# 3. Search & Catalog Latency Budget (< 300ms)
measure_latency_ms "GET /products?pincode=${JAIPUR_PINCODE}" "${API_BASE_URL%/}/products?pincode=${JAIPUR_PINCODE}"
measure_latency_ms "GET /search?pincode=${JAIPUR_PINCODE}&q=dog" "${API_BASE_URL%/}/search?pincode=${JAIPUR_PINCODE}&q=dog"

# 4. Media & Admin RBAC Checks (401 unauthenticated)
assert_http_status "Unauth POST /media/presign -> 401" "401" "POST" "${API_BASE_URL%/}/media/presign" "" "" '{"purpose":"PRODUCT_IMAGE","contentType":"image/jpeg","sizeBytes":1024}'
assert_http_status "Unauth POST /media/optimize -> 401" "401" "POST" "${API_BASE_URL%/}/media/optimize" "" "" '{"objectKey":"uploads/products/test.jpg","contentType":"image/jpeg"}'
assert_http_status "Unauth POST /admin/categories -> 401" "401" "POST" "${API_BASE_URL%/}/admin/categories" "" "" '{"name":"Test","species":"DOG"}'
assert_http_status "Unauth POST /admin/brands -> 401" "401" "POST" "${API_BASE_URL%/}/admin/brands" "" "" '{"name":"Test"}'
assert_http_status "Unauth POST /admin/cities -> 401" "401" "POST" "${API_BASE_URL%/}/admin/cities" "" "" '{"name":"Jaipur","state":"Rajasthan","slug":"jaipur","isActive":true}'

# 5. SELLER Cross-Role RBAC Enforcement (403) when SELLER creds are provided
if [[ -n "$SELLER_AUTH_HEADER" || -n "$SELLER_COOKIE" ]]; then
  assert_http_status "SELLER POST /admin/categories -> 403" "403" "POST" "${API_BASE_URL%/}/admin/categories" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"name":"Test","species":"DOG"}'
  assert_http_status "SELLER POST /admin/pincodes -> 403" "403" "POST" "${API_BASE_URL%/}/admin/pincodes" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"pincode":"302015","cityId":"10000000-0000-4000-8000-000000000001","zoneName":"Tonk Road","isActive":true,"codEnabled":true}'
else
  echo "[SKIP] SELLER_AUTH_HEADER / SELLER_COOKIE not set; skipping SELLER 403 checks."
fi

if [[ -n "$ADMIN_AUTH_HEADER" || -n "$ADMIN_COOKIE" ]]; then
  assert_http_status "ADMIN GET /admin/sellers -> 200" "200" "GET" "${API_BASE_URL%/}/admin/sellers" "$ADMIN_AUTH_HEADER" "$ADMIN_COOKIE"
else
  echo "[SKIP] ADMIN_AUTH_HEADER / ADMIN_COOKIE not set; skipping ADMIN read check."
fi

echo "=== Phase 2 Exit Gate Summary: ${PASS_COUNT} passed, ${FAIL_COUNT} failed ==="
if [[ "$FAIL_COUNT" -gt 0 ]]; then
  exit 1
fi
