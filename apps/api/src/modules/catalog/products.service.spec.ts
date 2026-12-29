import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NotFoundException } from "@nestjs/common";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { RedisService } from "../../infra/redis.service.js";
import { PDP_CACHE_PREFIX, PDP_CACHE_TTL_SECONDS, ProductsService } from "./products.service.js";

const JAIPUR_ID = "10000000-0000-4000-8000-000000000001";

function createMockRedis(shouldThrow = false) {
  const store = new Map<string, { value: string; ttl: number }>();
  const client = {
    get: async (k: string) => {
      if (shouldThrow) throw new Error("Redis offline");
      return store.get(k)?.value ?? null;
    },
    set: async (k: string, v: string, _ex: string, ttl: number) => {
      if (shouldThrow) throw new Error("Redis offline");
      store.set(k, { value: v, ttl });
      return "OK";
    },
    del: async (k: string) => {
      if (shouldThrow) throw new Error("Redis offline");
      return store.delete(k) ? 1 : 0;
    },
  };
  return { service: { getClient: () => client } as unknown as RedisService, store };
}

function makeProductRow(
  overrides: Partial<{ status: string; kycStatus: string; isActive: boolean }> = {},
) {
  return {
    id: "70000000-0000-4000-8000-000000000001",
    slug: "royal-canin-maxi-adult",
    title: "Royal Canin Maxi Adult Dry Dog Food",
    description: "Complete feed for large breed adult dogs.",
    species: "DOG",
    status: overrides.status ?? "APPROVED",
    minPricePaise: 85500n,
    avgRating: 4.8,
    reviewCount: 12,
    updatedAt: new Date("2026-12-26T10:00:00.000Z"),
    category: {
      id: "20000000-0000-4000-8000-000000000002",
      parentId: "20000000-0000-4000-8000-000000000001",
      name: "Dry Food",
      slug: "dog-dry-food",
      species: "DOG",
    },
    brand: { id: "30000000-0000-4000-8000-000000000001", name: "Royal Canin", slug: "royal-canin" },
    seller: {
      id: "50000000-0000-4000-8000-000000000001",
      businessName: "Jaipur Pet World",
      slug: "jaipur-pet-world",
      kycStatus: overrides.kycStatus ?? "APPROVED",
      isActive: overrides.isActive ?? true,
      cityId: JAIPUR_ID,
      serviceAreas: [
        {
          deliveryFeePaise: 4000n,
          deliverySpeed: "NEXT_DAY",
          pincode: { pincode: "302021", cityId: JAIPUR_ID, isServiceable: true },
        },
      ],
    },
    variants: [
      {
        id: "v2",
        sku: "RC-4KG",
        variantName: "4 kg",
        pricePaise: 292500n,
        mrpPaise: 325000n,
        stockQuantity: 10,
        isActive: true,
        attributes: { gstRateBps: 1800 },
      },
      {
        id: "v1",
        sku: "RC-1KG",
        variantName: "1 kg",
        pricePaise: 85500n,
        mrpPaise: 95000n,
        stockQuantity: 20,
        isActive: true,
        attributes: { gstRateBps: 1800, expiryDate: "2027-06-30" },
      },
    ],
    media: [
      {
        id: "m2",
        url: "https://cdn.petshelf.in/2.webp",
        altText: "Side",
        sortOrder: 1,
        isPrimary: false,
      },
      {
        id: "m1",
        url: "https://cdn.petshelf.in/1.webp",
        altText: "Front",
        sortOrder: 2,
        isPrimary: true,
      },
    ],
  };
}

describe("ProductsService", () => {
  it("returns sorted active variants, sorted media, category return policy, and Jaipur 302021 serviceability", async () => {
    const redis = createMockRedis();
    const prisma = {
      product: { findUnique: async () => makeProductRow() },
    } as unknown as PrismaService;

    const service = new ProductsService(prisma, redis.service);
    const pdp = await service.getProductBySlug("royal-canin-maxi-adult", { pincode: "302021" });

    assert.equal(pdp.variants[0]?.sku, "RC-1KG");
    assert.equal(pdp.variants[0]?.gstRateBps, 1800);
    assert.equal(pdp.variants[0]?.expiryDate, "2027-06-30");
    assert.equal(pdp.media[0]?.id, "m1");
    assert.equal(pdp.category.isConsumable, true);
    assert.equal(pdp.category.returnWindowDays, 2);
    assert.deepEqual(pdp.serviceability, {
      isServiceableForLocation: true,
      deliveryFeePaise: 4000,
      estimatedDays: 1,
    });
  });

  it("returns 404 for DRAFT, PENDING_APPROVAL, ARCHIVED products or unapproved/inactive sellers", async () => {
    const redis = createMockRedis();
    const cases = [
      makeProductRow({ status: "DRAFT" }),
      makeProductRow({ status: "PENDING_APPROVAL" }),
      makeProductRow({ status: "ARCHIVED" }),
      makeProductRow({ kycStatus: "PENDING" }),
      makeProductRow({ isActive: false }),
    ];

    for (const row of cases) {
      const prisma = {
        product: { findUnique: async () => row },
      } as unknown as PrismaService;
      const service = new ProductsService(prisma, redis.service);
      await assert.rejects(
        () => service.getProductBySlug("royal-canin-maxi-adult"),
        NotFoundException,
      );
    }
  });

  it("caches unfiltered PDP for 300s, supports invalidation, and fails open on Redis error", async () => {
    const redis = createMockRedis();
    let dbCalls = 0;
    const prisma = {
      product: {
        findUnique: async () => {
          dbCalls++;
          return makeProductRow();
        },
      },
    } as unknown as PrismaService;

    const service = new ProductsService(prisma, redis.service);
    await service.getProductBySlug("royal-canin-maxi-adult");
    await service.getProductBySlug("royal-canin-maxi-adult");
    assert.equal(dbCalls, 1);
    assert.equal(
      redis.store.get(`${PDP_CACHE_PREFIX}royal-canin-maxi-adult`)?.ttl,
      PDP_CACHE_TTL_SECONDS,
    );

    await service.invalidateProductPdpCache("royal-canin-maxi-adult");
    assert.equal(redis.store.has(`${PDP_CACHE_PREFIX}royal-canin-maxi-adult`), false);

    const offlineService = new ProductsService(prisma, createMockRedis(true).service);
    const pdp = await offlineService.getProductBySlug("royal-canin-maxi-adult");
    assert.equal(pdp.slug, "royal-canin-maxi-adult");
  });
});
