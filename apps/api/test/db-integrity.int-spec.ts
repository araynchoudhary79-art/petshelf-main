import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  setupPostgresTestHarness,
  type PostgresTestHarness,
} from "./helpers/postgres-test-harness.js";
import {
  createTestCategory,
  createTestCity,
  createTestProductWithVariant,
  createTestSeller,
} from "./helpers/test-factories.js";

let harness: PostgresTestHarness;
let prisma: PrismaClient;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("Database integrity constraints (0001_initial_migration)", () => {
  it("enforces chk_stock_non_negative (stock_quantity >= 0)", async () => {
    const city = await createTestCity(prisma);
    const { seller } = await createTestSeller(prisma, city.id);
    const category = await createTestCategory(prisma);

    const { product, variant } = await createTestProductWithVariant(prisma, {
      sellerId: seller.id,
      categoryId: category.id,
      mrpPaise: 50000n,
      pricePaise: 45000n,
      stockQuantity: 0,
    });
    assert.equal(variant.stockQuantity, 0);

    await assert.rejects(
      async () =>
        prisma.productVariant.create({
          data: {
            productId: product.id,
            sku: `NEG-${randomUUID().slice(0, 8)}`,
            variantName: "Bad Stock",
            mrpPaise: 50000n,
            pricePaise: 45000n,
            stockQuantity: -1,
          },
        }),
      /chk_stock_non_negative|23514/,
    );
  });

  it("enforces chk_price_lte_mrp (price_paise <= mrp_paise)", async () => {
    const city = await createTestCity(prisma);
    const { seller } = await createTestSeller(prisma, city.id);
    const category = await createTestCategory(prisma);

    const { product } = await createTestProductWithVariant(prisma, {
      sellerId: seller.id,
      categoryId: category.id,
      mrpPaise: 50000n,
      pricePaise: 50000n,
      stockQuantity: 5,
    });

    await assert.rejects(
      async () =>
        prisma.productVariant.create({
          data: {
            productId: product.id,
            sku: `OVER-MRP-${randomUUID().slice(0, 8)}`,
            variantName: "Invalid Price",
            mrpPaise: 45000n,
            pricePaise: 50000n,
            stockQuantity: 1,
          },
        }),
      /chk_price_lte_mrp|23514/,
    );
  });

  it("enforces unique SKU (P2002) and seller foreign key (P2003)", async () => {
    const city = await createTestCity(prisma);
    const { seller } = await createTestSeller(prisma, city.id);
    const category = await createTestCategory(prisma);
    const sku = `DUP-${randomUUID().slice(0, 8)}`;

    const { product } = await createTestProductWithVariant(prisma, {
      sellerId: seller.id,
      categoryId: category.id,
      mrpPaise: 50000n,
      pricePaise: 40000n,
      stockQuantity: 2,
      sku,
    });

    await assert.rejects(
      async () =>
        prisma.productVariant.create({
          data: {
            productId: product.id,
            sku,
            variantName: "Duplicate SKU",
            mrpPaise: 50000n,
            pricePaise: 40000n,
            stockQuantity: 2,
          },
        }),
      (err: unknown) => (err as { code?: string }).code === "P2002",
    );

    await assert.rejects(
      async () =>
        prisma.product.create({
          data: {
            sellerId: randomUUID(),
            categoryId: category.id,
            title: "Orphan Product",
            slug: `orphan-${randomUUID().slice(0, 8)}`,
            description: "Invalid seller FK",
            species: "DOG",
          },
        }),
      (err: unknown) => (err as { code?: string }).code === "P2003",
    );
  });
});
