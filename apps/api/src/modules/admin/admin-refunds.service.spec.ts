import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import type { PaymentsService, SubOrderRefundInput } from "../payments/payments.service.js";
import { AdminRefundsService } from "./admin-refunds.service.js";

describe("AdminRefundsService", () => {
  it("delegates full refund to PaymentsService.refundSubOrder, returns string paise, and enqueues EMAIL + WHATSAPP notifications", async () => {
    const capturedInputs: SubOrderRefundInput[] = [];
    const notifications: Array<{ payload: unknown; opts?: { jobId?: string } | undefined }> = [];

    const paymentsService = {
      refundSubOrder: async (input: SubOrderRefundInput) => {
        capturedInputs.push(input);
        return {
          subOrderId: input.subOrderId,
          subOrderNumber: "PS-2026-SUB-001",
          orderId: "22222222-2222-4222-8222-222222222222",
          refundAmountPaise: 105050n,
          gatewayRefundId: "rfnd_rzp_real_001",
          subOrderStatus: "REFUNDED" as const,
          paymentStatus: "REFUNDED" as const,
          stockRestored: true,
          buyerEmail: "buyer@petshelf.in",
          buyerPhone: "+919876543210",
        };
      },
    } as unknown as PaymentsService;

    const queueProducer = {
      enqueueNotification: async (payload: unknown, opts?: { jobId?: string }) => {
        notifications.push({ payload, opts });
      },
    } as unknown as QueueProducerService;

    const service = new AdminRefundsService(paymentsService, queueProducer);
    const res = await service.refundSubOrder(
      "admin-1",
      "11111111-1111-4111-8111-111111111111",
      { reason: "Damaged seal on delivery", restoreStock: true },
      "127.0.0.1",
    );

    assert.deepEqual(res, {
      subOrderId: "11111111-1111-4111-8111-111111111111",
      refundAmountPaise: "105050",
      gatewayRefundId: "rfnd_rzp_real_001",
      status: "REFUNDED",
      paymentStatus: "REFUNDED",
      stockRestored: true,
    });
    assert.equal(capturedInputs[0]?.actorRole, "ADMIN");
    assert.equal(capturedInputs[0]?.targetSubOrderStatus, "REFUNDED");
    assert.equal(notifications.length, 2);
    assert.deepEqual(
      notifications.map((n) => n.opts?.jobId),
      [
        "refund-email:11111111-1111-4111-8111-111111111111",
        "refund-wa:11111111-1111-4111-8111-111111111111",
      ],
    );
    assert.equal(
      (notifications[0]?.payload as { data: { amountINR: string } }).data.amountINR,
      "1050.50",
    );
  });

  it("passes BigInt partial refund amount and propagates PARTIALLY_REFUNDED status", async () => {
    let seenAmount: bigint | undefined;
    const notifications: unknown[] = [];

    const paymentsService = {
      refundSubOrder: async (input: SubOrderRefundInput) => {
        seenAmount = input.amountPaise;
        return {
          subOrderId: input.subOrderId,
          subOrderNumber: "PS-2026-SUB-001",
          orderId: "22222222-2222-4222-8222-222222222222",
          refundAmountPaise: 25005n,
          gatewayRefundId: "rfnd_rzp_partial_001",
          subOrderStatus: "REFUNDED" as const,
          paymentStatus: "PARTIALLY_REFUNDED" as const,
          stockRestored: false,
          buyerEmail: "buyer@petshelf.in",
          buyerPhone: null,
        };
      },
    } as unknown as PaymentsService;

    const queueProducer = {
      enqueueNotification: async (payload: unknown) => {
        notifications.push(payload);
      },
    } as unknown as QueueProducerService;

    const service = new AdminRefundsService(paymentsService, queueProducer);
    const res = await service.refundSubOrder("admin-1", "11111111-1111-4111-8111-111111111111", {
      reason: "Missing treat pouch",
      amountPaise: 25005,
      restoreStock: false,
    });

    assert.equal(seenAmount, 25005n);
    assert.equal(res.refundAmountPaise, "25005");
    assert.equal(res.paymentStatus, "PARTIALLY_REFUNDED");
    assert.equal(notifications.length, 1);
  });
});
