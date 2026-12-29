import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { RedisService } from "../../infra/redis.service.js";
import type { CityDto } from "./dto/cities.openapi.dto.js";

export const ACTIVE_CITIES_CACHE_KEY = "cities:active";
export const ACTIVE_CITIES_TTL_SECONDS = 3600;

@Injectable()
export class CitiesService {
  private readonly logger = new Logger(CitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getActiveCities(): Promise<CityDto[]> {
    const cached = await this.readCache();
    if (cached !== null) {
      return cached;
    }

    const cities = await this.prisma.city.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        state: true,
        slug: true,
        isActive: true,
      },
    });

    await this.writeCache(cities);
    return cities;
  }

  async invalidateCitiesCache(): Promise<void> {
    try {
      await this.redis.getClient().del(ACTIVE_CITIES_CACHE_KEY);
    } catch (err) {
      this.logger.warn(
        `Failed to invalidate ${ACTIVE_CITIES_CACHE_KEY}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async readCache(): Promise<CityDto[] | null> {
    try {
      const raw = await this.redis.getClient().get(ACTIVE_CITIES_CACHE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as CityDto[]) : null;
    } catch (err) {
      this.logger.warn(
        `Redis read failed for ${ACTIVE_CITIES_CACHE_KEY}; falling back to PostgreSQL: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private async writeCache(cities: CityDto[]): Promise<void> {
    try {
      await this.redis
        .getClient()
        .set(ACTIVE_CITIES_CACHE_KEY, JSON.stringify(cities), "EX", ACTIVE_CITIES_TTL_SECONDS);
    } catch (err) {
      this.logger.warn(
        `Redis write failed for ${ACTIVE_CITIES_CACHE_KEY}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
