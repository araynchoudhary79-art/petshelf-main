import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { QueueProducerService } from "../../infra/queues/queue-producer.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import type { ProductsService } from "../catalog/products.service.js";
import { CreateSellerVariantSchema } from "./dto/seller-portal.openapi.dto.js";
import { SellerProductsService } from "./seller-products.service.js";

const USER_ID = "40000000-0000-4000-8000-000000000002";
const SELLER_ID = "50000000-0000-4000-8000-000000000001";
const OTHER_SELLER_ID = "50000000-0000-4000-8000-000000000099";
const CAT_ID = "20000000-0000-4000-8000-000000000002";
const BRAND_ID = "30000000-0000-4000-8000-000000000001";
const PRODUCT_ID = "70000000-0000-4000-8000-000000000001";
const VARIANT_ID = "80000000-0000-4000-8000-000000000001";

const APPROVED_SELLER = {
  id: SELLER_ID,
  kycStatus: "APPROVED",
  isActive: true,
  user: { email: "jaipurpetworld@petshelf.in" },
};

const noopQueue = {
  enqueueNotification: async () => ({ queued: true, queue: "notifications" as const }),
} as unknown as QueueProducerService;

const noopPdp = {
  invalidateProductPdpCache: async () => undefined,
} as unknown as ProductsService;

