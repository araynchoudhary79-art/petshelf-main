import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeK6Summary, renderMarkdownReport } from "./parse-k6-summary.mjs";

describe("parse-k6-summary", () => {
  it("passes when catalog p95 < 300ms, checkout p95 < 600ms, and 5xx rate < 1%", () => {
    const analysis = analyzeK6Summary({
      metrics: {
        http_reqs: { values: { count: 2000, rate: 45.2 } },
        "http_req_duration{group:catalog_pdp}": {
          values: { med: 65, "p(95)": 195, "p(99)": 260 },
        },
        "http_req_duration{group:checkout}": {
          values: { med: 140, "p(95)": 410, "p(99)": 520 },
        },
        server_5xx_rate: { values: { rate: 0 } },
        http_4xx_responses: { values: { count: 19 } },
        checkout_expected_409_conflicts: { values: { count: 19 } },
        http_5xx_errors: { values: { count: 0 } },
      },
    });

    assert.equal(analysis.overallPass, true);
    assert.equal(analysis.catalogPass, true);
    assert.equal(analysis.checkoutPass, true);
    assert.equal(analysis.errorRatePass, true);

    const md = renderMarkdownReport(analysis);
    assert.match(md, /\*\*PASS\*\*/);
    assert.match(md, /195\.0 ms/);
    assert.match(md, /410\.0 ms/);
  });

  it("fails when catalog p95 exceeds 300ms and emits GIN/Redis hint", () => {
    const analysis = analyzeK6Summary({
      metrics: {
        http_reqs: { values: { count: 1000, rate: 25 } },
        "http_req_duration{group:catalog_pdp}": {
          values: { med: 180, "p(95)": 340, "p(99)": 490 },
        },
        server_5xx_rate: { values: { rate: 0 } },
      },
    });

    assert.equal(analysis.overallPass, false);
    assert.equal(analysis.catalogPass, false);
    assert.match(renderMarkdownReport(analysis), /GIN trigram indexes/);
  });

  it("fails when checkout p95 exceeds 600ms and emits lock-wait/pool hint", () => {
    const analysis = analyzeK6Summary({
      metrics: {
        http_reqs: { values: { count: 500, rate: 12 } },
        "http_req_duration{group:checkout}": {
          values: { med: 320, "p(95)": 780, "p(99)": 990 },
        },
        server_5xx_rate: { values: { rate: 0 } },
      },
    });

    assert.equal(analysis.overallPass, false);
    assert.equal(analysis.checkoutPass, false);
    assert.match(renderMarkdownReport(analysis), /FOR UPDATE/);
  });

  it("fails on 5xx error rate spike >= 1%", () => {
    const analysis = analyzeK6Summary({
      metrics: {
        http_reqs: { values: { count: 100, rate: 10 } },
        http_5xx_errors: { values: { count: 5 } },
        server_5xx_rate: { values: { rate: 0.05 } },
      },
    });

    assert.equal(analysis.overallPass, false);
    assert.equal(analysis.errorRatePass, false);
    assert.match(renderMarkdownReport(analysis), /5xx error rate/);
  });

  it("throws on malformed summary JSON without metrics", () => {
    assert.throws(() => analyzeK6Summary({}), /missing top-level 'metrics' object/);
    assert.throws(() => analyzeK6Summary(null), /missing top-level 'metrics' object/);
  });
});
