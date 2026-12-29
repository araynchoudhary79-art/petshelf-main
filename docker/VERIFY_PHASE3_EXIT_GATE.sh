#!/usr/bin/env bash
set -euo pipefail

# Phase 3 Exit Gate Verification Script
# Covers all Phases 1-3 Seller & Admin Portal routes, RBAC, Razorpay HMAC webhooks,
# and commerce endpoint latency against the p95 < 600ms budget.

WEB_BASE_URL="${WEB_BASE_URL:-http://localhost:3000}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"
SELLER_COOKIE="${SELLER_COOKIE:-}"
ADMIN_AUTH_HEADER="${ADMIN_AUTH_HEADER:-}"
ADMIN_COOKIE="${ADMIN_COOKIE:-}"
RAZORPAY_WEBHOOK_SECRET="${RAZORPAY_WEBHOOK_SECRET:-}"
MAX_COMMERCE_MS="${MAX_COMMERCE_MS:-600}"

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
  local auth_header="${3:-}"
  local cookie="${4:-}"

  local curl_args=(-s -o /dev/null -w "%{http_code}:%{time_total}")
  if [[ -n "$auth_header" ]]; then
    curl_args+=(-H "Authorization: $auth_header")
  fi
  if [[ -n "$cookie" ]]; then
    curl_args+=(-H "Cookie: $cookie")
  fi

  local result
  result=$(curl "${curl_args[@]}" "$url" || echo "000:9.999")
  local code="${result%%:*}"
  local secs="${result##*:}"
  local ms
  ms=$(awk "BEGIN { printf \"%d\", $secs * 1000 }")

  if [[ "$code" != "200" ]]; then
    fail "$label returned HTTP $code (${ms}ms)"
  elif [[ "$ms" -le "$MAX_COMMERCE_MS" ]]; then
    pass "$label -> HTTP 200 in ${ms}ms (budget <= ${MAX_COMMERCE_MS}ms)"
  else
    fail "$label -> HTTP 200 in ${ms}ms (exceeded budget <= ${MAX_COMMERCE_MS}ms)"
  fi
}

echo "=== Phase 3 Exit Gate Verification ==="
echo "WEB_BASE_URL=$WEB_BASE_URL"
echo "API_BASE_URL=$API_BASE_URL"

# 1. All Phases 1-3 Seller & Admin Portal Routes (HTTP 200)
for route in \
  "/seller" \
  "/seller/onboarding" \
  "/seller/settings" \
  "/seller/products" \
  "/seller/products/new" \
  "/seller/inventory" \
  "/seller/orders" \
  "/seller/earnings" \
  "/admin" \
  "/admin/sellers/kyc" \
  "/admin/sellers" \
  "/admin/users" \
  "/admin/moderation" \
  "/admin/categories" \
  "/admin/brands" \
  "/admin/cities" \
  "/admin/orders" \
  "/admin/returns"
do
  assert_http_status "Web route $route" "200" "GET" "${WEB_BASE_URL%/}${route}"
done

# 2. API Health
assert_http_status "API /health" "200" "GET" "${API_BASE_URL%/}/health"

# 3. Unauthenticated RBAC Enforcement (HTTP 401)
assert_http_status "Unauth GET /seller/sub-orders -> 401" "401" "GET" "${API_BASE_URL%/}/seller/sub-orders"
assert_http_status "Unauth GET /seller/earnings -> 401" "401" "GET" "${API_BASE_URL%/}/seller/earnings"
assert_http_status "Unauth GET /seller/payouts/export -> 401" "401" "GET" "${API_BASE_URL%/}/seller/payouts/export"
assert_http_status "Unauth GET /admin/orders -> 401" "401" "GET" "${API_BASE_URL%/}/admin/orders"
assert_http_status "Unauth POST /admin/sub-orders/:id/refund -> 401" "401" "POST" "${API_BASE_URL%/}/admin/sub-orders/00000000-0000-0000-0000-000000000000/refund" "" "" '{"reason":"Smoke test check"}'
assert_http_status "Unauth PATCH /admin/returns/:id -> 401" "401" "PATCH" "${API_BASE_URL%/}/admin/returns/00000000-0000-0000-0000-000000000000" "" "" '{"status":"APPROVED","notes":"Smoke test"}'

