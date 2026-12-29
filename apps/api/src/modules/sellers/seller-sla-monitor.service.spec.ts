import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SellerSlaMonitorService } from "./seller-sla-monitor.service.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { QueueProducerService } from "../../infra/queues/queue-producer.service.js";

describe("SellerSlaMonitorService", () => {
  it("detects overdue CONFIRMED sub-orders and enqueues deduplicated SELLER_SLA_REMINDER jobs", async () => {
    const capturedWhere: Array<Record<string, unknown>> = [];
    const notifications: Array<{
      payload: Record<string, unknown>;
      opts?: { jobId?: string } | undefined;
    }> = [];

    const thirtyHoursAgo = new Date(Date.now() - 30 * 60 * 60 * 1000);
    const prisma = {
      subOrder: {
        findMany: async (args: { where: Record<string, unknown> }) => {
          capturedWhere.push(args.where);
          return [
            {
              id: "sub-overdue-1",
              subOrderNumber: "PS-SUB-101",
              sellerId: "seller-1",
              createdAt: thirtyHoursAgo,
              seller: { id: "seller-1", user: { email: "jaipurpetworld@petshelf.in" } },
            },
            {
              id: "sub-no-email",
              subOrderNumber: "PS-SUB-102",
              sellerId: "seller-2",
              createdAt: thirtyHoursAgo,
              seller: { id: "seller-2", user: null },
            },
          ];
        },
      },
    } as unknown as PrismaService;

    const queueProducer = {
      enqueueNotification: async (payload: Record<string, unknown>, opts?: { jobId?: string }) => {
        notifications.push({ payload, opts });
      },
    } as unknown as QueueProducerService;

    const service = new SellerSlaMonitorService(prisma, queueProducer);
    const result = await service.scanOverdueConfirmedSubOrders(24);

    assert.equal(capturedWhere.length, 1);
    assert.equal(capturedWhere[0]?.status, "CONFIRMED");
    assert.deepEqual(result, {
      scanned: 2,
      alerted: 1,
      subOrderIds: ["sub-overdue-1", "sub-no-email"],
    });
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]?.payload.template, "SELLER_SLA_REMINDER");
    assert.equal(notifications[0]?.payload.recipient, "jaipurpetworld@petshelf.in");
    assert.equal(notifications[0]?.opts?.jobId, "sla-24h:sub-overdue-1");
  });

  it("returns zero counts when no sub-orders exceed the SLA cutoff", async () => {
    const prisma = {
      subOrder: {
        findMany: async () => [],
      },
    } as unknown as PrismaService;

    const queueProducer = {
      enqueueNotification: async () => {
        throw new Error("should not enqueue");
      },
    } as unknown as QueueProducerService;

    const service = new SellerSlaMonitorService(prisma, queueProducer);
    const result = await service.scanOverdueConfirmedSubOrders(24);

    assert.deepEqual(result, { scanned: 0, alerted: 0, subOrderIds: [] });
  });
});
