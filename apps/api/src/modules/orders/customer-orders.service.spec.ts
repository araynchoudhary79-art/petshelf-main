import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import type { PaymentsService, SubOrderRefundInput } from "../payments/payments.service.js";
import { CustomerOrdersService } from "./customer-orders.service.js";

const USER_ID = "40000000-0000-4000-8000-000000000005";
const OTHER_USER_ID = "40000000-0000-4000-8000-000000000099";
const ORDER_ID = "a0000000-0000-4000-8000-000000000001";

function makeOrder(subOrderStatus = "CONFIRMED", ownerId = USER_ID, paymentStatus = "CAPTURED") {
  return {
    id: ORDER_ID,
    userId: ownerId,
    orderNumber: "PS-JPR-001",
    status: "CONFIRMED",
    subtotalPaise: 479800n,
    discountPaise: 0n,
    deliveryFeePaise: 4000n,
    totalPaise: 483800n,
    addressSnapshot: { recipientName: "Aarav", cityName: "Jaipur", pincode: "302021" },
    createdAt: new Date("2026-12-26T10:00:00.000Z"),
    user: { email: "buyer@petshelf.in" },
    payments: [{ status: paymentStatus, provider: "RAZORPAY", amountPaise: 483800n }],
    subOrders: [
      {
        id: "b0000000-0000-4000-8000-000000000001",
        subOrderNumber: "PS-SUB-001",
        sellerId: "s1",
        status: subOrderStatus,
        subtotalPaise: 479800n,
        deliveryFeePaise: 4000n,
        commissionPaise: 47980n,
        sellerNetPaise: 431820n,
        courierName: subOrderStatus === "SHIPPED" ? "Delhivery" : null,
        trackingNumber: subOrderStatus === "SHIPPED" ? "AWB123" : null,
        deliveredAt: null,
        cancelledReason: null,
        seller: { businessName: "Jaipur Pet World" },
        items: [
          {
            id: "i1",
            variantId: "v-b",
            productTitle: "Cat Food",
            variantName: "1 kg",
            sku: "CF-1",
            quantity: 1,
            unitPricePaise: 100000n,
            lineTotalPaise: 100000n,
          },
          {
            id: "i2",
            variantId: "v-a",
            productTitle: "Dog Food",
            variantName: "3 kg",
            sku: "DF-3",
            quantity: 2,
            unitPricePaise: 189900n,
            lineTotalPaise: 379800n,
          },
        ],
      },
    ],
  };
}

describe("CustomerOrdersService", () => {
  it("blocks cross-user order access with 403 ForbiddenException", async () => {
    const prisma = {
      order: { findUnique: async () => makeOrder("CONFIRMED", OTHER_USER_ID) },
    } as unknown as PrismaService;
    const service = new CustomerOrdersService(
      prisma,
      {} as AuditLogService,
      {} as QueueProducerService,
      {} as PaymentsService,
    );
    await assert.rejects(() => service.getOrder(USER_ID, ORDER_ID), ForbiddenException);
  });

  it("cancels unpaid unshipped sub-order under FOR UPDATE locks, restores stock sorted by variantId, and writes AuditLog", async () => {
    const restockedOrder: string[] = [];
    const lockCalls: number[] = [];
    const auditActions: string[] = [];
    const notifications: string[] = [];

    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          $queryRaw: async () => {
            lockCalls.push(1);
            return [{ id: "b0000000-0000-4000-8000-000000000001", status: "CONFIRMED" }];
          },
          order: {
            findUnique: async () => makeOrder("CONFIRMED", USER_ID, "PENDING"),
            update: async () => undefined,
          },
          subOrder: { update: async () => undefined },
          productVariant: {
            update: async ({ where }: { where: { id: string } }) => {
              restockedOrder.push(where.id);
            },
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (e: { action: string }) => {
        auditActions.push(e.action);
      },
    } as unknown as AuditLogService;

    const queue = {
      enqueueNotification: async (p: { template: string }) => {
        notifications.push(p.template);
        return { queued: true, queue: "notifications" as const };
      },
    } as unknown as QueueProducerService;

    const service = new CustomerOrdersService(prisma, auditLog, queue, {} as PaymentsService);
    const res = await service.cancelOrder(USER_ID, "CUSTOMER", ORDER_ID, {
      reason: "Changed mind",
    });

    assert.equal(res.status, "CANCELLED");
    assert.equal(lockCalls.length, 3); // order lock + sub_orders lock + product_variants lock
    assert.deepEqual(restockedOrder, ["v-a", "v-b"]);
    assert.deepEqual(auditActions, ["CUSTOMER_ORDER_CANCELLED"]);
    assert.deepEqual(notifications, ["ORDER_CANCELLED"]);
  });

  it("routes prepaid CAPTURED cancellations through PaymentsService.refundSubOrder", async () => {
    const refundCalls: SubOrderRefundInput[] = [];
    const notifications: string[] = [];

    const prisma = {
      order: {
        findUnique: async () => makeOrder("CANCELLED", USER_ID, "REFUNDED"),
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          $queryRaw: async () => [
            { id: "b0000000-0000-4000-8000-000000000001", status: "CONFIRMED" },
          ],
          order: {
            findUnique: async () => makeOrder("CONFIRMED", USER_ID, "CAPTURED"),
          },
        }),
    } as unknown as PrismaService;

    const paymentsService = {
      refundSubOrder: async (input: SubOrderRefundInput) => {
        refundCalls.push(input);
      },
    } as unknown as PaymentsService;

    const queue = {
      enqueueNotification: async (p: { template: string }) => {
        notifications.push(p.template);
        return { queued: true, queue: "notifications" as const };
      },
    } as unknown as QueueProducerService;

    const service = new CustomerOrdersService(
      prisma,
      {} as AuditLogService,
      queue,
      paymentsService,
    );
    const res = await service.cancelOrder(USER_ID, "CUSTOMER", ORDER_ID, {
      reason: "Ordered wrong size",
    });

    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0]?.targetSubOrderStatus, "CANCELLED");
    assert.equal(refundCalls[0]?.restoreStock, true);
    assert.equal(res.payment?.status, "REFUNDED");
    assert.deepEqual(notifications, ["ORDER_CANCELLED"]);
  });

  it("rejects cancellation of SHIPPED or DELIVERED sub-orders with 409 ConflictException", async () => {
    for (const status of ["SHIPPED", "DELIVERED"]) {
      const prisma = {
        $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
          fn({
            $queryRaw: async () => [{ id: "b0000000-0000-4000-8000-000000000001", status }],
            order: { findUnique: async () => makeOrder(status) },
          }),
      } as unknown as PrismaService;

      const service = new CustomerOrdersService(
        prisma,
        {} as AuditLogService,
        {} as QueueProducerService,
        {} as PaymentsService,
      );
      await assert.rejects(
        () => service.cancelOrder(USER_ID, "CUSTOMER", ORDER_ID, { reason: "Too late" }),
        ConflictException,
      );
    }
  });
});
