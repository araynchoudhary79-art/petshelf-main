import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { ResendEmailService, RetryableEmailError } from "./resend-email.service.js";
import { renderEmailTemplate } from "./templates/email-templates.js";

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.RESEND_API_KEY;
const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = originalApiKey;
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
});

describe("ResendEmailService", () => {
  it("renders all 4 Phase 1 email templates and escapes HTML", () => {
    assert.match(renderEmailTemplate("WELCOME", { fullName: "<Aarav>" }).html, /&lt;Aarav&gt;/);
    assert.match(
      renderEmailTemplate("PASSWORD_RESET", { resetUrl: "https://petshelf.in/reset?t=1" }).text,
      /reset\?t=1/,
    );
    assert.match(
      renderEmailTemplate("SELLER_KYC_APPROVED", { businessName: "Jaipur Pet World" }).subject,
      /approved/i,
    );
    assert.match(
      renderEmailTemplate("SELLER_KYC_REJECTED", {
        businessName: "Jaipur Pet World",
        reason: "PAN mismatch",
      }).text,
      /PAN mismatch/,
    );
    const lowStock = renderEmailTemplate("SELLER_LOW_STOCK_ALERT", {
      productTitle: "Royal <Canin>",
      variantName: "3 kg Pack",
      sku: "RC-3KG",
      stockQuantity: 0,
      lowStockThreshold: 5,
    });
    assert.match(lowStock.subject, /Out of stock/i);
    assert.match(lowStock.html, /Royal &lt;Canin&gt;/);
    assert.match(lowStock.text, /0 units — Out of Stock/);

    const refund = renderEmailTemplate("REFUND_PROCESSED", {
      subOrderNumber: "PS-SUB-001",
      amountINR: "1050.00",
      reason: "<Damaged> item",
    });
    assert.match(refund.subject, /Refund processed/i);
    assert.match(refund.html, /&lt;Damaged&gt;/);
    assert.match(refund.text, /1050\.00/);

    const sla = renderEmailTemplate("SELLER_SLA_REMINDER", {
      subOrderNumber: "PS-SUB-002",
      hoursOverdue: 30,
    });
    assert.match(sla.subject, /awaiting packing/i);
    assert.match(sla.text, /30/);

    const returnReq = renderEmailTemplate("RETURN_REQUESTED", {
      subOrderNumber: "PS-SUB-003",
      reason: "<Broken> seal",
      returnWindowDays: 2,
    });
    assert.match(returnReq.subject, /Return request received/i);
    assert.match(returnReq.html, /&lt;Broken&gt;/);
    assert.match(returnReq.text, /2 days/);
  });

  it("uses dry-run fallback when RESEND_API_KEY is absent in non-production", async () => {
    delete process.env.RESEND_API_KEY;
    process.env.NODE_ENV = "test";
    const service = new ResendEmailService();
    const res = await service.sendTemplatedEmail({
      to: "buyer@petshelf.in",
      template: "WELCOME",
      data: { fullName: "Aarav" },
    });
    assert.deepEqual(res, { id: "dry-run", dryRun: true });
  });

  it("formats live Resend API payload and throws RetryableEmailError on 5xx", async () => {
    process.env.RESEND_API_KEY = "re_live_test_key";
    let sentBody: unknown;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: "email-123" }), { status: 200 });
    }) as typeof fetch;

    const service = new ResendEmailService();
    const ok = await service.sendTemplatedEmail({
      to: "seller@petshelf.in",
      template: "SELLER_KYC_APPROVED",
      data: { businessName: "Pink City Paws" },
    });
    assert.deepEqual(ok, { id: "email-123", dryRun: false });
    assert.deepEqual((sentBody as { to: string[] }).to, ["seller@petshelf.in"]);

    globalThis.fetch = (async () => new Response("rate limited", { status: 503 })) as typeof fetch;
    await assert.rejects(
      () =>
        service.sendTemplatedEmail({
          to: "seller@petshelf.in",
          template: "SELLER_KYC_APPROVED",
          data: { businessName: "Pink City Paws" },
        }),
      RetryableEmailError,
    );
  });
});
