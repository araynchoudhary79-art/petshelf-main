import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { randomUUID } from "node:crypto";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import type { PrismaClient, SubOrderStatus } from "@prisma/client";
import type { PrismaService } from "../src/infra/prisma.service.js";
import { AuditLogService } from "../src/modules/audit/audit-log.service.js";
import { ReviewsService } from "../src/modules/reviews/reviews.service.js";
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
let reviewsService: ReviewsService;

before(async () => {
  harness = await setupPostgresTestHarness();
  prisma = harness.prisma;
  const prismaService = prisma as unknown as PrismaService;
  reviewsService = new ReviewsService(prismaService, new AuditLogService(prismaService));
});

after(async () => {
  if (harness) {
    await harness.teardown();
  }
});

describe("ReviewsService integration (PostgreSQL 16)", () => {
  it("enforces verified-purchase gating, atomic avgRating/reviewCount, duplicate 409, and zero PII", async () => {
    const city = await createTestCity(prisma);
    const { seller } = await createTestSeller(prisma, city.id);
    const category = await createTestCategory(prisma);
    const { product, variant } = await createTestProductWithVariant(prisma, {
      sellerId: seller.id,
      categoryId: category.id,
      mrpPaise: 50000n,
      pricePaise: 40000n,
      stockQuantity: 20,
    });

    const mkCustomer = (label: string) =>
      prisma.user.create({
        data: {
          email: `rev-${label}-${randomUUID().slice(0, 8)}@petshelf.test`,
          phone: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`,
          passwordHash: "hash",
          fullName: `Reviewer ${label}`,
        },
      });

    const mkOrder = async (userId: string, status: SubOrderStatus) => {
      const order = await prisma.order.create({
        data: {
          orderNumber: `PS-${randomUUID().slice(0, 8)}`,
          userId,
          cityId: city.id,
          idempotencyKey: randomUUID(),
          status: status === "DELIVERED" ? "COMPLETED" : "CONFIRMED",
          subtotalPaise: 40000n,
          deliveryFeePaise: 0n,
          totalPaise: 40000n,
          addressSnapshot: { line1: "MI Road", pincode: "302001" },
        },
      });
      const subOrder = await prisma.subOrder.create({
        data: {
          subOrderNumber: `SUB-${randomUUID().slice(0, 8)}`,
          orderId: order.id,
          sellerId: seller.id,
          status,
          subtotalPaise: 40000n,
          deliveryFeePaise: 0n,
          commissionBps: 1200,
          commissionPaise: 4800n,
          sellerNetPaise: 35200n,
        },
      });
      await prisma.orderItem.create({
        data: {
          subOrderId: subOrder.id,
          variantId: variant.id,
          productTitle: product.title,
          variantName: variant.variantName,
          sku: variant.sku,
          quantity: 1,
          unitMrpPaise: 50000n,
          unitPricePaise: 40000n,
          lineTotalPaise: 40000n,
        },
      });
    };

    const unpurchased = await mkCustomer("unpurchased");
    const shipped = await mkCustomer("shipped");
    const delivered1 = await mkCustomer("deliv1");
    const delivered2 = await mkCustomer("deliv2");

    await mkOrder(shipped.id, "SHIPPED");
    await mkOrder(delivered1.id, "DELIVERED");
    await mkOrder(delivered2.id, "DELIVERED");

    // 1. Unpurchased -> 403
    await assert.rejects(
      () =>
        reviewsService.createForProduct(
          product.id,
          { userId: unpurchased.id, role: "CUSTOMER" },
          { rating: 5 },
          "127.0.0.1",
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );

    // 2. Non-DELIVERED sub-order -> 403
    await assert.rejects(
      () =>
        reviewsService.createForProduct(
          product.id,
          { userId: shipped.id, role: "CUSTOMER" },
          { rating: 5 },
          "127.0.0.1",
        ),
      (err: unknown) => err instanceof ForbiddenException,
    );

    // 3. First DELIVERED purchaser -> 201, avgRating=5, reviewCount=1
    const r1 = await reviewsService.createForProduct(
      product.id,
      { userId: delivered1.id, role: "CUSTOMER" },
      { rating: 5, title: "Awesome", comment: "Loved it" },
      "127.0.0.1",
    );
    assert.equal(r1.isVerifiedPurchase, true);
    assert.equal(r1.reviewerName, "Reviewer deliv1");
    assert.equal("email" in r1, false);
    assert.equal("phone" in r1, false);

    let updatedProduct = await prisma.product.findUnique({ where: { id: product.id } });
    assert.equal(Number(updatedProduct?.avgRating), 5);
    assert.equal(updatedProduct?.reviewCount, 1);

    // 4. Duplicate review -> 409
    await assert.rejects(
      () =>
        reviewsService.createForProduct(
          product.id,
          { userId: delivered1.id, role: "CUSTOMER" },
          { rating: 4 },
          "127.0.0.1",
        ),
      (err: unknown) => err instanceof ConflictException,
    );

    // 5. Second DELIVERED purchaser -> rating 3 -> avgRating=4, reviewCount=2
    await reviewsService.createForProduct(
      product.id,
      { userId: delivered2.id, role: "CUSTOMER" },
      { rating: 3, title: "Okay" },
      "127.0.0.1",
    );
    updatedProduct = await prisma.product.findUnique({ where: { id: product.id } });
    assert.equal(Number(updatedProduct?.avgRating), 4);
    assert.equal(updatedProduct?.reviewCount, 2);

    // Paginated list with zero PII leaked
    const page1 = await reviewsService.listForProduct(product.id, { page: 1, limit: 1 });
    assert.equal(page1.items.length, 1);
    assert.equal(page1.pagination.total, 2);
    assert.equal(page1.pagination.totalPages, 2);
    const json = JSON.stringify(page1);
    assert.equal(json.includes("@petshelf.test"), false);
  });
});
