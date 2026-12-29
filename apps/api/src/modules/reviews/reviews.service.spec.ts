import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { PrismaService } from "../../infra/prisma.service.js";
import type { AuditLogService } from "../audit/audit-log.service.js";
import { ReviewsService } from "./reviews.service.js";

function createHarness() {
  const products = new Map<string, { id: string; avgRating: number; reviewCount: number }>([
    ["prod-1", { id: "prod-1", avgRating: 0, reviewCount: 0 }],
  ]);
  const deliveredByUser = new Map<string, string>();
  const reviews: Array<{
    id: string;
    userId: string;
    productId: string;
    rating: number;
    title: string | null;
    comment: string | null;
    isVerifiedPurchase: boolean;
    createdAt: Date;
    user: { fullName: string };
  }> = [];
  const auditActions: string[] = [];

  const prisma = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(prisma),
    product: {
      findUnique: async (args: { where: { id: string } }) => products.get(args.where.id) ?? null,
      update: async (args: {
        where: { id: string };
        data: { avgRating: number; reviewCount: number };
      }) => {
        const p = products.get(args.where.id);
        if (p) {
          p.avgRating = args.data.avgRating;
          p.reviewCount = args.data.reviewCount;
        }
        return p;
      },
    },
    subOrder: {
      findFirst: async (args: { where: { order: { userId: string } } }) => {
        const id = deliveredByUser.get(args.where.order.userId);
        return id ? { id } : null;
      },
    },
    review: {
      count: async (args: { where: { productId: string } }) =>
        reviews.filter((r) => r.productId === args.where.productId).length,
      findMany: async (args: { where: { productId: string }; skip: number; take: number }) =>
        reviews
          .filter((r) => r.productId === args.where.productId)
          .slice(args.skip, args.skip + args.take),
      create: async (args: {
        data: {
          userId: string;
          productId: string;
          rating: number;
          title: string | null;
          comment: string | null;
          isVerifiedPurchase: boolean;
        };
      }) => {
        if (
          reviews.some((r) => r.userId === args.data.userId && r.productId === args.data.productId)
        ) {
          throw Object.assign(new Error("Unique constraint"), { code: "P2002" });
        }
        const row = {
          id: `rev-${reviews.length + 1}`,
          ...args.data,
          createdAt: new Date(),
          user: { fullName: `Name ${args.data.userId}` },
        };
        reviews.push(row);
        return row;
      },
      aggregate: async (args: { where: { productId: string } }) => {
        const matching = reviews.filter((r) => r.productId === args.where.productId);
        const sum = matching.reduce((acc, r) => acc + r.rating, 0);
        return {
          _avg: { rating: matching.length ? sum / matching.length : 0 },
          _count: { rating: matching.length },
        };
      },
    },
  };

  const auditLogService = {
    record: async (input: { action: string }) => {
      auditActions.push(input.action);
      return {};
    },
  } as unknown as AuditLogService;

  const service = new ReviewsService(prisma as unknown as PrismaService, auditLogService);
  return { service, products, deliveredByUser, auditActions };
}

describe("ReviewsService", () => {
  it("returns 404 for missing product on list and create", async () => {
    const { service } = createHarness();
    await assert.rejects(
      () => service.listForProduct("missing", { page: 1, limit: 10 }),
      (err: unknown) => err instanceof NotFoundException,
    );
    await assert.rejects(
      () =>
        service.createForProduct(
          "missing",
          { userId: "u1", role: "CUSTOMER" },
          { rating: 5 },
          null,
        ),
      (err: unknown) => err instanceof NotFoundException,
    );
  });

  it("blocks unpurchased user with 403 VERIFIED_PURCHASE_REQUIRED", async () => {
    const { service } = createHarness();
    await assert.rejects(
      () =>
        service.createForProduct("prod-1", { userId: "u1", role: "CUSTOMER" }, { rating: 5 }, null),
      (err: unknown) => err instanceof ForbiddenException,
    );
  });

  it("allows DELIVERED purchaser, updates avgRating/reviewCount, and rejects duplicate with 409", async () => {
    const { service, products, deliveredByUser, auditActions } = createHarness();
    deliveredByUser.set("u1", "sub-1");
    deliveredByUser.set("u2", "sub-2");

    await service.createForProduct(
      "prod-1",
      { userId: "u1", role: "CUSTOMER" },
      { rating: 5, title: "Great" },
      "127.0.0.1",
    );
    assert.equal(products.get("prod-1")?.avgRating, 5);
    assert.equal(products.get("prod-1")?.reviewCount, 1);
    assert.ok(auditActions.includes("REVIEW_CREATED"));

    await assert.rejects(
      () =>
        service.createForProduct(
          "prod-1",
          { userId: "u1", role: "CUSTOMER" },
          { rating: 3 },
          "127.0.0.1",
        ),
      (err: unknown) => err instanceof ConflictException,
    );

    await service.createForProduct(
      "prod-1",
      { userId: "u2", role: "CUSTOMER" },
      { rating: 3 },
      "127.0.0.1",
    );
    assert.equal(products.get("prod-1")?.avgRating, 4);
    assert.equal(products.get("prod-1")?.reviewCount, 2);

    const page = await service.listForProduct("prod-1", { page: 1, limit: 1 });
    assert.equal(page.items.length, 1);
    assert.equal(page.pagination.total, 2);
    assert.equal(page.pagination.totalPages, 2);
  });
});
