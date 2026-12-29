import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException } from "@nestjs/common";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import type { PrismaService } from "../../infra/prisma.service.js";
import { ProductsQuerySchema } from "../catalog/dto/catalog.openapi.dto.js";
import { PostgresSearchService } from "./postgres-search.service.js";

const JAIPUR_ID = "10000000-0000-4000-8000-000000000001";
const PIN_ID = "10000000-0000-4000-8000-000000000021";
const PARENT_CAT = "20000000-0000-4000-8000-000000000001";
const CHILD_CAT = "20000000-0000-4000-8000-000000000002";
const BRAND_ID = "30000000-0000-4000-8000-000000000001";

const SAMPLE_ROW = {
  id: "70000000-0000-4000-8000-000000000001",
  slug: "royal-canin-maxi-adult",
  title: "Royal Canin Maxi Adult Dry Dog Food",
  species: "DOG",
  minPricePaise: 85500n,
  avgRating: 4.6,
  reviewCount: 38,
  brand: { id: BRAND_ID, name: "Royal Canin", slug: "royal-canin" },
  seller: {
    id: "s1",
    businessName: "Jaipur Pet World",
    slug: "jaipur-pet-world",
    kycStatus: "APPROVED",
  },
  variants: [{ pricePaise: 85500n, mrpPaise: 95000n, stockQuantity: 10 }],
  media: [{ url: "https://cdn.petshelf.in/products/rc.webp" }],
};

describe("PostgresSearchService", () => {
  it("returns empty paginated result for unknown or unserviceable pincode", async () => {
    const prisma = {
      serviceablePincode: { findUnique: async () => null },
    } as unknown as PrismaService;
    const service = new PostgresSearchService(prisma);
    const res = await service.searchProducts({ pincode: "110001", page: 1, limit: 20 });
    assert.deepEqual(res, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  });

  it("applies strict APPROVED/city/PIN, parent category expansion, facet filters, and sorting", async () => {
    let capturedWhere: Record<string, unknown> = {};
    let capturedOrderBy: unknown;

    const prisma = {
      serviceablePincode: {
        findUnique: async () => ({ id: PIN_ID, isServiceable: true }),
      },
      category: {
        findMany: async () => [{ id: CHILD_CAT }],
      },
      product: {
        findMany: async ({
          where,
          orderBy,
        }: {
          where: Record<string, unknown>;
          orderBy: unknown;
        }) => {
          capturedWhere = where;
          capturedOrderBy = orderBy;
          return [SAMPLE_ROW];
        },
        count: async () => 1,
      },
    } as unknown as PrismaService;

    const service = new PostgresSearchService(prisma);
    const res = await service.searchProducts({
      pincode: "302021",
      species: "DOG",
      categoryId: PARENT_CAT,
      brandId: BRAND_ID,
      minPrice: 50000,
      maxPrice: 150000,
      inStock: true,
      sort: "price_asc",
      page: 1,
      limit: 20,
    });

    assert.equal(capturedWhere.status, "APPROVED");
    assert.deepEqual(capturedWhere.categoryId, { in: [PARENT_CAT, CHILD_CAT] });
    assert.deepEqual(capturedWhere.seller, {
      kycStatus: "APPROVED",
      isActive: true,
      serviceAreas: { some: { isActive: true, pincodeId: PIN_ID } },
    });
    assert.deepEqual(capturedOrderBy, { minPricePaise: "asc" });
    assert.equal(res.meta.total, 1);
    assert.equal(res.data[0]?.discountPercent, 10);
    assert.equal(res.data[0]?.inStock, true);
    assert.equal(res.data[0]?.seller.storeName, "Jaipur Pet World");
  });

  it("uses parameterized GIN-indexable trigram (%) FTS query path when q is provided", async () => {
    let rawCalls = 0;
    const sqlStrings: string[] = [];
    const prisma = {
      serviceablePincode: { findUnique: async () => null },
      $queryRaw: async (sql: { sql?: string; strings?: readonly string[] }) => {
        rawCalls++;
        sqlStrings.push(sql.sql ?? sql.strings?.join("?") ?? "");
        if (rawCalls === 1) return [{ total: 1n }];
        return [{ id: SAMPLE_ROW.id }];
      },
      product: {
        findMany: async () => [SAMPLE_ROW],
      },
    } as unknown as PrismaService;

    const service = new PostgresSearchService(prisma);
    const res = await service.searchProducts({
      cityId: JAIPUR_ID,
      q: "royal canin",
      sort: "relevance",
      page: 1,
      limit: 20,
    });

    assert.equal(rawCalls, 2);
    assert.match(sqlStrings[0] ?? "", /p\.title % /);
    assert.doesNotMatch(sqlStrings[0] ?? "", /ILIKE/);
    assert.doesNotMatch(sqlStrings[0] ?? "", /similarity\(p\.title, .*\) >=/);
    assert.equal(res.meta.total, 1);
    assert.equal(res.data[0]?.id, SAMPLE_ROW.id);
  });

  it("rejects minPrice > maxPrice and malformed pincode via ProductsQuerySchema", () => {
    const pipe = new ZodValidationPipe(ProductsQuerySchema);
    assert.throws(
      () => pipe.transform({ minPrice: "2000", maxPrice: "1000" }),
      BadRequestException,
    );
    assert.throws(() => pipe.transform({ pincode: "3020" }), BadRequestException);
  });

  it("treats whitespace-only q as browse mode and returns empty data for out-of-range pages", async () => {
    let findManyCalled = false;
    const prisma = {
      product: {
        count: async () => 5,
        findMany: async () => {
          findManyCalled = true;
          return [];
        },
      },
    } as unknown as PrismaService;

    const service = new PostgresSearchService(prisma);
    const res = await service.searchProducts({ q: "   ", page: 3, limit: 20 });
    assert.deepEqual(res, { data: [], meta: { page: 3, limit: 20, total: 5, totalPages: 1 } });
    assert.equal(findManyCalled, false);
  });
});
