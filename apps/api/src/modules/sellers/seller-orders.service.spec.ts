import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ForbiddenException } from "@nestjs/common";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import type { PaymentsService, SubOrderRefundInput } from "../payments/payments.service.js";
import { SellerOrdersService } from "./seller-orders.service.js";

const USER_ID = "40000000-0000-4000-8000-000000000002";
const SELLER_ID = "50000000-0000-4000-8000-000000000001";
const OTHER_SELLER_ID = "50000000-0000-4000-8000-000000000099";
const SUB_ORDER_ID = "b0000000-0000-4000-8000-000000000001";

const APPROVED_SELLER = { id: SELLER_ID, kycStatus: "APPROVED", isActive: true };

function makeSubOrder(status = "CONFIRMED", sellerId = SELLER_ID, paymentStatus = "PENDING") {
  return {
    id: SUB_ORDER_ID,
    subOrderNumber: "PS-SUB-001",
    sellerId,
    status,
    subtotalPaise: 479800n,
    commissionPaise: 47980n,
    sellerNetPaise: 431820n,
    courierName: null,
    trackingNumber: null,
    cancelledReason: null,
    deliveredAt: null,
    createdAt: new Date("2026-12-26T10:00:00.000Z"),
    order: {
      orderNumber: "PS-JPR-001",
      addressSnapshot: { recipientName: "Aarav", cityName: "Jaipur", pincode: "302021" },
      user: { email: "buyer@petshelf.in" },
      payments: [{ status: paymentStatus }],
    },
    items: [
      {
        id: "i1",
        variantId: "v1",
        productTitle: "Royal Canin Maxi",
        variantName: "3 kg",
        sku: "RC-3KG",
        quantity: 2,
        unitPricePaise: 239900n,
        lineTotalPaise: 479800n,
      },
    ],
  };
}

describe("SellerOrdersService", () => {
  it("blocks cross-seller GET and PATCH with 403 ForbiddenException", async () => {
    const prisma = {
      seller: { findUnique: async () => APPROVED_SELLER },
      subOrder: { findUnique: async () => makeSubOrder("CONFIRMED", OTHER_SELLER_ID) },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          $queryRaw: async () => [{ id: SUB_ORDER_ID }],
          subOrder: { findUnique: async () => makeSubOrder("CONFIRMED", OTHER_SELLER_ID) },
        }),
    } as unknown as PrismaService;

    const service = new SellerOrdersService(
      prisma,
      {} as AuditLogService,
      {} as QueueProducerService,
      {} as PaymentsService,
    );

    await assert.rejects(() => service.getSubOrder(USER_ID, SUB_ORDER_ID), ForbiddenException);
    await assert.rejects(
      () => service.updateSubOrderStatus(USER_ID, "SELLER", SUB_ORDER_ID, { status: "PACKED" }),
      ForbiddenException,
    );
  });

  it("restores variant stock under FOR UPDATE lock on unpaid CANCELLED, writes AuditLog, and enqueues notification", async () => {
    const restocked: Array<{ id: string; inc: number }> = [];
    const lockCalls: number[] = [];
    const auditActions: string[] = [];
    const notifications: Array<{ template: string; recipient: string }> = [];
    const existing = makeSubOrder("CONFIRMED", SELLER_ID, "PENDING");

    const prisma = {
      seller: { findUnique: async () => APPROVED_SELLER },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          $queryRaw: async () => {
            lockCalls.push(1);
            return [{ id: SUB_ORDER_ID }];
          },
          subOrder: {
            findUnique: async () => existing,
            update: async ({ data }: { data: Record<string, unknown> }) => ({
              ...existing,
              ...data,
            }),
          },
          productVariant: {
            update: async ({
              where,
              data,
            }: {
              where: { id: string };
              data: { stockQuantity: { increment: number } };
            }) => {
              restocked.push({ id: where.id, inc: data.stockQuantity.increment });
            },
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (entry: { action: string }) => {
        auditActions.push(entry.action);
      },
    } as unknown as AuditLogService;

    const queue = {
      enqueueNotification: async (p: { template: string; recipient: string }) => {
        notifications.push(p);
        return { queued: true, queue: "notifications" as const };
      },
    } as unknown as QueueProducerService;

    const service = new SellerOrdersService(prisma, auditLog, queue, {} as PaymentsService);
    const res = await service.updateSubOrderStatus(USER_ID, "SELLER", SUB_ORDER_ID, {
      status: "CANCELLED",
      cancellationReason: "Out of stock at Jaipur hub",
    });

    assert.equal(res.status, "CANCELLED");
    assert.equal(lockCalls.length, 2); // sub_order lock + product_variants lock
    assert.deepEqual(restocked, [{ id: "v1", inc: 2 }]);
    assert.deepEqual(auditActions, ["SUB_ORDER_STATUS_UPDATED"]);
    assert.deepEqual(notifications, [
      {
        channel: "EMAIL",
        recipient: "buyer@petshelf.in",
        template: "ORDER_CANCELLED",
        data: { subOrderNumber: "PS-SUB-001", orderNumber: "PS-JPR-001", status: "CANCELLED" },
      },
    ]);
  });

  it("routes prepaid CAPTURED seller cancellations through PaymentsService.refundSubOrder", async () => {
    const refundCalls: SubOrderRefundInput[] = [];
    const prisma = {
      seller: { findUnique: async () => APPROVED_SELLER },
      subOrder: {
        findUnique: async () => makeSubOrder("CANCELLED", SELLER_ID, "REFUNDED"),
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          $queryRaw: async () => [{ id: SUB_ORDER_ID }],
          subOrder: {
            findUnique: async () => makeSubOrder("CONFIRMED", SELLER_ID, "CAPTURED"),
          },
        }),
    } as unknown as PrismaService;

    const paymentsService = {
      refundSubOrder: async (input: SubOrderRefundInput) => {
        refundCalls.push(input);
      },
    } as unknown as PaymentsService;

    const queue = {
      enqueueNotification: async () => ({ queued: true, queue: "notifications" as const }),
    } as unknown as QueueProducerService;

    const service = new SellerOrdersService(prisma, {} as AuditLogService, queue, paymentsService);
    const res = await service.updateSubOrderStatus(USER_ID, "SELLER", SUB_ORDER_ID, {
      status: "CANCELLED",
      cancellationReason: "Damaged inventory at warehouse",
    });

    assert.equal(res.status, "CANCELLED");
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0]?.targetSubOrderStatus, "CANCELLED");
    assert.equal(refundCalls[0]?.restoreStock, true);
  });
});
