#!/usr/bin/env bash
set -euo pipefail

# Week 9 Integration Smoke Script: Commerce Portals, RBAC & Razorpay HMAC Webhooks
# Parameterized for local Docker or Staging (staging.petshelf.in).

WEB_BASE_URL="${WEB_BASE_URL:-http://localhost:3000}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"
SELLER_COOKIE="${SELLER_COOKIE:-}"
ADMIN_AUTH_HEADER="${ADMIN_AUTH_HEADER:-}"
ADMIN_COOKIE="${ADMIN_COOKIE:-}"
RAZORPAY_WEBHOOK_SECRET="${RAZORPAY_WEBHOOK_SECRET:-}"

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

echo "=== Week 9 Commerce & Webhook Smoke Verification ==="
echo "WEB_BASE_URL=$WEB_BASE_URL"
echo "API_BASE_URL=$API_BASE_URL"

# 1. Web Routes (HTTP 200)
for route in "/seller/orders" "/seller/earnings" "/admin/orders"; do
  assert_http_status "Web route $route" "200" "GET" "${WEB_BASE_URL%/}${route}"
done

# 2. Unauthenticated RBAC Enforcement (HTTP 401)
assert_http_status "Unauth GET /seller/sub-orders -> 401" "401" "GET" "${API_BASE_URL%/}/seller/sub-orders"
assert_http_status "Unauth GET /seller/earnings -> 401" "401" "GET" "${API_BASE_URL%/}/seller/earnings"
assert_http_status "Unauth GET /seller/payouts/export -> 401" "401" "GET" "${API_BASE_URL%/}/seller/payouts/export"
assert_http_status "Unauth GET /admin/orders -> 401" "401" "GET" "${API_BASE_URL%/}/admin/orders"
assert_http_status "Unauth POST /admin/sub-orders/:id/refund -> 401" "401" "POST" "${API_BASE_URL%/}/admin/sub-orders/00000000-0000-0000-0000-000000000000/refund" "" "" '{"reason":"Smoke test check"}'

# 3. Cross-Role RBAC Enforcement (SELLER cannot access ADMIN orders/refunds -> 403)
if [[ -n "$SELLER_AUTH_HEADER" || -n "$SELLER_COOKIE" ]]; then
  assert_http_status "SELLER GET /admin/orders -> 403" "403" "GET" "${API_BASE_URL%/}/admin/orders" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE"
  assert_http_status "SELLER POST /admin/sub-orders/:id/refund -> 403" "403" "POST" "${API_BASE_URL%/}/admin/sub-orders/00000000-0000-0000-0000-000000000000/refund" "$SELLER_AUTH_HEADER" "$SELLER_COOKIE" '{"reason":"Unauthorized attempt"}'
else
  echo "[SKIP] SELLER_AUTH_HEADER / SELLER_COOKIE not set; skipping SELLER 403 checks."
fi

# 4. Razorpay Webhook HMAC-SHA256 Checks
WEBHOOK_URL="${API_BASE_URL%/}/webhooks/razorpay"
WEBHOOK_BODY='{"event":"order.smoke.ping","payload":{}}'

MISSING_SIG_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$WEBHOOK_URL" \
  -H "Content-Type: application/json" \
  -d "$WEBHOOK_BODY" || echo "000")
if [[ "$MISSING_SIG_STATUS" == "401" ]]; then
  pass "Webhook missing x-razorpay-signature -> 401"
else
  fail "Webhook missing x-razorpay-signature (expected 401, got $MISSING_SIG_STATUS)"
fi

TAMPERED_SIG_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$WEBHOOK_URL" \
  -H "Content-Type: application/json" \
  -H "x-razorpay-signature: deadbeefdeadbeef" \
  -d "$WEBHOOK_BODY" || echo "000")
if [[ "$TAMPERED_SIG_STATUS" == "401" ]]; then
  pass "Webhook tampered x-razorpay-signature -> 401"
else
  fail "Webhook tampered x-razorpay-signature (expected 401, got $TAMPERED_SIG_STATUS)"
fi

if [[ -n "$RAZORPAY_WEBHOOK_SECRET" ]]; then
  EVENT_ID="evt_smoke_$(date +%s)_$$"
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

# 5. Optional ADMIN Read Check
if [[ -n "$ADMIN_AUTH_HEADER" || -n "$ADMIN_COOKIE" ]]; then
  assert_http_status "ADMIN GET /admin/orders -> 200" "200" "GET" "${API_BASE_URL%/}/admin/orders?page=1&limit=5" "$ADMIN_AUTH_HEADER" "$ADMIN_COOKIE"
else
  echo "[SKIP] ADMIN_AUTH_HEADER / ADMIN_COOKIE not set; skipping ADMIN read check."
fi

echo "=== Summary: ${PASS_COUNT} passed, ${FAIL_COUNT} failed ==="
if [[ "$FAIL_COUNT" -gt 0 ]]; then
  exit 1
fi
