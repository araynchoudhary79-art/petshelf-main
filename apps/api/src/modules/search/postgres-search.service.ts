import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma.service.js";
import {
  CATALOG_SPECIES,
  type CatalogSpecies,
  type ProductSort,
  type ProductSummaryDto,
  type ProductsQuery,
} from "../catalog/dto/catalog.openapi.dto.js";
import type { ISearchService, PaginatedProductsResult } from "./search.interface.js";

type ProductSearchRow = Prisma.ProductGetPayload<{
  include: {
    brand: { select: { id: true; name: true; slug: true } };
    seller: { select: { id: true; businessName: true; slug: true; kycStatus: true } };
    variants: {
      where: { isActive: true };
      select: { pricePaise: true; mrpPaise: true; stockQuantity: true };
    };
    media: { where: { isPrimary: true }; take: 1; select: { url: true } };
  };
}>;

const PRODUCT_INCLUDE = {
  brand: { select: { id: true, name: true, slug: true } },
  seller: { select: { id: true, businessName: true, slug: true, kycStatus: true } },
  variants: {
    where: { isActive: true },
    select: { pricePaise: true, mrpPaise: true, stockQuantity: true },
  },
  media: { where: { isPrimary: true }, take: 1, select: { url: true } },
} satisfies Prisma.ProductInclude;

function toCatalogSpecies(species: string): CatalogSpecies {
  return (CATALOG_SPECIES as readonly string[]).includes(species)
    ? (species as CatalogSpecies)
    : "DOG";
}

function emptyResult(page: number, limit: number): PaginatedProductsResult {
  return { data: [], meta: { page, limit, total: 0, totalPages: 0 } };
}

@Injectable()
export class PostgresSearchService implements ISearchService {
  constructor(private readonly prisma: PrismaService) {}

  async searchProducts(query: ProductsQuery): Promise<PaginatedProductsResult> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const normalizedQ = query.q?.trim();
    const effectiveQ = normalizedQ && normalizedQ.length > 0 ? normalizedQ : undefined;
    const effectiveSort: ProductSort = query.sort ?? (effectiveQ ? "relevance" : "newest");

    let resolvedPincodeId: string | undefined;
    if (query.pincode) {
      const pin = await this.prisma.serviceablePincode.findUnique({
        where: { pincode: query.pincode },
        select: { id: true, isServiceable: true },
      });
      if (!pin || !pin.isServiceable) {
        return emptyResult(page, limit);
      }
      resolvedPincodeId = pin.id;
    }

    const categoryIds = await this.resolveCategoryIds(query.categoryId);

    if (effectiveQ) {
      return this.searchWithFts(
        { ...query, q: effectiveQ },
        effectiveSort,
        resolvedPincodeId,
        categoryIds,
        page,
        limit,
      );
    }

