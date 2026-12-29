#!/usr/bin/env bash
set -euo pipefail

WEB_URL="${1:-https://staging.petshelf.in}"
API_URL="${2:-https://api-staging.petshelf.in}"
REQ_ID="smoke-$(date +%s)"

echo "1) Checking Staging Web (${WEB_URL})..."
curl -fsS -o /dev/null -w "   HTTP %{http_code} (%{time_total}s)\n" "${WEB_URL}"

echo "2) Checking Staging API /health (${API_URL}/health)..."
RESPONSE_HEADERS="$(mktemp)"
BODY="$(curl -fsS -D "${RESPONSE_HEADERS}" -H "x-request-id: ${REQ_ID}" "${API_URL}/health")"
echo "   Body: ${BODY}"
if grep -iq "^x-request-id: ${REQ_ID}" "${RESPONSE_HEADERS}"; then
  echo "   x-request-id correlation: OK (${REQ_ID})"
else
  echo "   x-request-id correlation: NOT ECHOED (verify middleware wiring)"
fi
rm -f "${RESPONSE_HEADERS}"

echo "3) Checking R2 CORS preflight (public bucket)..."
if [ -n "${R2_PUBLIC_BASE_URL:-}" ]; then
  curl -fsS -I -X OPTIONS "${R2_PUBLIC_BASE_URL}" \
    -H "Origin: ${WEB_URL}" \
    -H "Access-Control-Request-Method: GET" \
    | head -n 10
else
  echo "   Skipped (set R2_PUBLIC_BASE_URL to verify R2 CORS preflight)"
fi

echo "Smoke tests completed."
