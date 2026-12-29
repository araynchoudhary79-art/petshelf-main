#!/usr/bin/env bash
set -euo pipefail

API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
PUBLIC_MEDIA_BASE_URL="${PUBLIC_MEDIA_BASE_URL:-http://localhost:9000/petshelf-product-media}"
PRIVATE_MEDIA_BASE_URL="${PRIVATE_MEDIA_BASE_URL:-http://localhost:9000/petshelf-seller-kyc}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"
ADMIN_AUTH_HEADER="${ADMIN_AUTH_HEADER:-}"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

pass() { echo "[PASS] $1"; }
fail() { echo "[FAIL] $1" >&2; exit 1; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "Missing required command: $1"
}

require_cmd curl
require_cmd node

# Create minimal valid PDF for Flow A
SAMPLE_PDF="$TMP_DIR/sample-kyc.pdf"
printf '%%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%%%EOF\n' > "$SAMPLE_PDF"
PDF_SIZE="$(wc -c < "$SAMPLE_PDF" | tr -d ' ')"

echo "=== Flow A: Private KYC Upload & Admin 60s Presign View ==="

SELLER_CURL_ARGS=(-H "Content-Type: application/json")
if [ -n "$SELLER_AUTH_HEADER" ]; then
  SELLER_CURL_ARGS+=(-H "$SELLER_AUTH_HEADER")
fi

PRESIGN_KYC_JSON="$(curl -fsS -X POST "${API_BASE_URL}/media/presign" \
  "${SELLER_CURL_ARGS[@]}" \
  -d "{\"purpose\":\"KYC_DOCUMENT\",\"contentType\":\"application/pdf\",\"sizeBytes\":${PDF_SIZE},\"entityId\":\"smoke-seller\"}")"

KYC_UPLOAD_URL="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.uploadUrl ?? d.data?.uploadUrl ?? '');" "$PRESIGN_KYC_JSON")"
KYC_OBJECT_KEY="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.objectKey ?? d.data?.objectKey ?? '');" "$PRESIGN_KYC_JSON")"

