import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaService } from "../../infra/prisma.service.js";
import { AdminAuditFraudService } from "./admin-audit-fraud.service.js";

describe("AdminAuditFraudService", () => {
  it("lists paginated audit logs with actorRole, entityType, action, and date range filters", async () => {
    let capturedWhere: Record<string, unknown> = {};
    const now = new Date("2026-12-27T10:00:00.000Z");

    const prisma = {
      auditLog: {
        count: async ({ where }: { where: Record<string, unknown> }) => {
          capturedWhere = where;
          return 1;
        },
        findMany: async () => [
          {
            id: "aud-1",
            action: "SELLER_KYC_UPDATED",
            actorId: "11111111-1111-4111-8111-111111111111",
            actorRole: "ADMIN",
            entityType: "SELLER",
            entityId: "sel-1",
            metadata: { newStatus: "APPROVED" },
            ipAddress: "127.0.0.1",
            createdAt: now,
          },
        ],
      },
    } as unknown as PrismaService;

    const service = new AdminAuditFraudService(prisma);
    const res = await service.listAuditLogs({
      actorRole: "ADMIN",
      entityType: "SELLER",
      action: "SELLER_KYC_UPDATED",
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-31T23:59:59.000Z",
      page: 1,
      limit: 20,
    });

    assert.equal(res.meta.total, 1);
    assert.equal(res.meta.totalPages, 1);
    assert.equal(res.data[0]?.action, "SELLER_KYC_UPDATED");
    assert.equal(capturedWhere.actorRole, "ADMIN");
    assert.equal(capturedWhere.entityType, "SELLER");
    assert.equal(capturedWhere.action, "SELLER_KYC_UPDATED");
    assert.ok(capturedWhere.createdAt);
  });

  it("flags high-refund sellers (>15%), high-cancellation sellers (>20%), and customer order bursts while ignoring low-volume sellers (<3)", async () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    const prisma = {
      subOrder: {
        findMany: async () => [
          // High-refund seller: 1/4 = 25% > 15%
          { sellerId: "s-ref", status: "REFUNDED", seller: { businessName: "Refund Shop" } },
          { sellerId: "s-ref", status: "DELIVERED", seller: { businessName: "Refund Shop" } },
          { sellerId: "s-ref", status: "DELIVERED", seller: { businessName: "Refund Shop" } },
          { sellerId: "s-ref", status: "DELIVERED", seller: { businessName: "Refund Shop" } },
          // High-cancel seller: 1/4 = 25% > 20%
          { sellerId: "s-can", status: "CANCELLED", seller: { businessName: "Cancel Shop" } },
          { sellerId: "s-can", status: "DELIVERED", seller: { businessName: "Cancel Shop" } },
          { sellerId: "s-can", status: "DELIVERED", seller: { businessName: "Cancel Shop" } },
          { sellerId: "s-can", status: "DELIVERED", seller: { businessName: "Cancel Shop" } },
          // Low-volume seller: 2/2 refunded, MUST be ignored (< 3 sub-orders)
          { sellerId: "s-low", status: "REFUNDED", seller: { businessName: "Tiny Shop" } },
          { sellerId: "s-low", status: "REFUNDED", seller: { businessName: "Tiny Shop" } },
        ],
      },
      order: {
        findMany: async () => [
          // 5 orders within 20 minutes
          { userId: "u-burst", createdAt: new Date(now.getTime() - 20 * 60_000) },
          { userId: "u-burst", createdAt: new Date(now.getTime() - 15 * 60_000) },
          { userId: "u-burst", createdAt: new Date(now.getTime() - 10 * 60_000) },
          { userId: "u-burst", createdAt: new Date(now.getTime() - 5 * 60_000) },
          { userId: "u-burst", createdAt: new Date(now.getTime() - 1 * 60_000) },
          // Normal user: 2 orders
          { userId: "u-ok", createdAt: new Date(now.getTime() - 30 * 60_000) },
          { userId: "u-ok", createdAt: new Date(now.getTime() - 2 * 60_000) },
        ],
      },
    } as unknown as PrismaService;

    const service = new AdminAuditFraudService(prisma);
    const alerts = await service.getFraudAlerts({ windowDays: 30 }, now);

    assert.equal(alerts.length, 3);
    assert.ok(alerts.some((a) => a.type === "HIGH_REFUND_SELLER" && a.entityId === "s-ref"));
    assert.ok(alerts.some((a) => a.type === "HIGH_CANCELLATION_SELLER" && a.entityId === "s-can"));
    assert.ok(alerts.some((a) => a.type === "ABNORMAL_ORDER_BURST" && a.entityId === "u-burst"));
    assert.ok(!alerts.some((a) => a.entityId === "s-low"));
    assert.ok(!alerts.some((a) => a.entityId === "u-ok"));
  });
});
