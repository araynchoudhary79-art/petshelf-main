import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { RedisService } from "../../infra/redis.service.js";
import { BRANDS_CACHE_PREFIX, BRANDS_TTL_SECONDS, BrandsService } from "./brands.service.js";

const SAMPLE_BRANDS = [
  { id: "b-1", name: "Drools", slug: "drools" },
  { id: "b-2", name: "Royal Canin", slug: "royal-canin" },
];

function createMockRedis(shouldThrow = false) {
  const store = new Map<string, { value: string; ttl: number }>();
  const client = {
    get: async (key: string) => {
      if (shouldThrow) throw new Error("Redis timeout");
      return store.get(key)?.value ?? null;
    },
    set: async (key: string, value: string, _ex: string, ttl: number) => {
      if (shouldThrow) throw new Error("Redis timeout");
      store.set(key, { value, ttl });
      return "OK";
    },
    del: async (...keys: string[]) => {
      if (shouldThrow) throw new Error("Redis timeout");
      for (const k of keys) store.delete(k);
      return keys.length;
    },
  };
  return { service: { getClient: () => client } as unknown as RedisService, store };
}

describe("BrandsService", () => {
  it("lists brands alphabetically and caches under catalog:brands:ALL for 3600s", async () => {
    const redis = createMockRedis();
    let dbCalls = 0;
    const prisma = {
      brand: {
        findMany: async () => {
          dbCalls++;
          return SAMPLE_BRANDS;
        },
      },
    } as unknown as PrismaService;

    const service = new BrandsService(prisma, redis.service);
    const first = await service.getBrands();
    const second = await service.getBrands();

    assert.deepEqual(first, SAMPLE_BRANDS);
    assert.deepEqual(second, SAMPLE_BRANDS);
    assert.equal(dbCalls, 1);
    assert.equal(redis.store.get(`${BRANDS_CACHE_PREFIX}ALL`)?.ttl, BRANDS_TTL_SECONDS);

    await service.invalidateBrandsCache();
    assert.equal(redis.store.has(`${BRANDS_CACHE_PREFIX}ALL`), false);
  });

  it("filters brands by APPROVED products matching species", async () => {
    const redis = createMockRedis();
    let capturedWhere: unknown;
    const prisma = {
      brand: {
        findMany: async ({ where }: { where: unknown }) => {
          capturedWhere = where;
          return [{ id: "b-3", name: "Whiskas", slug: "whiskas" }];
        },
      },
    } as unknown as PrismaService;

    const service = new BrandsService(prisma, redis.service);
    const res = await service.getBrands({ species: "CAT" });

    assert.deepEqual(capturedWhere, {
      isActive: true,
      products: { some: { species: "CAT", status: "APPROVED" } },
    });
    assert.equal(res[0]?.slug, "whiskas");
    assert.ok(redis.store.has(`${BRANDS_CACHE_PREFIX}CAT`));
  });

  it("fails open to PostgreSQL when Redis throws", async () => {
    const redis = createMockRedis(true);
    const prisma = {
      brand: { findMany: async () => SAMPLE_BRANDS },
    } as unknown as PrismaService;

    const service = new BrandsService(prisma, redis.service);
    assert.deepEqual(await service.getBrands(), SAMPLE_BRANDS);
  });
});
