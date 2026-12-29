import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { ReturnsService } from "./returns.service.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";

interface MockSubOrder {
  id: string;
  subOrderNumber: string;
  status: string;
  deliveredAt: Date | null;
  order: {
    id: string;
    userId: string;
    user: { email: string; phone: string | null } | null;
  };
  items: Array<{
    id: string;
    variant: { product: { category: { slug: string } } };
  }>;
}

function createHarness(subOrder: MockSubOrder | null, queueThrows = false) {
  const statusUpdates: Array<{ where: { id: string }; data: { status: string } }> = [];
  const auditRecords: Array<Record<string, unknown>> = [];
  const notifications: Array<{
    payload: Record<string, unknown>;
    opts?: { jobId?: string } | undefined;
  }> = [];

  const tx = {
    subOrder: {
      findUnique: async () => subOrder,
      update: async (args: { where: { id: string }; data: { status: string } }) => {
        statusUpdates.push(args);
        return args;
      },
    },
  };

  const prisma = {
    $transaction: async <T>(fn: (client: typeof tx) => Promise<T>): Promise<T> => fn(tx),
  } as unknown as PrismaService;

  const auditLog = {
    record: async (entry: Record<string, unknown>) => {
      auditRecords.push(entry);
    },
  } as unknown as AuditLogService;

  const queueProducer = {
    enqueueNotification: async (payload: Record<string, unknown>, opts?: { jobId?: string }) => {
      if (queueThrows) {
        return false;
      }
      notifications.push({ payload, opts });
      return true;
    },
  } as unknown as QueueProducerService;

  const service = new ReturnsService(prisma, auditLog, queueProducer);
  return { service, statusUpdates, auditRecords, notifications };
}

function makeSubOrder(overrides?: Partial<MockSubOrder>): MockSubOrder {
  const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000);
  return {
    id: "11111111-1111-4111-8111-111111111111",
    subOrderNumber: "PS-JPR-2026-S1",
    status: "DELIVERED",
    deliveredAt: twelveHoursAgo,
    order: {
      id: "order-1",
      userId: "user-1",
      user: { email: "buyer@petshelf.in", phone: "+919876543210" },
    },
    items: [
      {
        id: "item-1",
        variant: { product: { category: { slug: "dog-dry-food" } } },
      },
    ],
    ...overrides,
  };
}

