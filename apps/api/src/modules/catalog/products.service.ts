import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma.service.js";
import { RedisService } from "../../infra/redis.service.js";
import {
  CATALOG_SPECIES,
  type CatalogSpecies,
  type ProductDetailDto,
  type ProductDetailQuery,
  type ProductLocationServiceabilityDto,
} from "./dto/catalog.openapi.dto.js";

export const PDP_CACHE_PREFIX = "catalog:pdp:";
export const PDP_CACHE_TTL_SECONDS = 300;

type ProductDetailRow = Prisma.ProductGetPayload<{
  include: {
    category: true;
    brand: { select: { id: true; name: true; slug: true } };
    seller: {
      select: {
        id: true;
        businessName: true;
        slug: true;
        kycStatus: true;
        isActive: true;
        cityId: true;
        serviceAreas: {
          where: { isActive: true };
          include: { pincode: { select: { pincode: true; cityId: true; isServiceable: true } } };
        };
      };
    };
    variants: { where: { isActive: true } };
    media: true;
  };
}>;

const CONSUMABLE_SLUG_HINTS = ["food", "treat", "chew", "hay", "seed", "conditioner", "supplement"];

export function isConsumableCategory(slug: string): boolean {
  const lower = slug.toLowerCase();
  return CONSUMABLE_SLUG_HINTS.some((hint) => lower.includes(hint));
}

function toCatalogSpecies(species: string): CatalogSpecies {
  return (CATALOG_SPECIES as readonly string[]).includes(species)
    ? (species as CatalogSpecies)
    : "DOG";
}

function deliverySpeedToDays(speed: string): number {
  if (speed === "SAME_DAY") return 0;
  if (speed === "NEXT_DAY") return 1;
  return 3;
}