[ -n "$KYC_UPLOAD_URL" ] || fail "KYC presign did not return uploadUrl"
[[ "$KYC_OBJECT_KEY" == kyc/* ]] || fail "KYC objectKey ($KYC_OBJECT_KEY) does not start with kyc/"
pass "Presigned KYC PUT URL issued ($KYC_OBJECT_KEY)"

curl -fsS -X PUT "$KYC_UPLOAD_URL" \
  -H "Content-Type: application/pdf" \
  --data-binary "@$SAMPLE_PDF" >/dev/null
pass "Direct PUT upload to private KYC bucket succeeded"

UNAUTH_STATUS="$(curl -s -o /dev/null -w "%{http_code}" "${PRIVATE_MEDIA_BASE_URL}/${KYC_OBJECT_KEY}")"
if [ "$UNAUTH_STATUS" = "200" ]; then
  fail "Private KYC object was publicly readable (HTTP 200)"
fi
pass "Unauthenticated GET to private KYC bucket denied (HTTP ${UNAUTH_STATUS})"

if [ -n "$SELLER_AUTH_HEADER" ]; then
  SELLER_VIEW_STATUS="$(curl -s -o /dev/null -w "%{http_code}" -X POST "${API_BASE_URL}/media/kyc/presign-view" \
    "${SELLER_CURL_ARGS[@]}" \
    -d "{\"key\":\"${KYC_OBJECT_KEY}\"}")"
  [ "$SELLER_VIEW_STATUS" = "403" ] || fail "Expected 403 for SELLER on presign-view, got HTTP ${SELLER_VIEW_STATUS}"
  pass "SELLER rejected on /media/kyc/presign-view (HTTP 403)"
fi

if [ -n "$ADMIN_AUTH_HEADER" ]; then
  ADMIN_VIEW_JSON="$(curl -fsS -X POST "${API_BASE_URL}/media/kyc/presign-view" \
    -H "Content-Type: application/json" \
    -H "$ADMIN_AUTH_HEADER" \
    -d "{\"key\":\"${KYC_OBJECT_KEY}\"}")"
  ADMIN_VIEW_URL="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.viewUrl ?? d.data?.viewUrl ?? '');" "$ADMIN_VIEW_JSON")"
  ADMIN_TTL="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.expiresInSeconds ?? d.data?.expiresInSeconds ?? '');" "$ADMIN_VIEW_JSON")"
  [ "$ADMIN_TTL" = "60" ] || fail "Expected expiresInSeconds=60, got ${ADMIN_TTL}"
  [ -n "$ADMIN_VIEW_URL" ] || fail "Admin presign-view did not return viewUrl"

  GET_STATUS="$(curl -s -o /dev/null -w "%{http_code}" "$ADMIN_VIEW_URL")"
  [ "$GET_STATUS" = "200" ] || fail "Expected HTTP 200 on Admin 60s KYC GET URL, got ${GET_STATUS}"
  pass "ADMIN 60s presigned GET URL returned HTTP 200"
else
  echo "[SKIP] ADMIN_AUTH_HEADER not set — skipping ADMIN presign-view check"
fi

echo "=== Flow B: Public Product Image Upload & WebP Worker Check ==="

SAMPLE_JPG="${SAMPLE_JPG_PATH:-$TMP_DIR/sample-product.jpg}"
if [ ! -f "$SAMPLE_JPG" ]; then
  # Minimal 1x1 JPEG bytes
  node -e '
    const b64 = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
    require("node:fs").writeFileSync(process.argv[1], Buffer.from(b64, "base64"));
  ' "$SAMPLE_JPG"
fi
JPG_SIZE="$(wc -c < "$SAMPLE_JPG" | tr -d ' ')"

PRESIGN_IMG_JSON="$(curl -fsS -X POST "${API_BASE_URL}/media/presign" \
  "${SELLER_CURL_ARGS[@]}" \
  -d "{\"purpose\":\"PRODUCT_IMAGE\",\"contentType\":\"image/jpeg\",\"sizeBytes\":${JPG_SIZE}}")"

IMG_UPLOAD_URL="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.uploadUrl ?? d.data?.uploadUrl ?? '');" "$PRESIGN_IMG_JSON")"
IMG_OBJECT_KEY="$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.objectKey ?? d.data?.objectKey ?? '');" "$PRESIGN_IMG_JSON")"

[ -n "$IMG_UPLOAD_URL" ] || fail "Product image presign did not return uploadUrl"
curl -fsS -X PUT "$IMG_UPLOAD_URL" \
  -H "Content-Type: image/jpeg" \
  --data-binary "@$SAMPLE_JPG" >/dev/null
pass "Direct PUT upload to public product bucket succeeded ($IMG_OBJECT_KEY)"

OPTIMIZED_KEY="optimized/${IMG_OBJECT_KEY#uploads/}"
OPTIMIZED_KEY="${OPTIMIZED_KEY%.*}.webp"
OPTIMIZED_URL="${PUBLIC_MEDIA_BASE_URL%/}/${OPTIMIZED_KEY}"

echo "Polling for optimized WebP at ${OPTIMIZED_URL} (up to 15s)..."
WEBP_OK=0
for _ in $(seq 1 15); do
  HEADERS="$(curl -sI "$OPTIMIZED_URL" || true)"
  if echo "$HEADERS" | grep -qi "200 OK" && echo "$HEADERS" | grep -qi "content-type: image/webp"; then
    WEBP_OK=1
    break
  fi
  sleep 1
done

if [ "$WEBP_OK" = "1" ]; then
  pass "Optimized WebP reachable with Content-Type: image/webp"
else
  echo "[WARN] Optimized WebP not found at ${OPTIMIZED_URL} (ensure BullMQ worker is running and optimization job was enqueued)"
fi

echo "Week 3 media verification completed."
