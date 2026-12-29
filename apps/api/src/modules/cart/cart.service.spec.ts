import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConflictException, NotFoundException } from "@nestjs/common";
import type { PrismaService } from "../../infra/prisma.service.js";
import { CartService } from "./cart.service.js";

function createHarness() {
  const variants = new Map([
    [
      "v1",
      {
        id: "v1",
        variantName: "3kg",
        sku: "SKU-1",
        mrpPaise: 60000n,
        pricePaise: 50000n,
        stockQuantity: 3,
        isActive: true,
        product: {
          id: "p1",
          title: "Dog Food",
          seller: { id: "seller-a", businessName: "Alpha Pets" },
        },
      },
    ],
    [
      "v2",
      {
        id: "v2",
        variantName: "1kg",
        sku: "SKU-2",
        mrpPaise: 30000n,
        pricePaise: 25000n,
        stockQuantity: 5,
        isActive: true,
        product: {
          id: "p2",
          title: "Cat Treat",
          seller: { id: "seller-b", businessName: "Beta Pets" },
        },
      },
    ],
  ]);

  const carts = new Map<string, string>();
  const items = new Map<
    string,
    { id: string; cartId: string; variantId: string; quantity: number }
  >();
  let seq = 1;

  const prisma = {
    productVariant: {
      findUnique: async (args: { where: { id: string } }) => variants.get(args.where.id) ?? null,
    },
    cart: {
      upsert: async (args: { where: { userId: string } }) => {
        let id = carts.get(args.where.userId);
        if (!id) {
          id = `cart-${seq++}`;
          carts.set(args.where.userId, id);
        }
        return { id };
      },
      findUnique: async (args: { where: { userId: string } }) => {
        const id = carts.get(args.where.userId);
        if (!id) return null;
        return {
          id,
          items: [...items.values()]
            .filter((i) => i.cartId === id)
            .map((i) => ({ ...i, variant: variants.get(i.variantId) })),
        };
      },
    },
    cartItem: {
      findUnique: async (args: {
        where: { cartId_variantId: { cartId: string; variantId: string } };
      }) =>
        items.get(
          `${args.where.cartId_variantId.cartId}:${args.where.cartId_variantId.variantId}`,
        ) ?? null,
      findFirst: async (args: { where: { id: string; cart: { userId: string } } }) => {
        const cartId = carts.get(args.where.cart.userId);
        if (!cartId) return null;
        for (const item of items.values()) {
          if (item.id === args.where.id && item.cartId === cartId) {
            return { ...item, variant: variants.get(item.variantId) };
          }
        }
        return null;
      },
      upsert: async (args: {
        where: { cartId_variantId: { cartId: string; variantId: string } };
        create: { cartId: string; variantId: string; quantity: number };
        update: { quantity: number };
      }) => {
        const key = `${args.where.cartId_variantId.cartId}:${args.where.cartId_variantId.variantId}`;
        const existing = items.get(key);
        if (existing) {
          existing.quantity = args.update.quantity;
          return existing;
        }
        const created = { id: `item-${seq++}`, ...args.create };
        items.set(key, created);
        return created;
      },
      update: async (args: { where: { id: string }; data: { quantity: number } }) => {
        for (const item of items.values()) {
          if (item.id === args.where.id) {
            item.quantity = args.data.quantity;
            return item;
          }
        }
        throw new Error("Not found");
      },
      deleteMany: async (args: { where: { id: string; cart: { userId: string } } }) => {
        const cartId = carts.get(args.where.cart.userId);
        if (!cartId) return { count: 0 };
        for (const [key, item] of items.entries()) {
          if (item.id === args.where.id && item.cartId === cartId) {
            items.delete(key);
            return { count: 1 };
          }
        }
        return { count: 0 };
      },
    },
  };

  return new CartService(prisma as unknown as PrismaService);
}

describe("CartService", () => {
  it("groups multi-seller items with exact integer paise totals", async () => {
    const service = createHarness();
    await service.addItem("u1", "v1", 2); // 100000
    const cart = await service.addItem("u1", "v2", 1); // 25000

    assert.equal(cart.itemCount, 3);
    assert.equal(cart.subtotalPaise, "125000");
    assert.equal(cart.sellerGroups.length, 2);
    assert.equal(cart.sellerGroups[0]?.subtotalPaise, "100000");
    assert.equal(cart.sellerGroups[1]?.subtotalPaise, "25000");
  });

  it("rejects exceeding variant stock with 409 and isolates cross-user items", async () => {
    const service = createHarness();
    const cart = await service.addItem("u1", "v1", 2);
    const itemId = cart.sellerGroups[0]?.items[0]?.id;
    assert.ok(itemId);

    await assert.rejects(
      () => service.addItem("u1", "v1", 2), // combined 4 > stock 3
      (err: unknown) => err instanceof ConflictException,
    );

    await assert.rejects(
      () => service.removeItem("u2", itemId),
      (err: unknown) => err instanceof NotFoundException,
    );
  });
});
