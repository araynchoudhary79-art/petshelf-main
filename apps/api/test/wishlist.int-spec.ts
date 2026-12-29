import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { NotFoundException } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { WishlistService } from "../src/modules/wishlist/wishlist.service.js";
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
let wishlistService: WishlistService;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  wishlistService = new WishlistService(prisma as unknown as PrismaService);
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("WishlistService integration (PostgreSQL 16)", () => {
  it("supports idempotent CRUD and enforces cross-user IDOR isolation", async () => {
    const city = await createTestCity(prisma);
    const { seller } = await createTestSeller(prisma, city.id);
    const category = await createTestCategory(prisma);
    const { product } = await createTestProductWithVariant(prisma, {
      sellerId: seller.id,
      categoryId: category.id,
      mrpPaise: 60000n,
      pricePaise: 49900n,
      stockQuantity: 10,
    });

    const userA = await prisma.user.create({
      data: {
        email: `wish-a-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "Wish User A",
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: `wish-b-${randomUUID().slice(0, 8)}@petshelf.test`,
        passwordHash: "hash",
        fullName: "Wish User B",
      },
    });

    await assert.rejects(
      () => wishlistService.add(userA.id, randomUUID()),
      (err: unknown) => err instanceof NotFoundException,
    );

    const added1 = await wishlistService.add(userA.id, product.id);
    const added2 = await wishlistService.add(userA.id, product.id);
    assert.equal(added1.id, added2.id);

    assert.equal((await wishlistService.list(userA.id)).length, 1);
    assert.equal((await wishlistService.list(userB.id)).length, 0);

    await assert.rejects(
      () => wishlistService.remove(userB.id, product.id),
      (err: unknown) => err instanceof NotFoundException,
    );

    const deleted = await wishlistService.remove(userA.id, product.id);
    assert.equal(deleted.deleted, true);
    assert.equal((await wishlistService.list(userA.id)).length, 0);
  });
});
