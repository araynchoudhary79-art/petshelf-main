import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { RedisService } from "../../infra/redis.service.js";
import { AdminAnalyticsService } from "./admin-analytics.service.js";

function createMockRedis(opts?: { cachedValue?: string | null; throws?: boolean }) {
  const setCalls: Array<{ key: string; value: string; mode: string; ttl: number }> = [];
  const redis = {
    getClient: () => ({
      get: async () => {
        if (opts?.throws) throw new Error("Redis connection refused");
        return opts?.cachedValue ?? null;
      },
      set: async (key: string, value: string, mode: string, ttl: number) => {
        if (opts?.throws) throw new Error("Redis connection refused");
        setCalls.push({ key, value, mode, ttl });
        return "OK";
      },
    }),
  } as unknown as RedisService;
  return { redis, setCalls };
}

describe("AdminAnalyticsService", () => {
  it("computes exact BigInt paise GMV, commission, returnRateBps, city breakdown, and top categories", async () => {
    const prisma = {
      order: { count: async () => 4 },
      seller: {
        count: async ({ where }: { where: { kycStatus: unknown } }) =>
          where.kycStatus === "APPROVED" ? 5 : 2,
      },
      product: { count: async () => 3 },
      subOrder: {
        findMany: async () => [
          {
            id: "so-1",
            orderId: "ord-1",
            status: "DELIVERED",
            subtotalPaise: 200000n,
            commissionPaise: 20000n,
            order: { cityId: "city-jpr", city: { name: "Jaipur" } },
            items: [
              {
                quantity: 2,
                lineTotalPaise: 200000n,
                variant: {
                  product: {
                    categoryId: "cat-dog-food",
                    category: { name: "Dog Dry Food", species: "DOG" },
                  },
                },
              },
            ],
          },
          {
            id: "so-2",
            orderId: "ord-2",
            status: "REFUNDED",
            subtotalPaise: 50000n,
            commissionPaise: 5000n,
            order: { cityId: "city-jpr", city: { name: "Jaipur" } },
            items: [
              {
                quantity: 1,
                lineTotalPaise: 50000n,
                variant: {
                  product: {
                    categoryId: "cat-cat-toys",
                    category: { name: "Cat Toys", species: "CAT" },
                  },
                },
              },
            ],
          },
          {
            id: "so-3",
            orderId: "ord-3",
            status: "CANCELLED",
            subtotalPaise: 99999n,
            commissionPaise: 9999n,
            order: { cityId: "city-jpr", city: { name: "Jaipur" } },
            items: [],
          },
          {
            id: "so-4",
            orderId: "ord-4",
            status: "PENDING_PAYMENT",
            subtotalPaise: 88888n,
            commissionPaise: 8888n,
            order: { cityId: "city-jdh", city: { name: "Jodhpur" } },
            items: [],
          },
        ],
      },
    } as unknown as PrismaService;

    const { redis, setCalls } = createMockRedis();
    const service = new AdminAnalyticsService(prisma, redis);
    const res = await service.getAnalytics({
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-31T23:59:59.000Z",
    });

    assert.equal(setCalls.length, 1);
    assert.equal(setCalls[0]?.mode, "EX");
    assert.equal(setCalls[0]?.ttl, 60);
    assert.equal(
      setCalls[0]?.key,
      "admin:analytics:ALL:2026-12-01T00:00:00.000Z:2026-12-31T23:59:59.000Z",
    );

    // Excludes CANCELLED (99999) and PENDING_PAYMENT (88888)
    assert.equal(res.totalGmvPaise, 250000);
    assert.equal(res.totalCommissionPaise, 25000);
    assert.equal(res.totalOrders, 4);
    assert.equal(res.totalSubOrders, 4);
    assert.equal(res.deliveredSubOrders, 1);
    assert.equal(res.cancelledSubOrders, 1);
    assert.equal(res.returnedOrRefundedSubOrders, 1);
    assert.equal(res.returnRateBps, 2500); // 1/4 = 25%
    assert.equal(res.activeSellersCount, 5);
    assert.equal(res.pendingKycCount, 2);
    assert.equal(res.pendingProductModerationCount, 3);
    assert.deepEqual(res.cityWiseSales, [
      {
        cityId: "city-jpr",
        cityName: "Jaipur",
        ordersCount: 2,
        gmvPaise: 250000,
        commissionPaise: 25000,
      },
    ]);
    assert.equal(res.topCategories[0]?.categoryName, "Dog Dry Food");
    assert.equal(res.topCategories[0]?.gmvPaise, 200000);
    assert.equal(res.topCategories[1]?.categoryName, "Cat Toys");
  });

  it("returns cached analytics on Redis cache hit without querying Prisma", async () => {
    const cachedPayload = {
      totalGmvPaise: 500000,
      totalCommissionPaise: 50000,
      totalOrders: 9,
      totalSubOrders: 10,
      deliveredSubOrders: 8,
      cancelledSubOrders: 1,
      returnedOrRefundedSubOrders: 1,
      returnRateBps: 1000,
      activeSellersCount: 4,
      pendingKycCount: 1,
      pendingProductModerationCount: 2,
      cityWiseSales: [],
      topCategories: [],
    };
    const prisma = {
      order: {
        count: async () => {
          throw new Error("Prisma should not be queried on cache hit");
        },
      },
    } as unknown as PrismaService;
    const { redis } = createMockRedis({ cachedValue: JSON.stringify(cachedPayload) });
    const service = new AdminAnalyticsService(prisma, redis);

    const res = await service.getAnalytics({});
    assert.deepEqual(res, cachedPayload);
  });

  it("fails open to Prisma when Redis throws on get/set", async () => {
    const prisma = {
      order: { count: async () => 1 },
      seller: { count: async () => 1 },
      product: { count: async () => 0 },
      subOrder: { findMany: async () => [] },
    } as unknown as PrismaService;
    const { redis } = createMockRedis({ throws: true });
    const service = new AdminAnalyticsService(prisma, redis);

    const res = await service.getAnalytics({});
    assert.equal(res.totalOrders, 1);
    assert.equal(res.totalGmvPaise, 0);
  });
});
