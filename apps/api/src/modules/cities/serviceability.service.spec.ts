import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { RedisService } from "../../infra/redis.service.js";
import {
  ACTIVE_CITIES_CACHE_KEY,
  ACTIVE_CITIES_TTL_SECONDS,
  CitiesService,
} from "./cities.service.js";
import {
  SERVICEABILITY_CACHE_PREFIX,
  SERVICEABILITY_NEGATIVE_TTL_SECONDS,
  SERVICEABILITY_POSITIVE_TTL_SECONDS,
  ServiceabilityService,
} from "./serviceability.service.js";

const JAIPUR = {
  id: "10000000-0000-4000-8000-000000000001",
  name: "Jaipur",
  state: "Rajasthan",
  slug: "jaipur",
  isActive: true,
};

interface MockRedisClient {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, ex: string, ttl: number) => Promise<string>;
  del: (key: string) => Promise<number>;
}

function createMockRedis(overrides: Partial<MockRedisClient> = {}) {
  const store = new Map<string, { value: string; ttl: number }>();
  const client: MockRedisClient = {
    get: overrides.get ?? (async (key) => store.get(key)?.value ?? null),
    set:
      overrides.set ??
      (async (key, value, _ex, ttl) => {
        store.set(key, { value, ttl });
        return "OK";
      }),
    del:
      overrides.del ??
      (async (key) => {
        return store.delete(key) ? 1 : 0;
      }),
  };
  const service = { getClient: () => client } as unknown as RedisService;
  return { service, store };
}

describe("CitiesService", () => {
  it("queries Prisma on cache miss and caches active cities for 3600s", async () => {
    const redis = createMockRedis();
    let dbCalls = 0;
    const prisma = {
      city: {
        findMany: async () => {
          dbCalls++;
          return [JAIPUR];
        },
      },
    } as unknown as PrismaService;

    const service = new CitiesService(prisma, redis.service);
    const first = await service.getActiveCities();
    const second = await service.getActiveCities();

    assert.deepEqual(first, [JAIPUR]);
    assert.deepEqual(second, [JAIPUR]);
    assert.equal(dbCalls, 1);
    assert.equal(redis.store.get(ACTIVE_CITIES_CACHE_KEY)?.ttl, ACTIVE_CITIES_TTL_SECONDS);

    await service.invalidateCitiesCache();
    assert.equal(redis.store.has(ACTIVE_CITIES_CACHE_KEY), false);
  });

  it("fails open to PostgreSQL when Redis throws", async () => {
    const redis = createMockRedis({
      get: async () => {
        throw new Error("ECONNREFUSED");
      },
      set: async () => {
        throw new Error("ECONNREFUSED");
      },
    });
    const prisma = {
      city: { findMany: async () => [JAIPUR] },
    } as unknown as PrismaService;

    const service = new CitiesService(prisma, redis.service);
    const cities = await service.getActiveCities();
    assert.deepEqual(cities, [JAIPUR]);
  });
});

describe("ServiceabilityService", () => {
  it("returns serviceable=true, codEnabled=true for 302021 Vaishali Nagar and caches for 900s", async () => {
    const redis = createMockRedis();
    let dbCalls = 0;
    const prisma = {
      serviceablePincode: {
        findUnique: async ({ where }: { where: { pincode: string } }) => {
          dbCalls++;
          if (where.pincode === "302021") {
            return {
              pincode: "302021",
              areaName: "Vaishali Nagar / Chitrakoot",
              isServiceable: true,
              city: JAIPUR,
            };
          }
          return null;
        },
      },
    } as unknown as PrismaService;

    const service = new ServiceabilityService(prisma, redis.service);
    const first = await service.checkPincodeServiceability("302021");
    const second = await service.checkPincodeServiceability("302021");

    assert.deepEqual(first, {
      pincode: "302021",
      serviceable: true,
      cityId: JAIPUR.id,
      cityName: "Jaipur",
      state: "Rajasthan",
      areaName: "Vaishali Nagar / Chitrakoot",
      codEnabled: true,
    });
    assert.deepEqual(second, first);
    assert.equal(dbCalls, 1);
    assert.equal(
      redis.store.get(`${SERVICEABILITY_CACHE_PREFIX}302021`)?.ttl,
      SERVICEABILITY_POSITIVE_TTL_SECONDS,
    );
  });

  it("returns serviceable=true, codEnabled=false for 302022 Sitapura", async () => {
    const redis = createMockRedis();
    const prisma = {
      serviceablePincode: {
        findUnique: async () => ({
          pincode: "302022",
          areaName: "Sitapura Industrial Area",
          isServiceable: true,
          city: JAIPUR,
        }),
      },
    } as unknown as PrismaService;

    const service = new ServiceabilityService(prisma, redis.service);
    const res = await service.checkPincodeServiceability("302022");
    assert.equal(res.serviceable, true);
    assert.equal(res.codEnabled, false);
    assert.equal(res.areaName, "Sitapura Industrial Area");
  });

  it("caches unserviceable PIN (110001) for 300s", async () => {
    const redis = createMockRedis();
    const prisma = {
      serviceablePincode: { findUnique: async () => null },
    } as unknown as PrismaService;

    const service = new ServiceabilityService(prisma, redis.service);
    const res = await service.checkPincodeServiceability("110001");

    assert.deepEqual(res, {
      pincode: "110001",
      serviceable: false,
      cityId: null,
      cityName: null,
      state: null,
      areaName: null,
      codEnabled: false,
    });
    assert.equal(
      redis.store.get(`${SERVICEABILITY_CACHE_PREFIX}110001`)?.ttl,
      SERVICEABILITY_NEGATIVE_TTL_SECONDS,
    );

    await service.invalidatePincodeCache("110001");
    assert.equal(redis.store.has(`${SERVICEABILITY_CACHE_PREFIX}110001`), false);
  });

  it("returns serviceable=false when PIN is inactive or city is inactive", async () => {
    const redis = createMockRedis();
    const prisma = {
      serviceablePincode: {
        findUnique: async ({ where }: { where: { pincode: string } }) =>
          where.pincode === "302099"
            ? { pincode: "302099", areaName: "Inactive Zone", isServiceable: false, city: JAIPUR }
            : {
                pincode: "302088",
                areaName: "Inactive City Zone",
                isServiceable: true,
                city: { ...JAIPUR, isActive: false },
              },
      },
    } as unknown as PrismaService;

    const service = new ServiceabilityService(prisma, redis.service);
    assert.equal((await service.checkPincodeServiceability("302099")).serviceable, false);
    assert.equal((await service.checkPincodeServiceability("302088")).serviceable, false);
  });

  it("fails open to PostgreSQL when Redis throws during serviceability check", async () => {
    const redis = createMockRedis({
      get: async () => {
        throw new Error("Redis timeout");
      },
      set: async () => {
        throw new Error("Redis timeout");
      },
    });
    const prisma = {
      serviceablePincode: {
        findUnique: async () => ({
          pincode: "302021",
          areaName: "Vaishali Nagar / Chitrakoot",
          isServiceable: true,
          city: JAIPUR,
        }),
      },
    } as unknown as PrismaService;

    const service = new ServiceabilityService(prisma, redis.service);
    const res = await service.checkPincodeServiceability("302021");
    assert.equal(res.serviceable, true);
    assert.equal(res.cityName, "Jaipur");
  });
});
