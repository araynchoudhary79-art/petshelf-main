#!/usr/bin/env bash
set -euo pipefail

WEB_BASE_URL="${WEB_BASE_URL:-http://localhost:3000}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"
CUSTOMER_AUTH_HEADER="${CUSTOMER_AUTH_HEADER:-}"
ADMIN_AUTH_HEADER="${ADMIN_AUTH_HEADER:-}"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

pass() { echo "[PASS] $1"; }
fail() { echo "[FAIL] $1" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || fail "Missing required command: curl"
command -v node >/dev/null 2>&1 || fail "Missing required command: node"

echo "=== 1. Week 5 Web Portal Routes (${WEB_BASE_URL}) ==="
for route in "/seller/products" "/seller/products/new" "/seller/inventory" "/admin/moderation"; do
  STATUS="$(curl -s -o /dev/null -w "%{http_code}" "${WEB_BASE_URL%/}${route}")"
  [ "$STATUS" = "200" ] || fail "GET ${route} returned HTTP ${STATUS} (expected 200)"
  pass "GET ${route} -> HTTP 200"
done

echo "=== 2. RBAC Enforcement (Unauthenticated 401 & Customer 403) ==="
DUMMY_ID="00000000-0000-0000-0000-000000000000"

for endpoint in \
  "POST:${API_BASE_URL%/}/media/optimize" \
  "POST:${API_BASE_URL%/}/seller/products" \
  "PATCH:${API_BASE_URL%/}/admin/products/${DUMMY_ID}/moderate"
do
  METHOD="${endpoint%%:*}"
  URL="${endpoint#*:}"
  CODE="$(curl -s -o /dev/null -w "%{http_code}" -X "$METHOD" "$URL" -H "Content-Type: application/json" -d '{}')"
  [ "$CODE" = "401" ] || fail "Unauthenticated ${METHOD} ${URL} returned HTTP ${CODE} (expected 401)"
  pass "Unauthenticated ${METHOD} ${URL} -> HTTP 401"

  if [ -n "$CUSTOMER_AUTH_HEADER" ]; then
    CUST_CODE="$(curl -s -o /dev/null -w "%{http_code}" -X "$METHOD" "$URL" \
      -H "Content-Type: application/json" -H "$CUSTOMER_AUTH_HEADER" -d '{}')"
    [ "$CUST_CODE" = "403" ] || fail "CUSTOMER ${METHOD} ${URL} returned HTTP ${CUST_CODE} (expected 403)"
    pass "CUSTOMER ${METHOD} ${URL} -> HTTP 403"
  fi
done

echo "=== 3. Seller Product Media Presign -> PUT -> Optimize ==="
if [ -n "$SELLER_AUTH_HEADER" ]; then
  KYC_REJECT_CODE="$(curl -s -o /dev/null -w "%{http_code}" -X POST "${API_BASE_URL%/}/media/optimize" \
    -H "Content-Type: application/json" \
    -H "$SELLER_AUTH_HEADER" \
    -d '{"objectKey":"kyc/seller-1/pan.jpg","contentType":"image/jpeg"}')"
  [ "$KYC_REJECT_CODE" = "400" ] || fail "Expected 400 rejecting kyc/ key on /media/optimize, got ${KYC_REJECT_CODE}"
  pass "POST /media/optimize rejects private kyc/ key (HTTP 400)"

  SAMPLE_JPG="$TMP_DIR/sample.jpg"
  node -e '
    const b64 = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
    require("node:fs").writeFileSync(process.argv[1], Buffer.from(b64, "base64"));
  ' "$SAMPLE_JPG"
  JPG_SIZE="$(wc -c < "$SAMPLE_JPG" | tr -d ' ')"

  PRESIGN_JSON="$(curl -fsS -X POST "${API_BASE_URL%/}/media/presign" \
    -H "Content-Type: application/json" \
    -H "$SELLER_AUTH_HEADER" \
    -d "{\"purpose\":\"PRODUCT_IMAGE\",\"contentType\":\"image/jpeg\",\"sizeBytes\":${JPG_SIZE}}")"

  UPLOAD_URL="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.uploadUrl ?? d.data?.uploadUrl ?? '');" "$PRESIGN_JSON")"
  OBJECT_KEY="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.objectKey ?? d.data?.objectKey ?? '');" "$PRESIGN_JSON")"
  [ -n "$UPLOAD_URL" ] || fail "Presign missing uploadUrl"

  curl -fsS -X PUT "$UPLOAD_URL" -H "Content-Type: image/jpeg" --data-binary "@$SAMPLE_JPG" >/dev/null
  pass "Direct PUT to public bucket succeeded ($OBJECT_KEY)"

  OPT_JSON="$(curl -fsS -X POST "${API_BASE_URL%/}/media/optimize" \
    -H "Content-Type: application/json" \
    -H "$SELLER_AUTH_HEADER" \
    -d "{\"objectKey\":\"${OBJECT_KEY}\",\"contentType\":\"image/jpeg\"}")"
  OPT_STATUS="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.status ?? d.data?.status ?? '');" "$OPT_JSON")"
  [ "$OPT_STATUS" = "QUEUED" ] || fail "Expected QUEUED status from /media/optimize, got ${OPT_STATUS}"
  pass "POST /media/optimize enqueued WebP job (status=QUEUED)"

  SELLER_PRODS_CODE="$(curl -s -o /dev/null -w "%{http_code}" "${API_BASE_URL%/}/seller/products?page=1&limit=5" -H "$SELLER_AUTH_HEADER")"
  [ "$SELLER_PRODS_CODE" = "200" ] || fail "GET /seller/products returned HTTP ${SELLER_PRODS_CODE}"
  pass "GET /seller/products -> HTTP 200"
else
  echo "[SKIP] SELLER_AUTH_HEADER not set — skipping authenticated seller media & catalog checks"
fi

echo "=== 4. Admin Moderation Queue Check ==="
if [ -n "$ADMIN_AUTH_HEADER" ]; then
  ADMIN_OV_CODE="$(curl -s -o /dev/null -w "%{http_code}" "${API_BASE_URL%/}/admin/overview" -H "$ADMIN_AUTH_HEADER")"
  [ "$ADMIN_OV_CODE" = "200" ] || fail "GET /admin/overview returned HTTP ${ADMIN_OV_CODE}"
  pass "GET /admin/overview -> HTTP 200"
else
  echo "[SKIP] ADMIN_AUTH_HEADER not set — skipping admin check"
fi

echo "Week 5 catalog, inventory, moderation & media smoke verification passed."
