import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConflictException, NotFoundException } from "@nestjs/common";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import { AdminGeographyService } from "./admin-geography.service.js";
import { AdminOpsService } from "./admin-ops.service.js";

describe("AdminGeographyService", () => {
  it("persists city and pincode and writes immutable AuditLog entries", async () => {
    const audits: Array<Record<string, unknown>> = [];
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          city: {
            create: async ({ data }: { data: Record<string, unknown> }) => ({
              id: "city-1",
              ...data,
            }),
          },
          serviceablePincode: {
            create: async ({ data }: { data: Record<string, unknown> }) => ({
              id: "pin-1",
              ...data,
            }),
          },
        }),
      city: {
        findUnique: async () => ({ id: "city-1" }),
      },
    } as unknown as PrismaService;

    const auditLog = {
      record: async (entry: Record<string, unknown>) => {
        audits.push(entry);
      },
    } as unknown as AuditLogService;

    const service = new AdminGeographyService(prisma, auditLog);

    const city = await service.createCity(
      "admin-1",
      { name: "Jodhpur", state: "Rajasthan", slug: "jodhpur", isActive: true },
      "203.0.113.1",
    );
    assert.equal(city.id, "city-1");
    assert.equal(audits[0]?.action, "ADMIN_CITY_CREATED");

    const pin = await service.createPincode(
      "admin-1",
      {
        pincode: "342001",
        cityId: "city-1",
        zoneName: "Ratanada",
        isActive: true,
        codEnabled: true,
      },
      "203.0.113.1",
    );
    assert.equal(pin.pincode, "342001");
    assert.equal(audits[1]?.action, "ADMIN_PINCODE_CREATED");
  });

  it("maps duplicate slug/pincode to 409 and unknown cityId to 404", async () => {
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          city: {
            create: async () => {
              throw { code: "P2002" };
            },
          },
        }),
      city: {
        findUnique: async () => null,
      },
    } as unknown as PrismaService;
    const auditLog = { record: async () => undefined } as unknown as AuditLogService;

    const service = new AdminGeographyService(prisma, auditLog);

    await assert.rejects(
      () =>
        service.createCity(
          "admin-1",
          { name: "Jaipur", state: "Rajasthan", slug: "jaipur", isActive: true },
          null,
        ),
      (err: unknown) => err instanceof ConflictException,
    );

    await assert.rejects(
      () =>
        service.createPincode(
          "admin-1",
          {
            pincode: "342001",
            cityId: "00000000-0000-4000-8000-000000000000",
            zoneName: "Missing",
            isActive: true,
            codEnabled: false,
          },
          null,
        ),
      (err: unknown) => err instanceof NotFoundException,
    );
  });
});

describe("AdminOpsService", () => {
  it("computes overview, analytics (pure BigInt paise), orders, audit logs, and fraud alerts", async () => {
    let rawCall = 0;
    const now = new Date("2026-12-27T06:00:00.000Z");

    const prisma = {
      user: {
        count: async () => 42,
        findMany: async () => [
          {
            id: "u-locked",
            failedLoginAttempts: 5,
            lockedUntil: new Date("2026-12-27T06:15:00.000Z"),
            updatedAt: now,
          },
        ],
      },
      seller: {
        count: async () => 3,
      },
      product: {
        count: async () => 2,
      },
      order: {
        count: async () => 10,
        groupBy: async () => [{ status: "CONFIRMED", _count: { _all: 8 } }],
        findMany: async () => [
          {
            id: "ord-1",
            orderNumber: "PS-2026-0001",
            userId: "u-1",
            cityId: "c-1",
            city: { name: "Jaipur" },
            status: "CONFIRMED",
            subtotalPaise: 100001n,
            deliveryFeePaise: 4900n,
            discountPaise: 0n,
            totalPaise: 104901n,
            createdAt: now,
            subOrders: [
              {
                id: "so-1",
                subOrderNumber: "SUB-1",
                sellerId: "s-1",
                seller: { businessName: "Jaipur Pets" },
                status: "CONFIRMED",
                subtotalPaise: 100001n,
                deliveryFeePaise: 4900n,
                commissionPaise: 10000n,
                sellerNetPaise: 90001n,
              },
            ],
          },
        ],
      },
      subOrder: {
        count: async ({ where }: { where?: { status?: unknown } } = {}) => (where ? 1 : 20),
      },
      auditLog: {
        count: async () => 1,
        findMany: async () => [
          {
            id: "aud-1",
            action: "ADMIN_CITY_CREATED",
            actorId: "admin-1",
            actorRole: "ADMIN",
            entityType: "CITY",
            entityId: "c-1",
            metadata: { slug: "jaipur" },
            ipAddress: "127.0.0.1",
            createdAt: now,
          },
        ],
      },
      webhookEvent: {
        findMany: async () => [],
      },
      $queryRaw: async () => {
        rawCall++;
        if (rawCall === 1) return [{ gmv_paise: 104901n }];
        if (rawCall === 2) return [{ gmv_paise: 104901n }];
        if (rawCall === 3) return [{ commission_paise: 10000n }];
        if (rawCall === 4)
          return [{ city_id: "c-1", city_name: "Jaipur", order_count: 1n, gmv_paise: 104901n }];
        if (rawCall === 5)
          return [
            { category_id: "cat-1", category_name: "Dog Food", item_count: 2n, gmv_paise: 100001n },
          ];
        if (rawCall === 6)
          return [
            {
              seller_id: "s-risk",
              business_name: "Flaky Store",
              total_sub_orders: 5n,
              bad_sub_orders: 3n,
              latest_at: now,
            },
          ];
        return [];
      },
    } as unknown as PrismaService;

    const service = new AdminOpsService(prisma);

    const overview = await service.getOverview();
    assert.equal(overview.totalUsers, 42);
    assert.equal(overview.totalGmvPaise, "104901");

    const analytics = await service.getAnalytics();
    assert.equal(analytics.gmvPaise, "104901");
    assert.equal(analytics.commissionPaise, "10000");
    assert.equal(analytics.returnRateBps, 500);
    assert.equal(analytics.citySales[0]?.cityName, "Jaipur");
    assert.equal(analytics.topCategories[0]?.gmvPaise, "100001");

    const orders = await service.listOrders({ page: 1, limit: 20 });
    assert.equal(orders.data[0]?.totalPaise, "104901");
    assert.equal(orders.data[0]?.subOrders[0]?.commissionPaise, "10000");

    const logs = await service.listAuditLogs({ page: 1, limit: 20 });
    assert.equal(logs.data[0]?.action, "ADMIN_CITY_CREATED");

    const alerts = await service.getFraudAlerts(now);
    assert.equal(alerts.length, 2);
    assert.ok(alerts.some((a) => a.ruleCode === "HIGH_SELLER_CANCEL_REFUND_RATE"));
    assert.ok(alerts.some((a) => a.ruleCode === "ACCOUNT_LOCKOUT_RISK" && a.severity === "HIGH"));
  });
});
