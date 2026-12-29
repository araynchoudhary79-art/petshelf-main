import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { RedisService } from "../../infra/redis.service.js";
import {
  CATEGORIES_CACHE_PREFIX,
  CATEGORIES_TTL_SECONDS,
  CategoriesService,
} from "./categories.service.js";

const DOG_ROWS = [
  {
    id: "c-root-dog",
    parentId: null,
    name: "Dog Food & Treats",
    slug: "dog-food-treats",
    species: "DOG",
  },
  { id: "c-wet", parentId: "c-root-dog", name: "Wet Food", slug: "dog-wet-food", species: "DOG" },
  { id: "c-dry", parentId: "c-root-dog", name: "Dry Food", slug: "dog-dry-food", species: "DOG" },
  {
    id: "c-treats",
    parentId: "c-root-dog",
    name: "Treats & Chews",
    slug: "dog-treats-chews",
    species: "DOG",
  },
];

function createMockRedis(shouldThrow = false) {
  const store = new Map<string, { value: string; ttl: number }>();
  const deleted: string[] = [];
  const client = {
    get: async (key: string) => {
      if (shouldThrow) throw new Error("Redis down");
      return store.get(key)?.value ?? null;
    },
    set: async (key: string, value: string, _ex: string, ttl: number) => {
      if (shouldThrow) throw new Error("Redis down");
      store.set(key, { value, ttl });
      return "OK";
    },
    del: async (...keys: string[]) => {
      if (shouldThrow) throw new Error("Redis down");
      deleted.push(...keys);
      for (const k of keys) store.delete(k);
      return keys.length;
    },
  };
  return {
    service: { getClient: () => client } as unknown as RedisService,
    store,
    deleted,
  };
}

describe("CategoriesService", () => {
  it("builds a sorted 2-level tree and caches under species:tree for 3600s", async () => {
    const redis = createMockRedis();
    let dbCalls = 0;
    const prisma = {
      category: {
        findMany: async () => {
          dbCalls++;
          return DOG_ROWS;
        },
      },
    } as unknown as PrismaService;

    const service = new CategoriesService(prisma, redis.service);
    const first = await service.getCategories({ species: "DOG", flat: false });
    const second = await service.getCategories({ species: "DOG", flat: false });

    assert.equal(dbCalls, 1);
    assert.equal(first.length, 1);
    assert.deepEqual(
      first[0]?.children?.map((c) => c.name),
      ["Dry Food", "Treats & Chews", "Wet Food"],
    );
    assert.deepEqual(second, first);
    assert.equal(
      redis.store.get(`${CATEGORIES_CACHE_PREFIX}DOG:tree`)?.ttl,
      CATEGORIES_TTL_SECONDS,
    );

    await service.invalidateCategoriesCache();
    assert.equal(redis.store.has(`${CATEGORIES_CACHE_PREFIX}DOG:tree`), false);
    assert.ok(redis.deleted.includes(`${CATEGORIES_CACHE_PREFIX}ALL:flat`));
  });

  it("supports flat=true mode and species=CAT filtering", async () => {
    const redis = createMockRedis();
    let capturedWhere: unknown;
    const prisma = {
      category: {
        findMany: async ({ where }: { where: unknown }) => {
          capturedWhere = where;
          return [
            {
              id: "c-cat",
              parentId: null,
              name: "Cat Food & Treats",
              slug: "cat-food-treats",
              species: "CAT",
            },
          ];
        },
      },
    } as unknown as PrismaService;

    const service = new CategoriesService(prisma, redis.service);
    const res = await service.getCategories({ species: "CAT", flat: true });

    assert.deepEqual(capturedWhere, { isActive: true, species: "CAT" });
    assert.equal(res.length, 1);
    assert.equal(res[0]?.children, undefined);
    assert.ok(redis.store.has(`${CATEGORIES_CACHE_PREFIX}CAT:flat`));
  });

  it("fails open to PostgreSQL when Redis throws", async () => {
    const redis = createMockRedis(true);
    const prisma = {
      category: { findMany: async () => DOG_ROWS },
    } as unknown as PrismaService;

    const service = new CategoriesService(prisma, redis.service);
    const res = await service.getCategories({ species: "DOG", flat: false });
    assert.equal(res.length, 1);
    assert.equal(res[0]?.children?.length, 3);
  });
});
