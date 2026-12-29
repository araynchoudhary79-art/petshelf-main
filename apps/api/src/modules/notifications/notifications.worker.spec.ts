import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EnvConfigService } from "../../config/env-config.service.js";
import { NotificationsWorker } from "./notifications.worker.js";
import { RetryableEmailError, type ResendEmailService } from "./resend-email.service.js";
import { RetryableWhatsAppError, type WhatsAppSmsService } from "./whatsapp-sms.service.js";

describe("NotificationsWorker", () => {
  it("dispatches EMAIL to ResendEmailService and WHATSAPP/SMS to WhatsAppSmsService", async () => {
    const emailSent: Array<{ to: string; template: string }> = [];
    const waSent: Array<{ channel: string; to: string; template: string }> = [];

    const emailService = {
      sendTemplatedEmail: async (input: { to: string; template: string }) => {
        emailSent.push(input);
        return { id: "dry-run", dryRun: true };
      },
    } as unknown as ResendEmailService;

    const waService = {
      sendMessage: async (input: { channel: string; to: string; template: string }) => {
        waSent.push(input);
        return { id: "dry-run", dryRun: true };
      },
    } as unknown as WhatsAppSmsService;

    const worker = new NotificationsWorker(
      { redisUrl: "redis://localhost:6379" } as unknown as EnvConfigService,
      emailService,
      waService,
    );

    const r1 = await worker.processJob({
      channel: "EMAIL",
      recipient: "seller@petshelf.in",
      template: "SELLER_KYC_APPROVED",
      data: { businessName: "Jaipur Pet World" },
    });
    const r2 = await worker.processJob({
      channel: "WHATSAPP",
      recipient: "+919829000005",
      template: "ORDER_SHIPPED",
      data: { subOrderNumber: "PS-SUB-1", courierName: "Delhivery", trackingNumber: "AWB1" },
    });

    assert.deepEqual(r1, { handled: true, dryRun: true });
    assert.deepEqual(r2, { handled: true, dryRun: true });
    assert.equal(emailSent.length, 1);
    assert.equal(waSent.length, 1);
    await worker.onModuleDestroy();
  });

  it("does not start background Redis worker when ENABLE_QUEUE_WORKERS is not true", async () => {
    delete process.env.ENABLE_QUEUE_WORKERS;
    const worker = new NotificationsWorker(
      { redisUrl: "redis://localhost:6379" } as unknown as EnvConfigService,
      {} as ResendEmailService,
      {} as WhatsAppSmsService,
    );
    worker.onModuleInit();
    await worker.onModuleDestroy();
  });

  it("rethrows RetryableEmailError and RetryableWhatsAppError on 5xx outages so BullMQ retries with backoff", async () => {
    const emailService = {
      sendTemplatedEmail: async () => {
        throw new RetryableEmailError("Resend 503 Service Unavailable", 503);
      },
    } as unknown as ResendEmailService;

    const waService = {
      sendMessage: async () => {
        throw new RetryableWhatsAppError("WhatsApp 502 Bad Gateway", 502);
      },
    } as unknown as WhatsAppSmsService;

    const worker = new NotificationsWorker(
      { redisUrl: "redis://localhost:6379" } as unknown as EnvConfigService,
      emailService,
      waService,
    );

    await assert.rejects(
      () =>
        worker.processJob({
          channel: "EMAIL",
          recipient: "buyer@petshelf.in",
          template: "RETURN_REQUESTED",
          data: { subOrderNumber: "PS-SUB-1", reason: "Damaged bag" },
        }),
      RetryableEmailError,
    );

    await assert.rejects(
      () =>
        worker.processJob({
          channel: "WHATSAPP",
          recipient: "+919829000005",
          template: "RETURN_REQUESTED",
          data: { subOrderNumber: "PS-SUB-1", reason: "Damaged bag" },
        }),
      RetryableWhatsAppError,
    );

    await worker.onModuleDestroy();
  });
});