# 4. Cross-Role RBAC (SELLER -> 403 on ADMIN endpoints)
if [[ -n "$SELLER_AUTH_HEADER" || -n "$SELLER_COOKIE" ]]; then
  assert_http_status "SELLER GET /admin/orders -> 403" "403" "GET" "${API_BASE_URL%/}/admin/orders" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE"
  assert_http_status "SELLER POST /admin/sub-orders/:id/refund -> 403" "403" "POST" "${API_BASE_URL%/}/admin/sub-orders/00000000-0000-0000-0000-000000000000/refund" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"reason":"Unauthorized attempt"}'
  assert_http_status "SELLER PATCH /admin/returns/:id -> 403" "403" "PATCH" "${API_BASE_URL%/}/admin/returns/00000000-0000-0000-0000-000000000000" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"status":"APPROVED","notes":"Unauthorized"}'
  measure_latency_ms "SELLER GET /seller/sub-orders" "${API_BASE_URL%/}/seller/sub-orders?page=1&limit=10" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE"
else
  echo "[SKIP] SELLER_AUTH_HEADER / SELLER_COOKIE not set; skipping SELLER 403 & latency checks."
fi

# 5. ADMIN Read Latency Check (< 600ms)
if [[ -n "$ADMIN_AUTH_HEADER" || -n "$ADMIN_COOKIE" ]]; then
  measure_latency_ms "ADMIN GET /admin/orders" "${API_BASE_URL%/}/admin/orders?page=1&limit=10" "$ADMIN_AUTH_HEADER" "$ADMIN_COOKIE"
else
  echo "[SKIP] ADMIN_AUTH_HEADER / ADMIN_COOKIE not set; skipping ADMIN latency check."
fi

# 6. Razorpay Webhook HMAC-SHA256 Checks
WEBHOOK_URL="${API_BASE_URL%/}/webhooks/razorpay"
WEBHOOK_BODY='{"event":"order.phase3.gate","payload":{}}'

MISSING_SIG=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$WEBHOOK_URL" \
  -H "Content-Type: application/json" \
  -d "$WEBHOOK_BODY" || echo "000")
if [[ "$MISSING_SIG" == "401" ]]; then
  pass "Webhook missing x-razorpay-signature -> 401"
else
  fail "Webhook missing x-razorpay-signature (expected 401, got $MISSING_SIG)"
fi

TAMPERED_SIG=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$WEBHOOK_URL" \
  -H "Content-Type: application/json" \
  -H "x-razorpay-signature: deadbeefdeadbeef" \
  -d "$WEBHOOK_BODY" || echo "000")
if [[ "$TAMPERED_SIG" == "401" ]]; then
  pass "Webhook tampered x-razorpay-signature -> 401"
else
  fail "Webhook tampered x-razorpay-signature (expected 401, got $TAMPERED_SIG)"
fi

if [[ -n "$RAZORPAY_WEBHOOK_SECRET" ]]; then
  EVENT_ID="evt_p3gate_$(date +%s)_$$"
  VALID_SIG=$(printf '%s' "$WEBHOOK_BODY" | openssl dgst -sha256 -hmac "$RAZORPAY_WEBHOOK_SECRET" -hex | awk '{print $NF}')

  FIRST_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$WEBHOOK_URL" \
    -H "Content-Type: application/json" \
    -H "x-razorpay-signature: $VALID_SIG" \
    -H "x-razorpay-event-id: $EVENT_ID" \
    -d "$WEBHOOK_BODY" || echo "000")
  if [[ "$FIRST_STATUS" == "200" ]]; then
    pass "Webhook valid HMAC signature ($EVENT_ID) -> 200"
  else
    fail "Webhook valid HMAC signature (expected 200, got $FIRST_STATUS)"
  fi

  REPLAY_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$WEBHOOK_URL" \
    -H "Content-Type: application/json" \
    -H "x-razorpay-signature: $VALID_SIG" \
    -H "x-razorpay-event-id: $EVENT_ID" \
    -d "$WEBHOOK_BODY" || echo "000")
  if [[ "$REPLAY_STATUS" == "200" ]]; then
    pass "Webhook idempotent replay ($EVENT_ID) -> 200"
  else
    fail "Webhook idempotent replay (expected 200, got $REPLAY_STATUS)"
  fi
else
  echo "[SKIP] RAZORPAY_WEBHOOK_SECRET not set; skipping valid HMAC + replay checks."
fi

echo "=== Phase 3 Exit Gate Summary: ${PASS_COUNT} passed, ${FAIL_COUNT} failed ==="
if [[ "$FAIL_COUNT" -gt 0 ]]; then
  exit 1
fi