function extractVariantAttrs(attrs: unknown): {
  gstRateBps?: number;
  expiryDate?: string;
  bestBeforeNotes?: string;
} {
  if (typeof attrs !== "object" || attrs === null || Array.isArray(attrs)) return {};
  const r = attrs as Record<string, unknown>;
  return {
    ...(typeof r.gstRateBps === "number" ? { gstRateBps: r.gstRateBps } : {}),
    ...(typeof r.expiryDate === "string" ? { expiryDate: r.expiryDate } : {}),
    ...(typeof r.bestBeforeNotes === "string" ? { bestBeforeNotes: r.bestBeforeNotes } : {}),
  };
}

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getProductBySlug(slug: string, query: ProductDetailQuery = {}): Promise<ProductDetailDto> {
    const cacheKey = `${PDP_CACHE_PREFIX}${slug}`;
    const hasLocationFilter = Boolean(query.pincode || query.cityId);

    if (!hasLocationFilter) {
      const cached = await this.readCache(cacheKey);
      if (cached !== null) return cached;
    }

    const row = await this.prisma.product.findUnique({
      where: { slug },
      include: {
        category: true,
        brand: { select: { id: true, name: true, slug: true } },
        seller: {
          select: {
            id: true,
            businessName: true,
            slug: true,
            kycStatus: true,
            isActive: true,
            cityId: true,
            serviceAreas: {
              where: { isActive: true },
              include: {
                pincode: { select: { pincode: true, cityId: true, isServiceable: true } },
              },
            },
          },
        },
        variants: { where: { isActive: true } },
        media: true,
      },
    });

    if (
      !row ||
      row.status !== "APPROVED" ||
      row.seller.kycStatus !== "APPROVED" ||
      !row.seller.isActive
    ) {
      throw new NotFoundException("Product not found");
    }

    const serviceability = hasLocationFilter ? this.computeServiceability(row, query) : null;
    const dto = this.toDetailDto(row, serviceability);

    if (!hasLocationFilter) {
      await this.writeCache(cacheKey, dto);
    }

    return dto;
  }

  async invalidateProductPdpCache(slug: string): Promise<void> {
    const cacheKey = `${PDP_CACHE_PREFIX}${slug}`;
    try {
      await this.redis.getClient().del(cacheKey);
    } catch (err) {
      this.logger.warn(
        `Failed to invalidate ${cacheKey}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private computeServiceability(
    row: ProductDetailRow,
    query: ProductDetailQuery,
  ): ProductLocationServiceabilityDto {
    if (query.pincode) {
      const match = row.seller.serviceAreas.find(
        (area) => area.pincode.pincode === query.pincode && area.pincode.isServiceable,
      );
      if (!match) {
        return { isServiceableForLocation: false, deliveryFeePaise: null, estimatedDays: null };
      }
      return {
        isServiceableForLocation: true,
        deliveryFeePaise: Number(match.deliveryFeePaise),
        estimatedDays: deliverySpeedToDays(match.deliverySpeed),
      };
    }

    if (query.cityId) {
      const cityArea = row.seller.serviceAreas.find(
        (area) => area.pincode.cityId === query.cityId && area.pincode.isServiceable,
      );
      if (cityArea) {
        return {
          isServiceableForLocation: true,
          deliveryFeePaise: Number(cityArea.deliveryFeePaise),
          estimatedDays: deliverySpeedToDays(cityArea.deliverySpeed),
        };
      }
      if (row.seller.cityId === query.cityId) {
        return { isServiceableForLocation: true, deliveryFeePaise: 0, estimatedDays: 1 };
      }
    }

    return { isServiceableForLocation: false, deliveryFeePaise: null, estimatedDays: null };
  }

  private toDetailDto(
    row: ProductDetailRow,
    serviceability: ProductLocationServiceabilityDto | null,
  ): ProductDetailDto {
    const sortedVariants = [...row.variants].sort((a, b) =>
      a.pricePaise < b.pricePaise ? -1 : a.pricePaise > b.pricePaise ? 1 : 0,
    );
    const sortedMedia = [...row.media].sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return a.sortOrder - b.sortOrder;
    });

    const lowest = sortedVariants[0] ?? null;
    const pricePaise = lowest ? Number(lowest.pricePaise) : Number(row.minPricePaise);
    const mrpPaise = lowest ? Number(lowest.mrpPaise) : pricePaise;
    const discountPercent =
      mrpPaise > pricePaise ? Math.round(((mrpPaise - pricePaise) / mrpPaise) * 100) : 0;
    const avgRating = Number(row.avgRating);
    const isConsumable = isConsumableCategory(row.category.slug);

    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      species: toCatalogSpecies(row.species),
      lifeStage: "ALL",
      breedSize: "ALL",
      pricePaise,
      minPricePaise: Number(row.minPricePaise),
      mrpPaise,
      discountPercent,
      inStock: sortedVariants.some((v) => v.stockQuantity > 0),
      brand: row.brand,
      category: {
        id: row.category.id,
        parentId: row.category.parentId,
        name: row.category.name,
        slug: row.category.slug,
        species: toCatalogSpecies(row.category.species),
        isConsumable,
        returnWindowDays: isConsumable ? 2 : 7,
      },
      seller: {
        id: row.seller.id,
        storeName: row.seller.businessName,
        rating: avgRating,
        isVerified: row.seller.kycStatus === "APPROVED",
      },
      rating: { average: avgRating, count: row.reviewCount },
      reviewCount: row.reviewCount,
      thumbnailUrl: sortedMedia[0]?.url ?? null,
      variants: sortedVariants.map((v) => ({
        id: v.id,
        sku: v.sku,
        label: v.variantName,
        pricePaise: Number(v.pricePaise),
        mrpPaise: Number(v.mrpPaise),
        stockQuantity: v.stockQuantity,
        isActive: v.isActive,
        ...extractVariantAttrs(v.attributes),
      })),
      media: sortedMedia.map((m) => ({
        id: m.id,
        url: m.url,
        altText: m.altText ?? row.title,
        sortOrder: m.sortOrder,
      })),
      serviceability,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async readCache(cacheKey: string): Promise<ProductDetailDto | null> {
    try {
      const raw = await this.redis.getClient().get(cacheKey);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === "object" && parsed !== null ? (parsed as ProductDetailDto) : null;
    } catch (err) {
      this.logger.warn(
        `Redis read failed for ${cacheKey}; falling back to PostgreSQL: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private async writeCache(cacheKey: string, payload: ProductDetailDto): Promise<void> {
    try {
      await this.redis
        .getClient()
        .set(cacheKey, JSON.stringify(payload), "EX", PDP_CACHE_TTL_SECONDS);
    } catch (err) {
      this.logger.warn(
        `Redis write failed for ${cacheKey}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
