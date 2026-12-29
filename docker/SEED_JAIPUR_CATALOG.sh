#!/usr/bin/env bash
set -euo pipefail

# Idempotent Jaipur 32-Product Multi-Variant Catalog Seeder & FTS Verifier
# Seeds Staging/local via Seller APIs using docker/jaipur-catalog-seed.json.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SEED_FILE="${SEED_FILE:-${SCRIPT_DIR}/jaipur-catalog-seed.json}"
API_BASE_URL="${API_BASE_URL:-http://localhost:4000/api/v1}"
SELLER_AUTH_HEADER="${SELLER_AUTH_HEADER:-}"
SELLER_COOKIE="${SELLER_COOKIE:-}"
JAIPUR_PINCODE="${JAIPUR_PINCODE:-302001}"

if [[ ! -f "$SEED_FILE" ]]; then
  echo "[ERROR] Seed file not found: $SEED_FILE" >&2
  exit 1
fi

if [[ -z "$SELLER_AUTH_HEADER" && -z "$SELLER_COOKIE" ]]; then
  echo "[ERROR] Set SELLER_AUTH_HEADER (e.g. 'Bearer <token>') or SELLER_COOKIE before seeding." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] node is required to parse $SEED_FILE" >&2
  exit 1
fi

echo "=== Seeding Jaipur Catalog from $SEED_FILE ==="
echo "API_BASE_URL=$API_BASE_URL | JAIPUR_PINCODE=$JAIPUR_PINCODE"

export API_BASE_URL SELLER_AUTH_HEADER SELLER_COOKIE SEED_FILE

node --input-type=module <<'NODE'
import { readFileSync } from "node:fs";

const seedFile = process.env.SEED_FILE;
const apiBase = process.env.API_BASE_URL.replace(/\/+$/, "");
const authHeader = process.env.SELLER_AUTH_HEADER || "";
const cookieHeader = process.env.SELLER_COOKIE || "";

const products = JSON.parse(readFileSync(seedFile, "utf8"));
const headers = {
  "Content-Type": "application/json",
  ...(authHeader ? { Authorization: authHeader } : {}),
  ...(cookieHeader ? { Cookie: cookieHeader } : {}),
};

// Resolve categoryId and brandId UUIDs from live taxonomy endpoints
const [catRes, brandRes, existingRes] = await Promise.all([
  fetch(`${apiBase}/categories`),
  fetch(`${apiBase}/brands`),
  fetch(`${apiBase}/seller/products?page=1&limit=50`, { headers }),
]);
if (!catRes.ok || !brandRes.ok) {
  console.error(`Failed to load categories/brands: HTTP ${catRes.status}/${brandRes.status}`);
  process.exit(1);
}
if (!existingRes.ok) {
  console.error(`Failed to query existing seller products: HTTP ${existingRes.status}`);
  process.exit(1);
}

const catJson = await catRes.json();
const brandJson = await brandRes.json();
const categories = Array.isArray(catJson?.data) ? catJson.data : [];
const brands = Array.isArray(brandJson?.data) ? brandJson.data : [];

const catByName = new Map(categories.map((c) => [String(c.name || "").trim().toLowerCase(), c.id]));
const brandByName = new Map(brands.map((b) => [String(b.name || "").trim().toLowerCase(), b.id]));

const existingJson = await existingRes.json();
const existingItems = Array.isArray(existingJson?.data) ? existingJson.data : [];
const existingTitles = new Set(existingItems.map((p) => String(p.title || "").trim().toLowerCase()));

let createdCount = 0;
let skippedCount = 0;
let missingTaxonomyCount = 0;

for (const item of products) {
  const key = item.title.trim().toLowerCase();
  if (existingTitles.has(key)) {
    skippedCount += 1;
    continue;
  }

  const categoryId = catByName.get(String(item.category || "").trim().toLowerCase());
  const brandId = brandByName.get(String(item.brand || "").trim().toLowerCase());
  if (!categoryId || !brandId) {
    console.warn(`[SKIP] Missing taxonomy UUID for "${item.title}" (category="${item.category}", brand="${item.brand}")`);
    missingTaxonomyCount += 1;
    continue;
  }

  const createRes = await fetch(`${apiBase}/seller/products`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: item.title,
      description: item.description,
      categoryId,
      brandId,
      species: item.species,
      submitForModeration: false,
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    console.error(`Failed creating product "${item.title}": HTTP ${createRes.status} ${errText}`);
    process.exit(1);
  }

  const createdJson = await createRes.json();
  const productId = createdJson?.data?.id ?? createdJson?.id;
  if (!productId) {
    console.error(`Missing product id in response for "${item.title}"`);
    process.exit(1);
  }

  for (const variant of item.variants) {
    const varRes = await fetch(`${apiBase}/seller/products/${encodeURIComponent(productId)}/variants`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        label: variant.label,
        sku: variant.sku,
        mrpPaise: variant.mrpPaise,
        pricePaise: variant.sellingPricePaise,
        stockQuantity: variant.stockCount,
        gstRateBps: Number(variant.gstPercent) * 100,
      }),
    });
    if (!varRes.ok && varRes.status !== 409) {
      const errText = await varRes.text();
      console.error(`Failed creating variant "${variant.sku}": HTTP ${varRes.status} ${errText}`);
      process.exit(1);
    }
  }

  createdCount += 1;
}

console.log(`Seed complete: ${createdCount} created, ${skippedCount} skipped (existing), ${missingTaxonomyCount} skipped (missing taxonomy).`);
NODE

# Verify Jaipur FTS & species filter endpoints respond 200
for query in \
  "pincode=${JAIPUR_PINCODE}" \
  "pincode=${JAIPUR_PINCODE}&q=Royal+Canin" \
  "pincode=${JAIPUR_PINCODE}&species=CAT"
do
  code=$(curl -s -o /dev/null -w "%{http_code}" "${API_BASE_URL%/}/products?${query}")
  if [[ "$code" != "200" ]]; then
    echo "[FAIL] GET /products?${query} returned HTTP $code" >&2
    exit 1
  fi
  echo "[PASS] GET /products?${query} -> HTTP 200"
done