    return this.browseWithPrisma(query, effectiveSort, resolvedPincodeId, categoryIds, page, limit);
  }

  private async resolveCategoryIds(categoryId?: string): Promise<string[] | undefined> {
    if (!categoryId) return undefined;
    const children = await this.prisma.category.findMany({
      where: { parentId: categoryId },
      select: { id: true },
    });
    return [categoryId, ...children.map((c) => c.id)];
  }

  private buildOrderBy(sort: ProductSort): Prisma.ProductOrderByWithRelationInput {
    switch (sort) {
      case "price_asc":
        return { minPricePaise: "asc" };
      case "price_desc":
        return { minPricePaise: "desc" };
      case "rating":
        return { avgRating: "desc" };
      case "relevance":
      case "newest":
      default:
        return { createdAt: "desc" };
    }
  }

  private async browseWithPrisma(
    query: ProductsQuery,
    sort: ProductSort,
    pincodeId: string | undefined,
    categoryIds: string[] | undefined,
    page: number,
    limit: number,
  ): Promise<PaginatedProductsResult> {
    const sellerFilter: Prisma.SellerWhereInput = {
      kycStatus: "APPROVED",
      isActive: true,
      ...(pincodeId
        ? { serviceAreas: { some: { isActive: true, pincodeId } } }
        : query.cityId
          ? {
              OR: [
                { cityId: query.cityId },
                {
                  serviceAreas: {
                    some: {
                      isActive: true,
                      pincode: { cityId: query.cityId, isServiceable: true },
                    },
                  },
                },
              ],
            }
          : {}),
    };

    const where: Prisma.ProductWhereInput = {
      status: "APPROVED",
      seller: sellerFilter,
      ...(query.species ? { species: query.species } : {}),
      ...(categoryIds ? { categoryId: { in: categoryIds } } : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            minPricePaise: {
              ...(query.minPrice !== undefined ? { gte: BigInt(query.minPrice) } : {}),
              ...(query.maxPrice !== undefined ? { lte: BigInt(query.maxPrice) } : {}),
            },
          }
        : {}),
      ...(query.inStock
        ? { variants: { some: { isActive: true, stockQuantity: { gt: 0 } } } }
        : {}),
    };

    const total = await this.prisma.product.count({ where });
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    if (total === 0 || (page - 1) * limit >= total) {
      return { data: [], meta: { page, limit, total, totalPages } };
    }

    const rows = await this.prisma.product.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: this.buildOrderBy(sort),
      include: PRODUCT_INCLUDE,
    });

    return {
      data: rows.map((row) => this.toSummaryDto(row, query.lifeStage, query.breedSize)),
      meta: { page, limit, total, totalPages },
    };
  }

  private async searchWithFts(
    query: ProductsQuery,
    sort: ProductSort,
    pincodeId: string | undefined,
    categoryIds: string[] | undefined,
    page: number,
    limit: number,
  ): Promise<PaginatedProductsResult> {
    const q = query.q!;
    const conditions: Prisma.Sql[] = [
      Prisma.sql`p.status = 'APPROVED'`,
      Prisma.sql`s.kyc_status = 'APPROVED'`,
      Prisma.sql`s.is_active = true`,
      Prisma.sql`(
        to_tsvector('english', coalesce(p.title, '') || ' ' || coalesce(p.description, '')) @@ websearch_to_tsquery('english', ${q})
        OR p.title % ${q}
      )`,
    ];

    if (pincodeId) {
      conditions.push(Prisma.sql`EXISTS (
        SELECT 1 FROM seller_service_areas ssa
        WHERE ssa.seller_id = s.id AND ssa.is_active = true AND ssa.pincode_id = ${pincodeId}::uuid
      )`);
    } else if (query.cityId) {
      conditions.push(Prisma.sql`(
        s.city_id = ${query.cityId}::uuid
        OR EXISTS (
          SELECT 1 FROM seller_service_areas ssa
          JOIN serviceable_pincodes sp ON sp.id = ssa.pincode_id
          WHERE ssa.seller_id = s.id AND ssa.is_active = true AND sp.is_serviceable = true AND sp.city_id = ${query.cityId}::uuid
        )
      )`);
    }

    if (query.species) {
      conditions.push(Prisma.sql`p.species = ${query.species}::pet_species`);
    }
    if (categoryIds && categoryIds.length > 0) {
      conditions.push(
        Prisma.sql`p.category_id IN (${Prisma.join(categoryIds.map((id) => Prisma.sql`${id}::uuid`))})`,
      );
    }
    if (query.brandId) {
      conditions.push(Prisma.sql`p.brand_id = ${query.brandId}::uuid`);
    }
    if (query.minPrice !== undefined) {
      conditions.push(Prisma.sql`p.min_price_paise >= ${BigInt(query.minPrice)}`);
    }
    if (query.maxPrice !== undefined) {
      conditions.push(Prisma.sql`p.min_price_paise <= ${BigInt(query.maxPrice)}`);
    }
    if (query.inStock) {
      conditions.push(Prisma.sql`EXISTS (
        SELECT 1 FROM product_variants pv
        WHERE pv.product_id = p.id AND pv.is_active = true AND pv.stock_quantity > 0
      )`);
    }

    const whereSql = Prisma.join(conditions, " AND ");
    const orderSql =
      sort === "price_asc"
        ? Prisma.sql`p.min_price_paise ASC`
        : sort === "price_desc"
          ? Prisma.sql`p.min_price_paise DESC`
          : sort === "rating"
            ? Prisma.sql`p.avg_rating DESC`
            : sort === "newest"
              ? Prisma.sql`p.created_at DESC`
              : Prisma.sql`ts_rank(to_tsvector('english', coalesce(p.title, '') || ' ' || coalesce(p.description, '')), websearch_to_tsquery('english', ${q})) DESC, similarity(p.title, ${q}) DESC, p.avg_rating DESC`;

    const countRows = await this.prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
      SELECT COUNT(*)::bigint AS total
      FROM products p
      JOIN sellers s ON s.id = p.seller_id
      WHERE ${whereSql}
    `);
    const total = Number(countRows[0]?.total ?? 0n);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    if (total === 0 || (page - 1) * limit >= total) {
      return { data: [], meta: { page, limit, total, totalPages } };
    }

    const rankedIds = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT p.id
      FROM products p
      JOIN sellers s ON s.id = p.seller_id
      WHERE ${whereSql}
      ORDER BY ${orderSql}
      LIMIT ${limit} OFFSET ${(page - 1) * limit}
    `);

    const ids = rankedIds.map((r) => r.id);
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      include: PRODUCT_INCLUDE,
    });
    const rowById = new Map(rows.map((r) => [r.id, r]));
    const ordered = ids
      .map((id) => rowById.get(id))
      .filter((r): r is ProductSearchRow => Boolean(r));

    return {
      data: ordered.map((row) => this.toSummaryDto(row, query.lifeStage, query.breedSize)),
      meta: { page, limit, total, totalPages },
    };
  }

  private toSummaryDto(
    row: ProductSearchRow,
    lifeStage?: string,
    breedSize?: string,
  ): ProductSummaryDto {
    const lowest =
      row.variants.length > 0
        ? row.variants.reduce(
            (min, v) => (v.pricePaise < min.pricePaise ? v : min),
            row.variants[0]!,
          )
        : null;
    const pricePaise = lowest ? Number(lowest.pricePaise) : Number(row.minPricePaise);
    const mrpPaise = lowest ? Number(lowest.mrpPaise) : pricePaise;
    const discountPercent =
      mrpPaise > pricePaise ? Math.round(((mrpPaise - pricePaise) / mrpPaise) * 100) : 0;
    const avgRating = Number(row.avgRating);

    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      species: toCatalogSpecies(row.species),
      lifeStage: lifeStage ?? "ALL",
      breedSize: breedSize ?? "ALL",
      pricePaise,
      minPricePaise: Number(row.minPricePaise),
      mrpPaise,
      discountPercent,
      inStock: row.variants.some((v) => v.stockQuantity > 0),
      brand: row.brand,
      seller: {
        id: row.seller.id,
        storeName: row.seller.businessName,
        rating: avgRating,
        isVerified: row.seller.kycStatus === "APPROVED",
      },
      rating: { average: avgRating, count: row.reviewCount },
      reviewCount: row.reviewCount,
      thumbnailUrl: row.media[0]?.url ?? null,
    };
  }
}
