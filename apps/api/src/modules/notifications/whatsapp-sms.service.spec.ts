import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { renderEmailTemplate, renderWhatsAppText } from "./templates/email-templates.js";
import { RetryableWhatsAppError, WhatsAppSmsService } from "./whatsapp-sms.service.js";

const originalFetch = globalThis.fetch;
const origUrl = process.env.WHATSAPP_PROVIDER_URL;
const origKey = process.env.WHATSAPP_API_KEY;
const origEnv = process.env.NODE_ENV;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (origUrl === undefined) delete process.env.WHATSAPP_PROVIDER_URL;
  else process.env.WHATSAPP_PROVIDER_URL = origUrl;
  if (origKey === undefined) delete process.env.WHATSAPP_API_KEY;
  else process.env.WHATSAPP_API_KEY = origKey;
  if (origEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = origEnv;
});

describe("WhatsAppSmsService & Order Templates", () => {
  it("renders all 5 order lifecycle email and WhatsApp templates", () => {
    assert.match(renderEmailTemplate("ORDER_CONFIRMED", { orderNumber: "PS-1" }).subject, /PS-1/);
    assert.match(
      renderEmailTemplate("ORDER_PACKED", { subOrderNumber: "PS-SUB-1" }).text,
      /packed/i,
    );
    assert.match(
      renderWhatsAppText("ORDER_SHIPPED", {
        subOrderNumber: "PS-SUB-1",
        courierName: "Delhivery",
        trackingNumber: "AWB999",
      }),
      /AWB999/,
    );
    assert.match(
      renderEmailTemplate("ORDER_DELIVERED", { subOrderNumber: "PS-SUB-1" }).text,
      /review/i,
    );
    assert.match(
      renderEmailTemplate("ORDER_CANCELLED", {
        orderNumber: "PS-1",
        reason: "Out of stock",
        isPrepaid: true,
      }).text,
      /refund/i,
    );
  });

  it("uses dry-run fallback when credentials are unset and throws RetryableWhatsAppError on 5xx", async () => {
    delete process.env.WHATSAPP_PROVIDER_URL;
    delete process.env.WHATSAPP_API_KEY;
    process.env.NODE_ENV = "test";
    const service = new WhatsAppSmsService();
    const dry = await service.sendMessage({
      channel: "WHATSAPP",
      to: "+919829000005",
      template: "ORDER_CONFIRMED",
      data: { orderNumber: "PS-1" },
    });
    assert.deepEqual(dry, { id: "dry-run", dryRun: true });

    process.env.WHATSAPP_PROVIDER_URL = "https://api.msg91.example/send";
    process.env.WHATSAPP_API_KEY = "wa_live_key";
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ id: "wa-1" }), { status: 200 })) as typeof fetch;
    const live = await service.sendMessage({
      channel: "SMS",
      to: "+919829000005",
      template: "ORDER_SHIPPED",
      data: { subOrderNumber: "PS-SUB-1", courierName: "Delhivery", trackingNumber: "AWB1" },
    });
    assert.deepEqual(live, { id: "wa-1", dryRun: false });

    globalThis.fetch = (async () => new Response("unavailable", { status: 502 })) as typeof fetch;
    await assert.rejects(
      () =>
        service.sendMessage({
          channel: "WHATSAPP",
          to: "+919829000005",
          template: "ORDER_CONFIRMED",
          data: { orderNumber: "PS-1" },
        }),
      RetryableWhatsAppError,
    );
  });
});
