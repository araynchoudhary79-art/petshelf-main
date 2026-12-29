#!/usr/bin/env bash
set -euo pipefail

# Probe all UptimeRobot / BetterStack monitored endpoints with status, keyword, and latency checks.
# Usage:
#   WEB_BASE_URL=https://staging.petshelf.in \
#   API_BASE_URL=https://api.staging.petshelf.in/api/v1 \
#   bash docker/VERIFY_UPTIME_ENDPOINTS.sh

WEB_BASE_URL="${WEB_BASE_URL:-http://localhost:3000}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
WEB_BASE_URL="${WEB_BASE_URL%/}"
API_BASE_URL="${API_BASE_URL%/}"
TIMEOUT_SECS="${TIMEOUT_SECS:-15}"

PASS=0
FAIL=0

probe() {
  local label="$1"
  local url="$2"
  local expected_status="$3"
  local keyword="$4"

  local body_file
  body_file="$(mktemp)"
  local metrics
  metrics="$(curl -sS --max-time "$TIMEOUT_SECS" -o "$body_file" -w "%{http_code} %{time_total}" "$url" 2>/dev/null || echo "000 0")"
  local code latency
  code="$(echo "$metrics" | awk '{print $1}')"
  latency="$(echo "$metrics" | awk '{print $2}')"

  if [[ "$code" != "$expected_status" ]]; then
    echo "FAIL [$code != $expected_status] (${latency}s) $label — $url"
    rm -f "$body_file"
    FAIL=$((FAIL + 1))
    return
  fi

  if [[ -n "$keyword" ]] && ! grep -q "$keyword" "$body_file"; then
    echo "FAIL [$code missing keyword '$keyword'] (${latency}s) $label — $url"
    rm -f "$body_file"
    FAIL=$((FAIL + 1))
    return
  fi

  echo "PASS [$code] (${latency}s) $label"
  rm -f "$body_file"
  PASS=$((PASS + 1))
}

echo "=== PetShelf Uptime Endpoint Probe ==="
echo "WEB_BASE_URL=$WEB_BASE_URL"
echo "API_BASE_URL=$API_BASE_URL"

probe "Web Home" "${WEB_BASE_URL}" "200" "PetShelf"
probe "API Health" "${API_BASE_URL}/health" "200" "ok"
probe "Jaipur Catalog" "${API_BASE_URL}/products?pincode=302001" "200" '"success":true'
probe "Jaipur Serviceability" "${API_BASE_URL}/serviceability/check?pincode=302001" "200" '"success":true'

echo "=== Summary: PASS=$PASS FAIL=$FAIL ==="
if [[ "$FAIL" -gt 0 ]]; then
  exit 1
fi
