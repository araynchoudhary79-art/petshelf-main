import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import { runSeed } from "../prisma/seed.js";

async function canConnectToPostgres(prisma: PrismaClient): Promise<boolean> {
  if (!process.env.DATABASE_URL) {
    return false;
  }
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

interface SeedCounts {
  cities: number;
  pincodes: number;
  categories: number;
  brands: number;
  users: number;
  sellers: number;
  addresses: number;
  products: number;
  variants: number;
}

async function readCounts(prisma: PrismaClient): Promise<SeedCounts> {
  const [cities, pincodes, categories, brands, users, sellers, addresses, products, variants] =
    await Promise.all([
      prisma.city.count(),
      prisma.serviceablePincode.count(),
      prisma.category.count(),
      prisma.brand.count(),
      prisma.user.count(),
      prisma.seller.count(),
      prisma.address.count(),
      prisma.product.count(),
      prisma.productVariant.count(),
    ]);
  return { cities, pincodes, categories, brands, users, sellers, addresses, products, variants };
}

describe("Prisma Seed Idempotency (E2E)", () => {
  it("seeds exact Jaipur counts idempotently across two consecutive runs", async (t) => {
    const prisma = new PrismaClient();
    const reachable = await canConnectToPostgres(prisma);
    if (!reachable) {
      await prisma.$disconnect();
      t.skip(
        "PostgreSQL is unreachable locally (DATABASE_URL unset or DB offline); skipping E2E seed check.",
      );
      return;
    }

    try {
      await runSeed(prisma);
      const firstRun = await readCounts(prisma);

      await runSeed(prisma);
      const secondRun = await readCounts(prisma);

      assert.deepEqual(firstRun, {
        cities: 1,
        pincodes: 26,
        categories: 34,
        brands: 15,
        users: 5,
        sellers: 3,
        addresses: 2,
        products: 6,
        variants: 14,
      });
      assert.deepEqual(secondRun, firstRun);

      const variants = await prisma.productVariant.findMany();
      for (const variant of variants) {
        assert.ok(variant.stockQuantity >= 0, `Variant ${variant.sku} has negative stock`);
        assert.ok(
          variant.pricePaise <= variant.mrpPaise,
          `Variant ${variant.sku} pricePaise exceeds mrpPaise`,
        );
      }

      const products = await prisma.product.findMany({
        include: { variants: { where: { isActive: true } } },
      });
      for (const product of products) {
        assert.ok(product.variants.length > 0, `Product ${product.slug} has no active variants`);
        const expectedMin = product.variants.reduce(
          (min, v) => (v.pricePaise < min ? v.pricePaise : min),
          product.variants[0]!.pricePaise,
        );
        assert.equal(
          product.minPricePaise,
          expectedMin,
          `Product ${product.slug} minPricePaise mismatch`,
        );
      }
    } finally {
      await prisma.$disconnect();
    }
  });
});
