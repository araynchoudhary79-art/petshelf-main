import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma.service.js";
import { RedisService } from "../../infra/redis.service.js";
import type { ServiceabilityResponseDto } from "./dto/cities.openapi.dto.js";

export const SERVICEABILITY_CACHE_PREFIX = "serviceability:pincode:";
export const SERVICEABILITY_POSITIVE_TTL_SECONDS = 900;
export const SERVICEABILITY_NEGATIVE_TTL_SECONDS = 300;

/**
 * Jaipur industrial/outskirt PINs with COD disabled until cod_enabled column
 * is added to serviceable_pincodes in schema.prisma.
 */
const COD_DISABLED_PINCODES = new Set<string>(["302013", "302022", "302027", "302031"]);

function buildUnserviceableResponse(pincode: string): ServiceabilityResponseDto {
  return {
    pincode,
    serviceable: false,
    cityId: null,
    cityName: null,
    state: null,
    areaName: null,
    codEnabled: false,
  };
}

@Injectable()
export class ServiceabilityService {
  private readonly logger = new Logger(ServiceabilityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async checkPincodeServiceability(pincode: string): Promise<ServiceabilityResponseDto> {
    const cacheKey = `${SERVICEABILITY_CACHE_PREFIX}${pincode}`;
    const cached = await this.readCache(cacheKey);
    if (cached !== null) {
      return cached;
    }

    const record = await this.prisma.serviceablePincode.findUnique({
      where: { pincode },
      include: { city: true },
    });

    if (!record || !record.isServiceable || !record.city.isActive) {
      const negative = buildUnserviceableResponse(pincode);
      await this.writeCache(cacheKey, negative, SERVICEABILITY_NEGATIVE_TTL_SECONDS);
      return negative;
    }

    const result: ServiceabilityResponseDto = {
      pincode: record.pincode,
      serviceable: true,
      cityId: record.city.id,
      cityName: record.city.name,
      state: record.city.state,
      areaName: record.areaName,
      codEnabled: !COD_DISABLED_PINCODES.has(record.pincode),
    };

    await this.writeCache(cacheKey, result, SERVICEABILITY_POSITIVE_TTL_SECONDS);
    return result;
  }

  async invalidatePincodeCache(pincode: string): Promise<void> {
    const cacheKey = `${SERVICEABILITY_CACHE_PREFIX}${pincode}`;
    try {
      await this.redis.getClient().del(cacheKey);
    } catch (err) {
      this.logger.warn(
        `Failed to invalidate ${cacheKey}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async readCache(cacheKey: string): Promise<ServiceabilityResponseDto | null> {
    try {
      const raw = await this.redis.getClient().get(cacheKey);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null || !("serviceable" in parsed)) {
        return null;
      }
      return parsed as ServiceabilityResponseDto;
    } catch (err) {
      this.logger.warn(
        `Redis read failed for ${cacheKey}; falling back to PostgreSQL: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private async writeCache(
    cacheKey: string,
    payload: ServiceabilityResponseDto,
    ttlSeconds: number,
  ): Promise<void> {
    try {
      await this.redis.getClient().set(cacheKey, JSON.stringify(payload), "EX", ttlSeconds);
    } catch (err) {
      this.logger.warn(
        `Redis write failed for ${cacheKey}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
