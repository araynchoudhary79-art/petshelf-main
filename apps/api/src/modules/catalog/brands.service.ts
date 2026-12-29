import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { RedisService } from "../../infra/redis.service.js";
import { CATALOG_SPECIES, type BrandDto, type BrandsQuery } from "./dto/catalog.openapi.dto.js";

export const BRANDS_CACHE_PREFIX = "catalog:brands:";
export const BRANDS_TTL_SECONDS = 3600;

@Injectable()
export class BrandsService {
  private readonly logger = new Logger(BrandsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getBrands(query: BrandsQuery = {}): Promise<BrandDto[]> {
    const speciesKey = query.species ?? "ALL";
    const cacheKey = `${BRANDS_CACHE_PREFIX}${speciesKey}`;

    const cached = await this.readCache(cacheKey);
    if (cached !== null) {
      return cached;
    }

    const brands = await this.prisma.brand.findMany({
      where: {
        isActive: true,
        ...(query.species
          ? {
              products: {
                some: { species: query.species, status: "APPROVED" },
              },
            }
          : {}),
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
      },
    });

    await this.writeCache(cacheKey, brands);
    return brands;
  }

  async invalidateBrandsCache(): Promise<void> {
    const keys = ["ALL", ...CATALOG_SPECIES].map((s) => `${BRANDS_CACHE_PREFIX}${s}`);
    try {
      await this.redis.getClient().del(...keys);
    } catch (err) {
      this.logger.warn(
        `Failed to invalidate brands cache: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async readCache(cacheKey: string): Promise<BrandDto[] | null> {
    try {
      const raw = await this.redis.getClient().get(cacheKey);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as BrandDto[]) : null;
    } catch (err) {
      this.logger.warn(
        `Redis read failed for ${cacheKey}; falling back to PostgreSQL: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private async writeCache(cacheKey: string, payload: BrandDto[]): Promise<void> {
    try {
      await this.redis.getClient().set(cacheKey, JSON.stringify(payload), "EX", BRANDS_TTL_SECONDS);
    } catch (err) {
      this.logger.warn(
        `Redis write failed for ${cacheKey}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