describe("SellerProductsService", () => {
  it("blocks unapproved (PENDING/SUSPENDED) sellers with 403 ForbiddenException", async () => {
    const prisma = {
      seller: {
        findUnique: async () => ({ id: SELLER_ID, kycStatus: "PENDING", isActive: false }),
      },
    } as unknown as PrismaService;

    const service = new SellerProductsService(prisma, {} as AuditLogService, noopQueue, noopPdp);
    await assert.rejects(
      () => service.listProducts(USER_ID, { page: 1, limit: 20 }),
      ForbiddenException,
    );
  });

  it("creates product as DRAFT or PENDING_APPROVAL and rejects species mismatch", async () => {
    const auditActions: string[] = [];
    const prisma = {
      seller: { findUnique: async () => APPROVED_SELLER },
      category: { findUnique: async () => ({ id: CAT_ID, species: "DOG" }) },
      brand: { findUnique: async () => ({ id: BRAND_ID }) },
      product: { findUnique: async () => null },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          product: {
            create: async ({ data }: { data: Record<string, unknown> }) => ({
              id: PRODUCT_ID,
              ...data,
              variants: [],
              media: [],
              updatedAt: new Date("2026-12-26T10:00:00.000Z"),
            }),
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (entry: { action: string }) => {
        auditActions.push(entry.action);
      },
    } as unknown as AuditLogService;

    const service = new SellerProductsService(prisma, auditLog, noopQueue, noopPdp);
    const created = await service.createProduct(USER_ID, "SELLER", {
      categoryId: CAT_ID,
      brandId: BRAND_ID,
      title: "Royal Canin Maxi Adult",
      description: "Complete nutrition for large breed adult dogs.",
      species: "DOG",
      submitForModeration: true,
    });
    assert.equal(created.status, "PENDING_APPROVAL");
    assert.deepEqual(auditActions, ["SELLER_PRODUCT_CREATED"]);

    await assert.rejects(
      () =>
        service.createProduct(USER_ID, "SELLER", {
          categoryId: CAT_ID,
          brandId: BRAND_ID,
          title: "Cat Kibble Mismatch",
          description: "Complete nutrition for adult cats.",
          species: "CAT",
        }),
      BadRequestException,
    );
  });

  it("blocks sellers from self-approving products and enforces cross-seller IDOR isolation", async () => {
    const prisma = {
      seller: { findUnique: async () => APPROVED_SELLER },
      product: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === PRODUCT_ID
            ? { id: PRODUCT_ID, slug: "rc", sellerId: SELLER_ID }
            : { id: "other", slug: "other", sellerId: OTHER_SELLER_ID },
      },
      productVariant: {
        findUnique: async () => ({
          id: VARIANT_ID,
          product: { id: "other", slug: "other", title: "Other", sellerId: OTHER_SELLER_ID },
        }),
      },
    } as unknown as PrismaService;

    const service = new SellerProductsService(prisma, {} as AuditLogService, noopQueue, noopPdp);

    await assert.rejects(
      () => service.updateProduct(USER_ID, PRODUCT_ID, { status: "APPROVED" }),
      ForbiddenException,
    );
    await assert.rejects(
      () => service.updateProduct(USER_ID, "other", { title: "Hijack" }),
      ForbiddenException,
    );
    await assert.rejects(() => service.deleteProduct(USER_ID, "other"), ForbiddenException);
    await assert.rejects(
      () =>
        service.createVariant(USER_ID, "other", {
          sku: "SKU-1",
          label: "1 kg",
          mrpPaise: 50000,
          pricePaise: 45000,
          stockQuantity: 10,
          gstRateBps: 1800,
          isActive: true,
        }),
      ForbiddenException,
    );
    await assert.rejects(
      () => service.updateVariant(USER_ID, VARIANT_ID, { stockQuantity: 99 }),
      ForbiddenException,
    );
  });

  it("recomputes minPricePaise on variant create, invalidates PDP cache, rejects pricePaise > mrpPaise, and rejects duplicate SKU", async () => {
    const pipe = new ZodValidationPipe(CreateSellerVariantSchema);
    assert.throws(
      () =>
        pipe.transform({
          sku: "BAD-PRICE",
          label: "1 kg",
          mrpPaise: 50000,
          pricePaise: 60000,
          stockQuantity: 5,
        }),
      BadRequestException,
    );

    const invalidated: string[] = [];
    let updatedMinPrice: bigint | undefined;
    const prisma = {
      seller: { findUnique: async () => APPROVED_SELLER },
      product: {
        findUnique: async () => ({ id: PRODUCT_ID, slug: "rc-maxi", sellerId: SELLER_ID }),
      },
      productVariant: { findUnique: async () => null },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          productVariant: {
            create: async ({ data }: { data: Record<string, unknown> }) => ({
              id: VARIANT_ID,
              ...data,
            }),
            findMany: async () => [
              { pricePaise: 85500n, isActive: true },
              { pricePaise: 239900n, isActive: true },
              { pricePaise: 100n, isActive: false },
            ],
          },
          product: {
            update: async ({ data }: { data: { minPricePaise: bigint } }) => {
              updatedMinPrice = data.minPricePaise;
            },
          },
        }),
    } as unknown as PrismaService;

    const pdp = {
      invalidateProductPdpCache: async (slug: string) => {
        invalidated.push(slug);
      },
    } as unknown as ProductsService;

    const service = new SellerProductsService(prisma, {} as AuditLogService, noopQueue, pdp);
    const created = await service.createVariant(USER_ID, PRODUCT_ID, {
      sku: "RC-1KG",
      label: "1 kg",
      mrpPaise: 95000,
      pricePaise: 85500,
      stockQuantity: 20,
      gstRateBps: 1800,
      isActive: true,
    });
    assert.equal(created.pricePaise, 85500);
    assert.equal(updatedMinPrice, 85500n);
    assert.deepEqual(invalidated, ["rc-maxi"]);

    const dupPrisma = {
      seller: { findUnique: async () => APPROVED_SELLER },
      product: {
        findUnique: async () => ({ id: PRODUCT_ID, slug: "rc-maxi", sellerId: SELLER_ID }),
      },
      productVariant: { findUnique: async () => ({ id: "existing" }) },
    } as unknown as PrismaService;
    const dupService = new SellerProductsService(dupPrisma, {} as AuditLogService, noopQueue, pdp);
    await assert.rejects(
      () =>
        dupService.createVariant(USER_ID, PRODUCT_ID, {
          sku: "RC-1KG",
          label: "1 kg",
          mrpPaise: 95000,
          pricePaise: 85500,
          stockQuantity: 20,
          gstRateBps: 1800,
          isActive: true,
        }),
      ConflictException,
    );
  });

  it("enqueues SELLER_LOW_STOCK_ALERT on threshold crossing (10->4) and zero stock, skips 15->10, and invalidates PDP", async () => {
    const alerts: Array<{ jobId?: string; template: string; stockQuantity: number }> = [];
    const invalidated: string[] = [];

    const makePrisma = (prevStock: number) =>
      ({
        seller: { findUnique: async () => APPROVED_SELLER },
        productVariant: {
          findUnique: async () => ({
            id: VARIANT_ID,
            productId: PRODUCT_ID,
            sku: "RC-1KG",
            variantName: "1 kg",
            attributes: {},
            mrpPaise: 95000n,
            pricePaise: 85500n,
            stockQuantity: prevStock,
            weightGrams: 1000,
            isActive: true,
            product: {
              id: PRODUCT_ID,
              slug: "rc-maxi",
              title: "Royal Canin Maxi",
              sellerId: SELLER_ID,
            },
          }),
        },
        $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
          fn({
            productVariant: {
              update: async ({ data }: { data: Record<string, unknown> }) => ({
                id: VARIANT_ID,
                productId: PRODUCT_ID,
                sku: "RC-1KG",
                variantName: "1 kg",
                mrpPaise: 95000n,
                pricePaise: 85500n,
                stockQuantity: data.stockQuantity as number,
                weightGrams: 1000,
                isActive: true,
              }),
              findMany: async () => [{ pricePaise: 85500n, isActive: true }],
            },
            product: { update: async () => undefined },
          }),
      }) as unknown as PrismaService;

    const queue = {
      enqueueNotification: async (
        payload: { template: string; data: { stockQuantity: number } },
        opts?: { jobId?: string },
      ) => {
        alerts.push({
          ...(opts?.jobId ? { jobId: opts.jobId } : {}),
          template: payload.template,
          stockQuantity: payload.data.stockQuantity,
        });
        return { queued: true, queue: "notifications" as const };
      },
    } as unknown as QueueProducerService;

    const pdp = {
      invalidateProductPdpCache: async (slug: string) => {
        invalidated.push(slug);
      },
    } as unknown as ProductsService;

    const audit = { record: async () => undefined } as unknown as AuditLogService;

    // 10 -> 4 (threshold 5) => triggers alert
    await new SellerProductsService(makePrisma(10), audit, queue, pdp).updateVariantInventory(
      USER_ID,
      "SELLER",
      VARIANT_ID,
      { stockQuantity: 4, lowStockThreshold: 5 },
    );
    // 15 -> 10 (threshold 5) => no alert
    await new SellerProductsService(makePrisma(15), audit, queue, pdp).updateVariantInventory(
      USER_ID,
      "SELLER",
      VARIANT_ID,
      { stockQuantity: 10, lowStockThreshold: 5 },
    );
    // 3 -> 0 (already below threshold, hit 0) => triggers out-of-stock alert
    await new SellerProductsService(makePrisma(3), audit, queue, pdp).updateVariantInventory(
      USER_ID,
      "SELLER",
      VARIANT_ID,
      { stockQuantity: 0, lowStockThreshold: 5 },
    );

    assert.deepEqual(alerts, [
      { jobId: `low-stock:${VARIANT_ID}:4`, template: "SELLER_LOW_STOCK_ALERT", stockQuantity: 4 },
      { jobId: `low-stock:${VARIANT_ID}:0`, template: "SELLER_LOW_STOCK_ALERT", stockQuantity: 0 },
    ]);
    assert.equal(invalidated.length, 3);
  });
});
