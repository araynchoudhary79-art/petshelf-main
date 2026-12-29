import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PrismaClient } from "@prisma/client";
import { runProdSeed } from "../prisma/seed.prod.js";

describe("Production Seed (seed.prod.ts)", () => {
  it("upserts only Jaipur reference geography, categories, and brands — never demo entities", async () => {
    let cityCount = 0;
    let pinCount = 0;
    let categoryCount = 0;
    let brandCount = 0;
    const forbiddenCalls: string[] = [];

    const mockPrisma = {
      city: {
        upsert: async (args: { where: { slug: string } }) => {
          assert.equal(args.where.slug, "jaipur");
          cityCount++;
          return { id: "city-jaipur", slug: "jaipur" };
        },
      },
      serviceablePincode: {
        upsert: async () => {
          pinCount++;
          return { id: `pin-${pinCount}` };
        },
      },
      category: {
        upsert: async (args: { create: { id: string; slug: string } }) => {
          categoryCount++;
          return { id: args.create.id, slug: args.create.slug };
        },
      },
      brand: {
        upsert: async () => {
          brandCount++;
          return { id: `brand-${brandCount}` };
        },
      },
      user: {
        upsert: async () => {
          forbiddenCalls.push("user.upsert");
        },
      },
      seller: {
        upsert: async () => {
          forbiddenCalls.push("seller.upsert");
        },
      },
      address: {
        upsert: async () => {
          forbiddenCalls.push("address.upsert");
        },
      },
      product: {
        upsert: async () => {
          forbiddenCalls.push("product.upsert");
        },
      },
      productVariant: {
        upsert: async () => {
          forbiddenCalls.push("productVariant.upsert");
        },
      },
    } as unknown as PrismaClient;

    const summary = await runProdSeed(mockPrisma);

    assert.deepEqual(summary, {
      cities: 1,
      serviceablePincodes: 26,
      categories: 34,
      brands: 15,
    });
    assert.equal(cityCount, 1);
    assert.equal(pinCount, 26);
    assert.equal(categoryCount, 34);
    assert.equal(brandCount, 15);
    assert.deepEqual(forbiddenCalls, []);
  });
});
