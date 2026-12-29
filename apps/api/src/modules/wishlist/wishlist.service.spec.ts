import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NotFoundException } from "@nestjs/common";
import type { PrismaService } from "../../infra/prisma.service.js";
import { WishlistService } from "./wishlist.service.js";

function createHarness() {
  const products = new Map<string, Record<string, unknown>>([
    [
      "prod-1",
      {
        id: "prod-1",
        title: "Dog Kibble",
        slug: "dog-kibble",
        species: "DOG",
        minPricePaise: 49900n,
        avgRating: 4.5,
        reviewCount: 2,
        status: "APPROVED",
      },
    ],
  ]);
  const items = new Map<
    string,
    { id: string; userId: string; productId: string; createdAt: Date }
  >();
  let seq = 1;

  const prisma = {
    product: {
      findUnique: async (args: { where: { id: string } }) => products.get(args.where.id) ?? null,
    },
    wishlistItem: {
      findMany: async (args: { where: { userId: string } }) =>
        [...items.values()]
          .filter((i) => i.userId === args.where.userId)
          .map((i) => ({ ...i, product: products.get(i.productId) })),
      upsert: async (args: {
        where: { userId_productId: { userId: string; productId: string } };
      }) => {
        const key = `${args.where.userId_productId.userId}:${args.where.userId_productId.productId}`;
        const existing = items.get(key);
        if (existing) return existing;
        const created = {
          id: `wish-${seq++}`,
          userId: args.where.userId_productId.userId,
          productId: args.where.userId_productId.productId,
          createdAt: new Date(),
        };
        items.set(key, created);
        return created;
      },
      deleteMany: async (args: { where: { userId: string; productId: string } }) => {
        const key = `${args.where.userId}:${args.where.productId}`;
        if (items.delete(key)) return { count: 1 };
        return { count: 0 };
      },
    },
  };

  return new WishlistService(prisma as unknown as PrismaService);
}

describe("WishlistService", () => {
  it("adds, lists, handles idempotent re-add, and deletes owned items", async () => {
    const service = createHarness();
    const first = await service.add("user-1", "prod-1");
    const second = await service.add("user-1", "prod-1");
    assert.equal(first.id, second.id);
    assert.equal(first.product.minPricePaise, "49900");

    const list = await service.list("user-1");
    assert.equal(list.length, 1);

    await assert.rejects(
      () => service.remove("user-2", "prod-1"),
      (err: unknown) => err instanceof NotFoundException,
    );

    const removed = await service.remove("user-1", "prod-1");
    assert.equal(removed.deleted, true);
  });

  it("returns 404 PRODUCT_NOT_FOUND when adding a missing product", async () => {
    const service = createHarness();
    await assert.rejects(
      () => service.add("user-1", "missing-prod"),
      (err: unknown) => err instanceof NotFoundException,
    );
  });
});
