/* global __ENV, __VU, __ITER */
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate } from "k6/metrics";

function resolveApiBaseUrl(raw) {
  const trimmed = (raw || "http://localhost:4000/api/v1").trim().replace(/\/+$/, "");
  return trimmed.endsWith("/api/v1") ? trimmed : `${trimmed}/api/v1`;
}

const API_BASE_URL = resolveApiBaseUrl(__ENV.API_BASE_URL || __ENV.BASE_URL);
const CHECKOUT_AUTH_TOKEN = __ENV.CHECKOUT_AUTH_TOKEN || __ENV.AUTH_TOKEN || "";
const HOT_VARIANT_ID = __ENV.HOT_VARIANT_ID || __ENV.VARIANT_ID || "";
const ADDRESS_ID = __ENV.ADDRESS_ID || "";
const FALLBACK_PRODUCT_SLUG = __ENV.PRODUCT_SLUG || "royal-canin-maxi-adult-dry-dog-food";
const SUMMARY_OUTPUT_PATH = __ENV.SUMMARY_OUTPUT_PATH || "tests/load/results/k6-summary.json";

const server5xxRate = new Rate("server_5xx_rate");
const expectedConflictCount = new Counter("checkout_expected_409_conflicts");
const server5xxCount = new Counter("http_5xx_errors");
const client4xxCount = new Counter("http_4xx_responses");
const checkoutSkippedCount = new Counter("checkout_skipped_no_credentials");

function recordStatusCounters(status) {
  const is5xx = status >= 500;
  server5xxRate.add(is5xx);
  if (is5xx) {
    server5xxCount.add(1);
  } else if (status >= 400 && status < 500) {
    client4xxCount.add(1);
  }
}

function randomIdempotencyKey() {
  const rand = Math.random().toString(36).slice(2, 12);
  return `k6-${__VU}-${__ITER}-${Date.now()}-${rand}`;
}

export const options = {
  scenarios: {
    jaipur_catalog_browsers: {
      executor: "ramping-vus",
      exec: "browseJaipurCatalog",
      startVUs: 10,
      stages: [
        { duration: "30s", target: 50 },
        { duration: "1m", target: 200 },
        { duration: "30s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
    hot_sku_checkout_contention: {
      executor: "constant-vus",
      exec: "checkoutHotSku",
      vus: 20,
      duration: "30s",
      startTime: "15s",
    },
  },
  thresholds: {
    "http_req_duration{group:catalog_pdp}": ["p(95)<300"],
    "http_req_duration{group:checkout}": ["p(95)<600"],
    server_5xx_rate: ["rate<0.01"],
  },
};

export function setup() {
  const slugs = [];
  const res = http.get(`${API_BASE_URL}/products?pincode=302001&limit=20`, {
    tags: { group: "setup" },
  });

  if (res.status === 200) {
    try {
      const body = JSON.parse(res.body);
      const items = Array.isArray(body?.data) ? body.data : [];
      for (const item of items) {
        if (item && typeof item.slug === "string" && item.slug.trim()) {
          slugs.push(item.slug.trim());
        }
      }
    } catch {
      // Fallback slug will be used below.
    }
  }

  if (slugs.length === 0) {
    slugs.push(FALLBACK_PRODUCT_SLUG);
  }

  return {
    slugs,
    checkoutEnabled: Boolean(CHECKOUT_AUTH_TOKEN && ADDRESS_ID),
  };
}

export function browseJaipurCatalog(data) {
  const slugs = data?.slugs?.length ? data.slugs : [FALLBACK_PRODUCT_SLUG];
  const slug = slugs[(__VU + __ITER) % slugs.length];
  const tags = { group: "catalog_pdp" };

  const pinRes = http.get(`${API_BASE_URL}/serviceability/check?pincode=302001`, { tags });
  recordStatusCounters(pinRes.status);
  check(pinRes, {
    "serviceability 200": (r) => r.status === 200,
    "serviceability no 5xx": (r) => r.status < 500,
  });

  const categoriesRes = http.get(`${API_BASE_URL}/categories`, { tags });
  recordStatusCounters(categoriesRes.status);
  check(categoriesRes, {
    "categories 200": (r) => r.status === 200,
    "categories no 5xx": (r) => r.status < 500,
  });

  const listRes = http.get(`${API_BASE_URL}/products?pincode=302001`, { tags });
  recordStatusCounters(listRes.status);
  check(listRes, {
    "products 200": (r) => r.status === 200,
    "products no 5xx": (r) => r.status < 500,
  });

  const searchRes = http.get(`${API_BASE_URL}/search?q=dog+food&pincode=302001`, { tags });
  recordStatusCounters(searchRes.status);
  check(searchRes, {
    "search 200": (r) => r.status === 200,
    "search no 5xx": (r) => r.status < 500,
  });

  const pdpRes = http.get(`${API_BASE_URL}/products/${encodeURIComponent(slug)}`, { tags });
  recordStatusCounters(pdpRes.status);
  check(pdpRes, {
    "pdp 200 or 404": (r) => r.status === 200 || r.status === 404,
    "pdp no 5xx": (r) => r.status < 500,
  });

  sleep(0.5);
}

export function checkoutHotSku(data) {
  if (!data?.checkoutEnabled) {
    checkoutSkippedCount.add(1);
    sleep(1);
    return;
  }

  const tags = { group: "checkout" };
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${CHECKOUT_AUTH_TOKEN}`,
  };

  if (HOT_VARIANT_ID) {
    const cartRes = http.post(
      `${API_BASE_URL}/cart/items`,
      JSON.stringify({ variantId: HOT_VARIANT_ID, quantity: 1 }),
      { headers, tags },
    );
    recordStatusCounters(cartRes.status);
    check(cartRes, {
      "cart add no 5xx": (r) => r.status < 500,
    });
  }

  const checkoutRes = http.post(
    `${API_BASE_URL}/orders/checkout`,
    JSON.stringify({ addressId: ADDRESS_ID }),
    {
      headers: {
        ...headers,
        "Idempotency-Key": randomIdempotencyKey(),
      },
      tags,
    },
  );
  recordStatusCounters(checkoutRes.status);

  if (checkoutRes.status === 409) {
    expectedConflictCount.add(1);
  }

  check(checkoutRes, {
    "checkout no 5xx": (r) => r.status < 500,
    "checkout expected 201 or 409": (r) => r.status === 201 || r.status === 409,
  });

  sleep(0.5);
}

export function handleSummary(data) {
  return {
    [SUMMARY_OUTPUT_PATH]: JSON.stringify(data, null, 2),
  };
}
