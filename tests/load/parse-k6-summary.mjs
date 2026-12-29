#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const CATALOG_P95_BUDGET_MS = 300;
export const CHECKOUT_P95_BUDGET_MS = 600;
export const MAX_5XX_RATE = 0.01;

function num(value, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function readDurationMetric(metrics, key) {
  const m = metrics?.[key]?.values;
  if (!m) return null;
  return {
    p50: num(m["med"] ?? m["p(50)"]),
    p95: num(m["p(95)"]),
    p99: num(m["p(99)"]),
    avg: num(m["avg"]),
    max: num(m["max"]),
  };
}

export function analyzeK6Summary(summary) {
  if (!summary || typeof summary !== "object" || !summary.metrics || typeof summary.metrics !== "object") {
    throw new Error("Invalid k6 summary JSON: missing top-level 'metrics' object.");
  }

  const metrics = summary.metrics;
  const catalog =
    readDurationMetric(metrics, "http_req_duration{group:catalog_pdp}") ??
    readDurationMetric(metrics, "http_req_duration{scenario:jaipur_browsers}") ??
    readDurationMetric(metrics, "http_req_duration");
  const checkout =
    readDurationMetric(metrics, "http_req_duration{group:checkout}") ??
    readDurationMetric(metrics, "http_req_duration{scenario:hot_sku_checkout}");

  const totalRequests = num(metrics.http_reqs?.values?.count);
  const reqRate = num(metrics.http_reqs?.values?.rate);
  const count4xx = num(metrics.http_4xx_responses?.values?.count);
  const count5xx = num(metrics.http_5xx_errors?.values?.count);
  const expected409 = num(metrics.checkout_expected_409_conflicts?.values?.count);

  const explicit5xxRate = metrics.server_5xx_rate?.values?.rate;
  const rate5xx =
    typeof explicit5xxRate === "number" && Number.isFinite(explicit5xxRate)
      ? explicit5xxRate
      : totalRequests > 0
        ? count5xx / totalRequests
        : 0;

  const catalogPass = catalog ? catalog.p95 < CATALOG_P95_BUDGET_MS : true;
  const checkoutPass = checkout ? checkout.p95 < CHECKOUT_P95_BUDGET_MS : true;
  const errorRatePass = rate5xx < MAX_5XX_RATE;
  const overallPass = catalogPass && checkoutPass && errorRatePass;

  const hints = [];
  if (!catalogPass && catalog) {
    hints.push(
      `Catalog/PDP p95 (${catalog.p95.toFixed(1)}ms >= ${CATALOG_P95_BUDGET_MS}ms): Check PostgreSQL GIN trigram indexes on \`products.title\`, verify Redis cache hit ratio for \`/products\` and \`/categories\`, and inspect slow queries with \`pg_stat_statements\`.`,
    );
  }
  if (!checkoutPass && checkout) {
    hints.push(
      `Checkout p95 (${checkout.p95.toFixed(1)}ms >= ${CHECKOUT_P95_BUDGET_MS}ms): Check \`SELECT ... FOR UPDATE\` lock wait time on hot-SKU \`product_variants\`, Prisma connection pool saturation (\`connection_limit\`), and transaction duration.`,
    );
  }
  if (!errorRatePass) {
    hints.push(
      `5xx error rate (${(rate5xx * 100).toFixed(2)}% >= ${(MAX_5XX_RATE * 100).toFixed(2)}%): Inspect API Sentry events, Pino \`requestId\` error logs, Postgres max_connections, and Redis availability.`,
    );
  }
  if (hints.length === 0) {
    hints.push("All configured PetShelf SLA budgets passed with headroom. No immediate bottlenecks detected.");
  }

  return {
    overallPass,
    catalogPass,
    checkoutPass,
    errorRatePass,
    totalRequests,
    reqRate,
    count4xx,
    count5xx,
    expected409,
    rate5xx,
    catalog,
    checkout,
    hints,
  };
}

function fmtMs(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(1)} ms` : "N/A";
}

export function renderMarkdownReport(analysis) {
  const verdict = analysis.overallPass ? "PASS" : "FAIL";
  const rows = [
    [
      "Catalog / PDP Latency",
      fmtMs(analysis.catalog?.p50),
      fmtMs(analysis.catalog?.p95),
      fmtMs(analysis.catalog?.p99),
      `< ${CATALOG_P95_BUDGET_MS} ms`,
      analysis.catalog ? (analysis.catalogPass ? "PASS" : "FAIL") : "SKIPPED",
    ],
    [
      "Checkout Contention Latency",
      fmtMs(analysis.checkout?.p50),
      fmtMs(analysis.checkout?.p95),
      fmtMs(analysis.checkout?.p99),
      `< ${CHECKOUT_P95_BUDGET_MS} ms`,
      analysis.checkout ? (analysis.checkoutPass ? "PASS" : "FAIL") : "SKIPPED",
    ],
  ];

  const lines = [
    `# k6 Load Test Summary Report — **${verdict}**`,
    "",
    `- **Total Requests:** ${Math.round(analysis.totalRequests)} (${analysis.reqRate.toFixed(1)} req/s)`,
    `- **HTTP 4xx Responses:** ${Math.round(analysis.count4xx)} (Expected \`409 Conflict\` stock depletion: ${Math.round(analysis.expected409)})`,
    `- **HTTP 5xx Errors:** ${Math.round(analysis.count5xx)} (${(analysis.rate5xx * 100).toFixed(2)}% — Budget: \`< ${(MAX_5XX_RATE * 100).toFixed(2)}%\`, **${analysis.errorRatePass ? "PASS" : "FAIL"}**)`,
    "",
    "## Latency Breakdown",
    "",
    "| Group | p50 | p95 | p99 | Budget (p95) | Status |",
    "| :--- | ---: | ---: | ---: | ---: | :--- |",
    ...rows.map((r) => `| ${r.join(" | ")} |`),
    "",
    "## Bottleneck Analysis & Actionable Hints",
    "",
    ...analysis.hints.map((h) => `- ${h}`),
    "",
  ];

  return lines.join("\n");
}

function main() {
  const inputPath = process.argv[2] ?? "tests/load/results/k6-summary.json";
  const raw = readFileSync(resolve(inputPath), "utf8");
  const parsed = JSON.parse(raw);
  const analysis = analyzeK6Summary(parsed);
  process.stdout.write(renderMarkdownReport(analysis));
  if (!analysis.overallPass) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