describe("ReturnsService", () => {
  it("accepts consumable pet food return within 48h with photo proof and enqueues notifications", async () => {
    const h = createHarness(makeSubOrder());
    const res = await h.service.requestReturn(
      "user-1",
      "CUSTOMER",
      "11111111-1111-4111-8111-111111111111",
      {
        reason: "Bag arrived torn open near the bottom seal.",
        photoUrls: ["https://cdn.petshelf.in/returns/torn-bag.webp"],
      },
      "127.0.0.1",
    );

    assert.deepEqual(res, {
      subOrderId: "11111111-1111-4111-8111-111111111111",
      subOrderNumber: "PS-JPR-2026-S1",
      status: "RETURN_REQUESTED",
      returnWindowDays: 2,
      isConsumable: true,
    });
    assert.equal(h.statusUpdates[0]?.data.status, "RETURN_REQUESTED");
    assert.equal(h.auditRecords[0]?.action, "SUB_ORDER_RETURN_REQUESTED");
    assert.equal(h.notifications.length, 2);
    assert.equal(h.notifications[0]?.payload.template, "RETURN_REQUESTED");
    assert.equal(
      h.notifications[0]?.opts?.jobId,
      "return-email:11111111-1111-4111-8111-111111111111",
    );
  });

  it("remains non-blocking when queueProducer fails open during outage", async () => {
    const h = createHarness(makeSubOrder(), true);
    const res = await h.service.requestReturn(
      "user-1",
      "CUSTOMER",
      "11111111-1111-4111-8111-111111111111",
      {
        reason: "Package arrived torn open near the seal.",
        photoUrls: ["https://cdn.petshelf.in/returns/torn-bag.webp"],
      },
    );
    assert.equal(res.status, "RETURN_REQUESTED");
    assert.equal(h.notifications.length, 0);
  });

  it("rejects consumable pet food return without photoUrls (400)", async () => {
    const h = createHarness(makeSubOrder());
    await assert.rejects(
      () =>
        h.service.requestReturn("user-1", "CUSTOMER", "11111111-1111-4111-8111-111111111111", {
          reason: "Bag seal looks damaged and stale.",
        }),
      BadRequestException,
    );
  });

  it("rejects expired return windows for consumables (48h) and accessories (7d)", async () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const hFood = createHarness(makeSubOrder({ deliveredAt: threeDaysAgo }));
    await assert.rejects(
      () =>
        hFood.service.requestReturn("user-1", "CUSTOMER", "11111111-1111-4111-8111-111111111111", {
          reason: "Expired kibble noticed too late.",
          photoUrls: ["https://cdn.petshelf.in/returns/exp.webp"],
        }),
      /RETURN_WINDOW_EXPIRED/,
    );

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const hToy = createHarness(
      makeSubOrder({
        deliveredAt: eightDaysAgo,
        items: [{ id: "item-2", variant: { product: { category: { slug: "dog-toys" } } } }],
      }),
    );
    await assert.rejects(
      () =>
        hToy.service.requestReturn("user-1", "CUSTOMER", "11111111-1111-4111-8111-111111111111", {
          reason: "Squeaker toy stopped working.",
        }),
      /RETURN_WINDOW_EXPIRED/,
    );
  });

  it("rejects non-DELIVERED sub-orders (400), duplicate requests (409), missing (404), and cross-user IDOR (403)", async () => {
    const missing = createHarness(null);
    await assert.rejects(
      () =>
        missing.service.requestReturn("user-1", "CUSTOMER", "missing-id", {
          reason: "Trying to return a missing sub-order.",
        }),
      NotFoundException,
    );

    const idor = createHarness(makeSubOrder());
    await assert.rejects(
      () =>
        idor.service.requestReturn(
          "attacker-2",
          "CUSTOMER",
          "11111111-1111-4111-8111-111111111111",
          {
            reason: "Trying to return another customer order.",
          },
        ),
      ForbiddenException,
    );

    const shipped = createHarness(makeSubOrder({ status: "SHIPPED", deliveredAt: null }));
    await assert.rejects(
      () =>
        shipped.service.requestReturn(
          "user-1",
          "CUSTOMER",
          "11111111-1111-4111-8111-111111111111",
          {
            reason: "Order has not been delivered yet.",
          },
        ),
      BadRequestException,
    );

    const dup = createHarness(makeSubOrder({ status: "RETURN_REQUESTED" }));
    await assert.rejects(
      () =>
        dup.service.requestReturn("user-1", "CUSTOMER", "11111111-1111-4111-8111-111111111111", {
          reason: "Duplicate return submission attempt.",
        }),
      ConflictException,
    );
  });

  it("allows admin to approve or reject a RETURN_REQUESTED sub-order", async () => {
    const h = createHarness(makeSubOrder({ status: "RETURN_REQUESTED" }));
    const approved = await h.service.decideReturn(
      "admin-1",
      "11111111-1111-4111-8111-111111111111",
      { status: "APPROVED", reason: "Photo proof verified" },
    );
    assert.deepEqual(approved, {
      id: "11111111-1111-4111-8111-111111111111",
      status: "RETURNED",
    });
    assert.equal(h.auditRecords[0]?.action, "RETURN_APPROVED");

    // Direct REFUNDED decision must be rejected so callers cannot bypass gateway/ledger reversal
    const hRefund = createHarness(makeSubOrder({ status: "RETURN_REQUESTED" }));
    await assert.rejects(
      () =>
        hRefund.service.decideReturn("admin-1", "11111111-1111-4111-8111-111111111111", {
          status: "REFUNDED",
        }),
      BadRequestException,
    );
  });
});
