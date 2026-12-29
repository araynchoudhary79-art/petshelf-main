import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { RedisService } from "../../infra/redis.service.js";
import {
  CATALOG_SPECIES,
  type CategoriesQuery,
  type CatalogSpecies,
  type CategoryDto,
} from "./dto/catalog.openapi.dto.js";

export const CATEGORIES_CACHE_PREFIX = "catalog:categories:";
export const CATEGORIES_TTL_SECONDS = 3600;

function toCatalogSpecies(species: string): CatalogSpecies {
  if ((CATALOG_SPECIES as readonly string[]).includes(species)) {
    return species as CatalogSpecies;
  }
  return "DOG";
}

function sortByNameAsc(a: CategoryDto, b: CategoryDto): number {
  return a.name.localeCompare(b.name);
}

@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getCategories(query: CategoriesQuery = { flat: false }): Promise<CategoryDto[]> {
    const speciesKey = query.species ?? "ALL";
    const modeKey = query.flat ? "flat" : "tree";
    const cacheKey = `${CATEGORIES_CACHE_PREFIX}${speciesKey}:${modeKey}`;

    const cached = await this.readCache(cacheKey);
    if (cached !== null) {
      return cached;
    }

    const rows = await this.prisma.category.findMany({
      where: {
        isActive: true,
        ...(query.species ? { species: query.species } : {}),
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        parentId: true,
        name: true,
        slug: true,
        species: true,
      },
    });

    const mapped: CategoryDto[] = rows.map((row) => ({
      id: row.id,
      parentId: row.parentId,
      name: row.name,
      slug: row.slug,
      species: toCatalogSpecies(row.species),
    }));

    const result = query.flat ? mapped : this.buildTwoLevelTree(mapped);
    await this.writeCache(cacheKey, result);
    return result;
  }

  async invalidateCategoriesCache(): Promise<void> {
    const speciesKeys = ["ALL", ...CATALOG_SPECIES];
    const keys = speciesKeys.flatMap((s) => [
      `${CATEGORIES_CACHE_PREFIX}${s}:tree`,
      `${CATEGORIES_CACHE_PREFIX}${s}:flat`,
    ]);
    try {
      await this.redis.getClient().del(...keys);
    } catch (err) {
      this.logger.warn(
        `Failed to invalidate categories cache: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private buildTwoLevelTree(items: CategoryDto[]): CategoryDto[] {
    const nodeById = new Map<string, CategoryDto>();
    for (const item of items) {
      nodeById.set(item.id, { ...item, children: [] });
    }

    const roots: CategoryDto[] = [];
    for (const item of items) {
      const node = nodeById.get(item.id)!;
      if (item.parentId && nodeById.has(item.parentId)) {
        nodeById.get(item.parentId)!.children!.push(node);
      } else {
        roots.push(node);
      }
    }

    for (const root of roots) {
      root.children?.sort(sortByNameAsc);
    }
    return roots.sort(sortByNameAsc);
  }

  private async readCache(cacheKey: string): Promise<CategoryDto[] | null> {
    try {
      const raw = await this.redis.getClient().get(cacheKey);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as CategoryDto[]) : null;
    } catch (err) {
      this.logger.warn(
        `Redis read failed for ${cacheKey}; falling back to PostgreSQL: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private async writeCache(cacheKey: string, payload: CategoryDto[]): Promise<void> {
    try {
      await this.redis
        .getClient()
        .set(cacheKey, JSON.stringify(payload), "EX", CATEGORIES_TTL_SECONDS);
    } catch (err) {
      this.logger.warn(
        `Redis write failed for ${cacheKey}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
