import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import type { BrandsService } from "../catalog/brands.service.js";
import type { CategoriesService } from "../catalog/categories.service.js";
import type { ProductsService } from "../catalog/products.service.js";
import { AdminCatalogService } from "./admin-catalog.service.js";
import { AdminModerateProductSchema } from "./dto/admin.openapi.dto.js";

const ADMIN_ID = "40000000-0000-4000-8000-000000000001";
const PRODUCT_ID = "70000000-0000-4000-8000-000000000001";
const CAT_ID = "20000000-0000-4000-8000-000000000001";

const noopPdp = {
  invalidateProductPdpCache: async () => undefined,
} as unknown as ProductsService;

describe("AdminCatalogService", () => {
  it("approves PENDING_APPROVAL product, writes audit log, and invalidates PDP cache", async () => {
    const auditActions: string[] = [];
    const invalidated: string[] = [];
    const prisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          product: {
            findUnique: async () => ({
              id: PRODUCT_ID,
              slug: "royal-canin-maxi",
              status: "PENDING_APPROVAL",
              seller: { id: "s1", kycStatus: "APPROVED" },
              variants: [{ id: "v1" }],
            }),
            update: async ({
              data,
            }: {
              data: { status: string; rejectionReason: string | null };
            }) => ({
              id: PRODUCT_ID,
              slug: "royal-canin-maxi",
              ...data,
            }),
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (e: { action: string }) => {
        auditActions.push(e.action);
      },
    } as unknown as AuditLogService;

    const pdp = {
      invalidateProductPdpCache: async (slug: string) => {
        invalidated.push(slug);
      },
    } as unknown as ProductsService;

    const service = new AdminCatalogService(
      prisma,
      auditLog,
      {} as CategoriesService,
      {} as BrandsService,
      pdp,
    );
    const res = await service.moderateProduct(ADMIN_ID, PRODUCT_ID, { status: "APPROVED" });
    assert.equal(res.status, "APPROVED");
    assert.deepEqual(auditActions, ["PRODUCT_MODERATED"]);
    assert.deepEqual(invalidated, ["royal-canin-maxi"]);
  });

  it("blocks approving 0-variant or unapproved-seller products, requires reason for REJECTED/ARCHIVED, and returns 409 on no-op", async () => {
    const pipe = new ZodValidationPipe(AdminModerateProductSchema);
    assert.throws(() => pipe.transform({ status: "REJECTED" }), BadRequestException);
    assert.throws(() => pipe.transform({ status: "ARCHIVED" }), BadRequestException);

    const noVariantPrisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          product: {
            findUnique: async () => ({
              id: PRODUCT_ID,
              status: "PENDING_APPROVAL",
              seller: { id: "s1", kycStatus: "APPROVED" },
              variants: [],
            }),
          },
        }),
    } as unknown as PrismaService;
    const s1 = new AdminCatalogService(
      noVariantPrisma,
      {} as AuditLogService,
      {} as CategoriesService,
      {} as BrandsService,
      noopPdp,
    );
    await assert.rejects(
      () => s1.moderateProduct(ADMIN_ID, PRODUCT_ID, { status: "APPROVED" }),
      BadRequestException,
    );

    const unapprovedSellerPrisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          product: {
            findUnique: async () => ({
              id: PRODUCT_ID,
              status: "PENDING_APPROVAL",
              seller: { id: "s1", kycStatus: "PENDING" },
              variants: [{ id: "v1" }],
            }),
          },
        }),
    } as unknown as PrismaService;
    const s2 = new AdminCatalogService(
      unapprovedSellerPrisma,
      {} as AuditLogService,
      {} as CategoriesService,
      {} as BrandsService,
      noopPdp,
    );
    await assert.rejects(
      () => s2.moderateProduct(ADMIN_ID, PRODUCT_ID, { status: "APPROVED" }),
      BadRequestException,
    );

    const noopPrisma = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          product: {
            findUnique: async () => ({
              id: PRODUCT_ID,
              status: "APPROVED",
              seller: { id: "s1", kycStatus: "APPROVED" },
              variants: [{ id: "v1" }],
            }),
          },
        }),
    } as unknown as PrismaService;
    const s3 = new AdminCatalogService(
      noopPrisma,
      {} as AuditLogService,
      {} as CategoriesService,
      {} as BrandsService,
      noopPdp,
    );
    await assert.rejects(
      () => s3.moderateProduct(ADMIN_ID, PRODUCT_ID, { status: "APPROVED" }),
      ConflictException,
    );
  });

  it("creates/updates categories and brands, invalidates Redis caches, and rejects duplicate slugs", async () => {
    let catInvalidated = 0;
    let brandInvalidated = 0;
    const auditActions: string[] = [];

    const prisma = {
      category: {
        findUnique: async ({ where }: { where: { slug?: string; id?: string } }) =>
          where.id === CAT_ID ? { id: CAT_ID, slug: "dogs", species: "DOG" } : null,
      },
      brand: {
        findUnique: async () => null,
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          category: {
            create: async ({ data }: { data: Record<string, unknown> }) => ({
              id: CAT_ID,
              ...data,
            }),
            update: async ({ data }: { data: Record<string, unknown> }) => ({
              id: CAT_ID,
              ...data,
            }),
          },
          brand: {
            create: async ({ data }: { data: Record<string, unknown> }) => ({ id: "b1", ...data }),
          },
        }),
    } as unknown as PrismaService;

    const auditLog = {
      record: async (e: { action: string }) => {
        auditActions.push(e.action);
      },
    } as unknown as AuditLogService;
    const categoriesService = {
      invalidateCategoriesCache: async () => {
        catInvalidated++;
      },
    } as unknown as CategoriesService;
    const brandsService = {
      invalidateBrandsCache: async () => {
        brandInvalidated++;
      },
    } as unknown as BrandsService;

    const service = new AdminCatalogService(
      prisma,
      auditLog,
      categoriesService,
      brandsService,
      noopPdp,
    );
    await service.createCategory(ADMIN_ID, { name: "Dog Toys", species: "DOG" });
    await service.updateCategory(ADMIN_ID, CAT_ID, { name: "Dogs Updated" });
    await service.createBrand(ADMIN_ID, { name: "Acana" });

    assert.equal(catInvalidated, 2);
    assert.equal(brandInvalidated, 1);
    assert.deepEqual(auditActions, ["CATEGORY_CREATED", "CATEGORY_UPDATED", "BRAND_CREATED"]);

    const dupBrandPrisma = {
      brand: { findUnique: async () => ({ id: "existing" }) },
    } as unknown as PrismaService;
    const dupService = new AdminCatalogService(
      dupBrandPrisma,
      auditLog,
      categoriesService,
      brandsService,
      noopPdp,
    );
    await assert.rejects(
      () => dupService.createBrand(ADMIN_ID, { name: "Acana" }),
      ConflictException,
    );
  });
});
